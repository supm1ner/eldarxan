/**
 * Fictional arcade city rides. The numbers are game parameters, not real device
 * specifications or instructions for doing stunts with mobility equipment.
 */
export const MOBILITY_SPECS = {
  gyro:{name:"Гироскутер",description:"Компактный · манёвренный",cruise:16.8,boost:16.8,accel:9.2,brake:15.8,turn:2.2,radius:.42,wheel:.145,jump:.58,spin:9.6,lean:.24,pivot:true},
  scooter:{name:"Электросамокат",description:"Быстрый · устойчивый",cruise:25.2,boost:25.2,accel:8.8,brake:18.5,turn:1.65,radius:.57,wheel:.13,jump:.76,spin:8.7,lean:.28,pivot:false},
  chair:{name:"Турбоколяска",description:"Манёвренная · вымышленный турбо",cruise:17.4,boost:39.6,accel:11.6,brake:22.0,turn:1.9,radius:.65,wheel:.32,jump:.64,spin:9.1,lean:.13,pivot:true},
} as const;
// Side-by-side gyro wheels have no rear wheel: its trick is a deck balance
// about their shared axle. Scooter and chair rotate around their rear axles.
export const MANUAL_TUNE={
  gyro:{name:"Баланс на оси",minSpeed:2.8,low:.15,high:.29,tip:.43,rise:.53},
  scooter:{name:"Вилли",minSpeed:3.4,low:.29,high:.55,tip:.79,rise:.94},
  chair:{name:"Вилли",minSpeed:3.1,low:.24,high:.46,tip:.68,rise:.80},
} as const;
export type MobilityId=keyof typeof MOBILITY_SPECS;
export const MOBILITY_IDS=Object.keys(MOBILITY_SPECS) as MobilityId[];
export const isMobilityId=(id:unknown):id is MobilityId=>typeof id==="string"&&Object.hasOwn(MOBILITY_SPECS,id);
export type MobilityPoint=Readonly<{x:number;z:number}>;
export type MobilitySpawn=MobilityPoint&{yaw:number};
export type MobilityCanMove=(from:MobilityPoint,to:MobilityPoint,radius:number)=>boolean;
export type MobilityEvent=
  |{type:"stunt";label:string;points:number;combo:number;turns:number}
  |{type:"miss";label:string;points:0;combo:1}
  |{type:"blocked";label:string;points:0;combo:1};
export type MobilityPose={
  id:MobilityId;x:number;z:number;yaw:number;speed:number;
  jumpY:number;airborne:boolean;airSpin:number;lean:number;steer:number;wheelRoll:number;
  manualAngle:number;manualPhase:"off"|"raise"|"balance"|"high"|"recover";manualSeconds:number;manualMeters:number;
  boosting:boolean;charge:number;trickPoints:number;combo:number;bestCombo:number;
};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const modAngle=(n:number)=>Math.atan2(Math.sin(n),Math.cos(n));
const approach=(n:number,to:number,rate:number,dt:number)=>n+(to-n)*(1-Math.exp(-rate*dt));
const GRAVITY=9.8;
export class MobilityRide {
  readonly id:MobilityId;
  x:number;z:number;yaw:number;
  speed=0;jumpY=0;airSpin=0;lean=0;steer=0;wheelRoll=0;
  boosting=false;charge=1;trickPoints=0;combo=1;bestCombo=1;
  private manualAngle=0;private manualActive=false;private manualCooldown=0;private manualBlocked=false;
  private manualSeconds=0;private manualMeters=0;
  private vY=0;private jumping=false;private spaceHeld=false;private reverseHold=0;
  private airBlocked=false;private blockNotice=false;private blockAt:MobilityPoint|null=null;
  private elapsed=0;private lastLand=-Infinity;private series=0;
  private events:MobilityEvent[]=[];
  constructor(id:MobilityId,spawn:MobilitySpawn){
    if(!isMobilityId(id)||![spawn.x,spawn.z,spawn.yaw].every(Number.isFinite))throw new RangeError("Invalid mobility spawn");
    this.id=id;this.x=spawn.x;this.z=spawn.z;this.yaw=modAngle(spawn.yaw);
  }
  get airborne(){return this.jumping}
  get spec(){return MOBILITY_SPECS[this.id]}
  get point():MobilityPoint{return {x:this.x,z:this.z}}
  pose():MobilityPose{return {
    id:this.id,x:this.x,z:this.z,yaw:this.yaw,speed:this.speed,jumpY:this.jumpY,airborne:this.jumping,
    airSpin:this.airSpin,lean:this.lean,steer:this.steer,wheelRoll:this.wheelRoll,
    manualAngle:this.manualAngle,
    manualPhase:this.manualCooldown>0?"recover":!this.manualActive?"off":this.manualAngle<this.manualSpec.low?"raise":this.manualAngle<=this.manualSpec.high?"balance":"high",
    manualSeconds:this.manualSeconds,manualMeters:this.manualMeters,
    boosting:this.boosting,charge:this.charge,trickPoints:this.trickPoints,combo:this.combo,bestCombo:this.bestCombo
  }}
  drainEvents(){const result=this.events;this.events=[];return result}
  private resetSeries(){this.series=0;this.combo=1;this.lastLand=-Infinity}
  private push(event:MobilityEvent){if(this.events.length>=24)this.events.shift();this.events.push(event)}
  private get manualSpec(){return MANUAL_TUNE[this.id]}
  // Called on blur, modal/pause and a blocked step. A UI transition must never
  // become a "clean landing" or continue an input that is no longer held.
  cancelManual(){
    this.manualAngle=this.manualSeconds=this.manualMeters=0;
    this.manualActive=false;this.manualBlocked=true;
  }
  private recordSeries(){
    this.series=this.elapsed-this.lastLand<=7?this.series+1:1;
    this.lastLand=this.elapsed;this.combo=Math.min(4,1+Math.floor((this.series-1)/2));
    this.bestCombo=Math.max(this.bestCombo,this.combo);
  }
  private updateManual(held:boolean,brake:boolean,turn:number,dt:number,distance:number){
    const spec=this.manualSpec;
    this.manualCooldown=Math.max(0,this.manualCooldown-dt);
    if(!held)this.manualBlocked=false;
    if(this.jumping||this.airBlocked||this.manualCooldown>0)return;
    if(!this.manualActive){
      if(!held||this.manualBlocked||brake||this.speed<spec.minSpeed||distance<=0)return;
      this.manualActive=true;
    }
    if(this.speed<spec.minSpeed*.65||distance<=0||brake){
      this.cancelManual();return;
    }
    // Fast pickup, forgiving balance band, then a slow rise toward tipping.
    // Feathering the independent control arrests the climb without braking.
    const rate=held?(this.manualAngle<spec.low?spec.rise:spec.rise*.26)*(1+.19*Math.abs(turn)):-spec.rise*.91;
    this.manualAngle=Math.max(0,this.manualAngle+rate*dt);
    if(this.manualAngle>=spec.tip){
      this.cancelManual();this.manualCooldown=.65;this.speed*=.66;this.resetSeries();
      this.push({type:"miss",label:"Потеря баланса",points:0,combo:1});return;
    }
    if(this.manualAngle>=spec.low&&this.manualAngle<=spec.high){
      this.manualSeconds+=dt;this.manualMeters+=distance;
    }
    if(this.manualAngle>0)return;
    if(this.manualSeconds>=.55&&this.manualMeters>=3){
      this.recordSeries();
      const points=Math.min(160,Math.round(10+this.manualMeters*.8+this.manualSeconds*4))*this.combo;
      this.trickPoints=Math.min(999999,this.trickPoints+points);
      this.push({type:"stunt",label:spec.name+" · "+Math.floor(this.manualMeters)+" м",points,combo:this.combo,turns:0});
    }
    this.cancelManual();
  }
  private land(canMove:MobilityCanMove){
    const spin=this.airSpin,turns=Math.round(spin/(Math.PI*2));
    const aligned=Math.abs(spin)<.36||(Math.abs(turns)===1&&Math.abs(spin-turns*Math.PI*2)<.52);
    const p=this.point,clear=canMove(p,p,this.spec.radius);
    const success=aligned&&!this.airBlocked&&clear;
    this.jumping=false;this.jumpY=this.vY=this.airSpin=0;
    if(!success){
      this.speed*=.38;this.resetSeries();
      this.push({type:"miss",label:"Серия прервана · приземление",points:0,combo:1});return;
    }
    this.recordSeries();
    const points=(turns===0?12:65)*this.combo;
    this.trickPoints=Math.min(999999,this.trickPoints+points);
    this.push({type:"stunt",label:turns===0?"Чистый прыжок":"Трюк 360°",points,combo:this.combo,turns});
  }
  step(dt:number,keys:ReadonlySet<string>,canMove:MobilityCanMove=()=>true){
    if(!Number.isFinite(dt)||dt<=0)return;
    const pressed=(...codes:string[])=>codes.some(code=>keys.has(code));
    const gas=pressed("KeyW","ArrowUp"),brake=pressed("KeyS","ArrowDown"),turn=Number(pressed("KeyD","ArrowRight"))-Number(pressed("KeyA","ArrowLeft"));
    const jump=pressed("Space"),manual=pressed("KeyJ"),turbo=pressed("ShiftLeft","ShiftRight");
    let requested=jump&&!this.spaceHeld;this.spaceHeld=jump;
    // Small substeps prevent tunneling past curved road boundaries at high speed.
    for(let remaining=Math.min(dt,.16);remaining>1e-8;remaining-=1/120){
      const slice=Math.min(remaining,1/120);this.elapsed+=slice;
      if(this.elapsed-this.lastLand>7&&this.series)this.resetSeries();
      const spec=this.spec;
      this.boosting=this.id==="chair"&&turbo&&gas&&!brake&&this.charge>0;
      if(this.boosting)this.charge=Math.max(0,this.charge-slice/2.8);
      else if(!turbo)this.charge=Math.min(1,this.charge+slice/6);
      const limit=this.boosting?spec.boost:spec.cruise;
      if(!this.jumping){
        this.reverseHold=brake&&!gas&&this.speed<.05?this.reverseHold+slice:0;
        if(brake&&!gas&&this.speed>0)this.speed=Math.max(0,this.speed-spec.brake*slice);
        else if(brake&&!gas&&this.reverseHold>.28)this.speed=Math.max(-spec.cruise*.24,this.speed-spec.accel*.7*slice);
        else if(gas&&!brake&&this.speed<=limit)this.speed=Math.min(limit,this.speed+spec.accel*(this.boosting?1.75:1)*slice);
        else if(gas&&!brake){/* overspeed after boost: lose speed below, no positive acceleration */}
        else this.speed=approach(this.speed,0,1.36,slice);
        if(this.speed>limit)this.speed=Math.max(limit,this.speed-spec.brake*.76*slice);
        this.speed=clamp(this.speed,-spec.cruise*.24,spec.boost);
        const ratio=clamp(Math.abs(this.speed)/spec.cruise,0,1);
        const steerFactor=spec.pivot?.46+.54*Math.min(1,Math.abs(this.speed)/1.7):Math.min(1,Math.abs(this.speed)/1.7);
        const highSpeed=Math.max(0,Math.abs(this.speed)-10);
        const yawStep=turn*spec.turn*steerFactor*(1-.36*ratio)/(1+.042*highSpeed)*(this.manualActive?.72:1)*slice*(this.speed<-.05?-1:1);
        this.yaw=modAngle(this.yaw+yawStep);
        this.steer=approach(this.steer,turn,9,slice);
        this.lean=approach(this.lean,turn*ratio*spec.lean,8,slice);
        // Automatic arcade stabilization, never a drift / real-world stunt model.
        if(Math.abs(turn)*ratio>.82)this.speed*=1-.13*slice;
        if(requested&&!this.manualActive&&!manual&&this.speed>1.55&&canMove(this.point,this.point,spec.radius)){
          this.jumping=true;this.airBlocked=false;this.airSpin=0;this.jumpY=.002;this.vY=Math.sqrt(2*GRAVITY*spec.jump);
        }
      }else{
        // Air control rotates only the rider/ride visual. Ground heading remains
        // the takeoff direction until the landing is validated.
        this.airSpin=clamp(this.airSpin+turn*spec.spin*slice,-Math.PI*2.2,Math.PI*2.2);
        this.lean=approach(this.lean,turn*spec.lean*.55,6,slice);
        this.vY-=GRAVITY*slice;this.jumpY+=this.vY*slice;
      }
      requested=false;
      const from=this.point;
      const to={x:this.x+Math.sin(this.yaw)*this.speed*slice,z:this.z-Math.cos(this.yaw)*this.speed*slice};
      if(Math.abs(this.speed)>.0001&&canMove(from,to,spec.radius)){
        this.x=to.x;this.z=to.z;this.wheelRoll+=this.speed*slice/spec.wheel;
        // Validate the swept path first: blocked distance never counts.
        if(!this.jumping)this.updateManual(manual,brake,turn,slice,Math.hypot(to.x-from.x,to.z-from.z));
        if(this.blockAt&&Math.hypot(to.x-this.blockAt.x,to.z-this.blockAt.z)>.45){this.blockNotice=false;this.blockAt=null}
      }else if(Math.abs(this.speed)>.0001){
        this.speed=0;this.airBlocked=this.jumping;this.resetSeries();this.cancelManual();
        if(!this.blockNotice){this.blockNotice=true;this.blockAt=from;this.push({type:"blocked",label:"Граница проезда",points:0,combo:1})}
      }
      else if(!this.jumping)this.updateManual(manual,brake,turn,slice,0);
      if(this.jumping&&this.jumpY<=0){this.land(canMove);this.airBlocked=false;if(manual)this.manualBlocked=true;}
    }
  }
}
