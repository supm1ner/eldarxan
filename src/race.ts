import { Vehicle, clamp } from "./vehicle.ts";
import {
  population,
  plan,
  moveTraffic,
  trafficHeading, setTrafficImpact, clearTrafficReaction, recoverTrafficWall,
  type Driver,
} from "./traffic.ts";
import { laneCentersAt, roadLimitsAt, roadRightAt } from "./route.ts";
import { bodyInertia,contactImpulse,vehicleMass,type ContactBody } from "./traffic-impulse.ts";
export type ImpactZone = "front" | "side" | "rear";
export type RaceEvent =
  | { type: "pass"; close: boolean; speed: number }
  | { type: "drift"; seconds: number; angle: number }
  | {
      type: "impact";
      severity: number;
      side: number;
      zone: ImpactZone;
      trafficIndex?: number;
      trafficZone?: ImpactZone;
      trafficSide?: number;
    };

export type CollisionModel = "bmw" | "sedan" | "wagon" | "van";
type Pt = readonly [number, number]; // road x, forward (scene -z)
type Contact = { nx: number; nz: number; depth: number; px: number; pz: number };
type HullSize = readonly [number, number, number, number];
type Shape = CollisionModel | HullSize;
export type CollisionBounds = { halfWidth: number; halfLength: number };


// BMW body vertices from the source GLB scaled by 100. Mirrors don't define
// the collision silhouette. Generated car cross sections match roadcar.ts.
// Chamfer the bumpers rather than treating them as invisible square corners.
const sizes: Record<CollisionModel,HullSize> = {
  bmw:[.94,2.36,.22,.19],
  sedan:[.927,2.27,.22,.20],
  wagon:[.943,2.30,.23,.20],
  van:[.965,2.30,.25,.19],
};
const shapeSize=(shape:Shape)=>typeof shape==="string"?sizes[shape]:shape;
const shapeRadius=(shape:Shape)=>{const [w,l]=shapeSize(shape);return Math.hypot(w,l);};
function hull(model:Shape,x:number,z:number,yaw:number):Pt[] {
  const [w,l,cx,cz]=shapeSize(model),c=Math.cos(yaw),s=Math.sin(yaw);
  const local:Pt[]=[[w-cx,l],[w,l-cz],[w,-l+cz],[w-cx,-l],
    [-w+cx,-l],[-w,-l+cz],[-w,l-cz],[-w+cx,l]];
  return local.map(([a,b])=>[x+a*c+b*s,z-a*s+b*c]);
}
function range(points:Pt[],nx:number,nz:number) {
  let lo=Infinity,hi=-Infinity;
  for(const [x,z] of points){const n=x*nx+z*nz;lo=Math.min(lo,n);hi=Math.max(hi,n);}
  return [lo,hi];
}
function sat(a:Pt[],b:Pt[]):Contact|null {
  let best=Infinity,normalX=0,normalZ=0;
  for(const poly of [a,b]) for(let i=0;i<4;i++) {
    const p=poly[i],q=poly[(i+1)%poly.length],dx=q[0]-p[0],dz=q[1]-p[1];
    const d=Math.hypot(dx,dz),nx=-dz/d,nz=dx/d;
    const [alo,ahi]=range(a,nx,nz),[blo,bhi]=range(b,nx,nz);
    const positive=ahi-blo,negative=bhi-alo;
    if(positive<=0 || negative<=0)return null;
    const depth=Math.min(positive,negative);
    if(depth<best){best=depth;const sign=positive<negative?1:-1;normalX=nx*sign;normalZ=nz*sign;}
  }
  // Use the middle of the two supporting faces along the separating axis.
  // A collision at a bumper corner therefore has leverage; centered strikes do not.
  const nx=normalX,nz=normalZ,tx=nz,tz=-nx,[,aMax]=range(a,nx,nz),[bMin]=range(b,nx,nz);
  const aFace=a.filter(([x,z])=>aMax-(x*nx+z*nz)<.075);
  const bFace=b.filter(([x,z])=>x*nx+z*nz-bMin<.075);
  const [aLo,aHi]=range(aFace,tx,tz),[bLo,bHi]=range(bFace,tx,tz);
  const low=Math.max(aLo,bLo),high=Math.min(aHi,bHi);
  const along=(low+high)*.5;
  const normal=(aMax+bMin)*.5;
  return {nx,nz,depth:best,px:nx*normal+tx*along,pz:nz*normal+tz*along};
}
export function carContact(a:Shape,ax:number,az:number,ayaw:number,b:Shape,bx:number,bz:number,byaw:number){
  // Nearby vehicles only reach convex SAT. Radius tracks custom models too.
  if((ax-bx)**2+(az-bz)**2>(shapeRadius(a)+shapeRadius(b))**2) return null;
  return sat(hull(a,ax,az,ayaw),hull(b,bx,bz,byaw));
}
const npcModel=(i:number):CollisionModel=>i%7===0?"van":i%3===0?"wagon":"sedan";
function bodyZone(yaw:number,nx:number,nz:number):{zone:ImpactZone;side:number}{
  const front=nx*Math.sin(yaw)+nz*Math.cos(yaw),lateral=nx*Math.cos(yaw)-nz*Math.sin(yaw);
  return Math.abs(front)>Math.abs(lateral)
    ? {zone:front>=0?"front":"rear",side:Math.abs(lateral)>.35?Math.sign(lateral):0}
    : {zone:"side",side:Math.sign(lateral)||1};
}

export class Race extends Vehicle {
  points = 0;
  combo = 1;
  remaining = 0;
  message = "";
  timer = 0;
  impact = 0;
  traffic: Driver[] = population();
  planning = 0;
  parking = false;
  drift = 0;
  private model: CollisionModel = "bmw";
  private collisionMass=vehicleMass('bmw');
  private customSize?: HullSize;
  setCarModel(id: string, bounds?: CollisionBounds) {
    this.model=Object.hasOwn(sizes,id)?id as CollisionModel:"bmw";
    this.collisionMass=vehicleMass(id);
    const w=bounds?.halfWidth,l=bounds?.halfLength;
    this.customSize=typeof w==="number"&&typeof l==="number"&&
      Number.isFinite(w)&&Number.isFinite(l)&&w>=.55&&w<=1.5&&l>=1.3&&l<=3.5
      ? [w,l,w*.235,l*.085] : undefined;
  }
  private get shape():Shape {return this.customSize??this.model;}
  protected get contactShape():Shape{return this.shape;}
  protected get contactMass(){return this.collisionMass;}

  private simTime=0;
  private recentContacts=new Map<string,{until:number,peak:number}>();
  private driftSeconds = 0;
  private driftAngleSum = 0;
  private driftGap = 0;
  private driftStreak = 0;
  private outbox: RaceEvent[] = [];
  drainEvents(): RaceEvent[] {
    const result = this.outbox;
    if (result.length) this.outbox = [];
    return result;
  }
  private emit(e: RaceEvent) {
    if (this.outbox.length === 96) this.outbox.shift();
    this.outbox.push(e);
  }
  private clearDrift() {
    this.driftSeconds =
      this.driftAngleSum =
      this.driftStreak =
      this.driftGap =
        0;
  }
  event(message: string) {
    this.message = message;
    this.timer = 1.6;
  }
  hit(
    message: string,
    closing = 1.5,
    side = 0,
    zone: ImpactZone = side ? "side" : "front",
    trafficIndex?: number,
    trafficZone?: ImpactZone,
    trafficSide?: number,
    source=trafficIndex===undefined?"wall:"+zone+":"+side:"npc:"+trafficIndex,
  ) {
    // Shape correction isn't automatically damage. Approaching contacts only
    // and no sub-visible pulse occupying the cooldown of a harder strike.
    if(!Number.isFinite(closing)||closing<1.15)return;
    const severity=clamp((closing-.6)/21,0,1);
    const recent=this.recentContacts.get(source);
    if(recent && recent.until>this.simTime && severity<recent.peak+.15)return;
    this.recentContacts.set(source,{until:this.simTime+.38,peak:severity});
    this.clearDrift();
    this.emit({
      type: "impact",
      severity,
      side,
      zone,
      trafficIndex,
      trafficZone,
      trafficSide,
    });
    this.combo = 1;
    this.remaining = 0;
    this.impact = 0.38;
    this.event(message);
  }
  reset(parking = this.parking) {
    const fresh = new Race();
    fresh.parking = parking;
    fresh.setTuning(this.tuning);
    fresh.model=this.model;
    fresh.collisionMass=this.collisionMass;
    fresh.customSize=this.customSize;
    Object.assign(this, fresh);
  }
  step(dt:number,keys:Set<string>){
    if(!(dt>0)||!Number.isFinite(dt))return;
    // Never advance contact mechanics farther than one physics tick. This
    // also protects embedders which call step directly after a slow frame.
    let remaining=Math.min(.25,dt);
    while(remaining>1e-8){
      const tick=Math.min(remaining,1/120);this.stepOnce(tick,keys);remaining-=tick;
    }
  }
  private roadBounds(points:Pt[],distance:number){
    let left=-Infinity,right=Infinity,normalZ=0;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      for(const [x,z] of [a,[(a[0]+b[0])*.5,(a[1]+b[1])*.5]]){
        const d=distance+z,lim=this.parking?{left:-32,right:32}:roadLimitsAt(d);
        left=Math.max(left,lim.left-x);
        if(lim.right-x<right){
          right=lim.right-x;
          normalZ=this.parking?0:(roadLimitsAt(d-.05).right-roadLimitsAt(d+.05).right)/.1;
        }
      }
    }
    return {left,right,normalZ};
  }
  protected tickRace(dt:number){
    this.simTime+=dt;
    for(const [key,r] of this.recentContacts) if(r.until<=this.simTime)this.recentContacts.delete(key);
    this.timer -= dt;
    this.impact = Math.max(0, this.impact - dt);
    this.remaining -= dt;
    if (this.remaining <= 0) this.combo = 1;
  }
  protected scoreDrift(dt:number,forwardSpeed=this.forward){
    if (
      !this.parking &&
      this.impact === 0 &&
      forwardSpeed > 6 &&
      this.speed > 7 &&
      Math.abs(this.slip) > 0.19 &&
      Math.abs(this.slip) < 1.0
    ) {
      this.driftGap = 0;
      this.driftSeconds += dt;
      this.driftAngleSum += Math.abs(this.slip) * dt;
      if (this.driftSeconds >= 0.65) {
        this.emit({
          type: "drift",
          seconds: this.driftSeconds,
          angle:
            (Math.sign(this.slip) * this.driftAngleSum) / this.driftSeconds,
        });
        this.driftSeconds = this.driftAngleSum = 0;
        if (++this.driftStreak % 2 === 0) {
          this.combo = Math.min(15, this.combo + 1);
          this.remaining = 8;
        }
      }
      this.drift += Math.abs(this.slip) * this.magnitude * dt * 9 * this.combo;
      this.event(
        "Занос  " + Math.round((Math.abs(this.slip) * 180) / Math.PI) + "°",
      );
      if (this.drift > 1) {
        this.points += Math.floor(this.drift);
        this.drift %= 1;
      }
    } else if ((this.driftGap += dt) > 0.24) this.clearDrift();

  }
  protected collisionHull(x:number,distance:number,yaw:number){
    return hull(this.shape,x,distance,yaw);
  }
  protected collisionZone(nx:number,nz:number){
    return bodyZone(this.yaw,nx,nz);
  }
  private stepOnce(dt:number,keys:Set<string>){
    this.tickRace(dt);
    const old = this.distance;
    this.roadAssist = !this.parking;
    this.assistHeading = 0;
    this.drive(dt, keys);
    this.scoreDrift(dt);
    const points=hull(this.shape,0,0,this.yaw);
    const {left,right,normalZ}=this.roadBounds(points,this.distance);
    if(this.x<left || this.x>right){
      const side=this.x<left?-1:1, slope=side<0?0:normalZ;
      const length=Math.hypot(side,slope),nx=side/length,nz=slope/length;
      this.x=clamp(this.x,left,right);
      const contact=bodyZone(this.yaw,nx,nz);
      this.hit("Касание отбойника",this.vx*nx+this.forward*nz,contact.side,contact.zone,undefined,undefined,undefined,"road-wall:"+side);
      this.rebound(-nx,-nz);
    }
    if(this.parking){
      const [back,nose]=range(points,0,1), [edgeLeft,edgeRight]=range(points,1,0);
      if(this.distance>43 && this.x+edgeLeft>-7 && this.x+edgeRight<7 && Math.cos(this.yaw)>.86){
        this.parking=false;this.distance=0;
        // Keep velocity, attitude and wheel rotation continuous at the gate.
        this.event("МКАД · внешний круг");
      }else if(this.distance>46-nose || this.distance<-24-back){
        const side=this.distance>0?1:-1;
        this.distance=clamp(this.distance,-24-back,46-nose);
        const contact=bodyZone(this.yaw,0,side);
        this.hit("Столкновение на парковке",this.forward*side,contact.side,contact.zone,undefined,undefined,undefined,"garage-wall:"+side);
        this.rebound(0,-side);
      }
      return;
    }
    this.trafficStep(dt,old,false);
  }
  // Walking/coffee screens can continue the same living highway without
  // moving the parked car, generating a pass, or running its rigid body.
  stepParkedTraffic(dt:number) {
    if(this.parking || !(dt>0)||!Number.isFinite(dt)) return;
    this.trafficStep(Math.min(dt,.05),this.distance,true);
  }
  private npcBounds(v:Driver,index:number) {
    const polygon=hull(npcModel(index),0,0,trafficHeading(v));
    const d=this.distance-v.z;
    let left=-Infinity,right=Infinity,slope=0;
    for(const [x,z] of polygon){
      left=Math.max(left,-8-x);
      const r=roadRightAt(d+z)-x;
      if(r<right){right=r;slope=(roadRightAt(d+z-.06)-roadRightAt(d+z+.06))/.12;}
    }
    return {left,right,slope};
  }
  private clampNPC(v:Driver,index:number){
    const {left,right,slope}=this.npcBounds(v,index);
    if(v.x>=left&&v.x<=right)return;
    const side=v.x<left?-1:1,forward=side<0?0:slope,n=Math.hypot(side,forward);
    v.x=clamp(v.x,left,right);recoverTrafficWall(v,side/n,forward/n);
  }
  private npcBody(v:Driver,index:number,px:number,pz:number):ContactBody{
    const model=npcModel(index),[w,l]=sizes[model],mass=vehicleMass(model);
    return {mass,inertia:bodyInertia(mass,w,l),vx:v.vx??0,vz:v.speed,rate:v.yawRate??0,rx:px-v.x,rz:pz+v.z};
  }
  private movePlayerApart(nx:number,nz:number,push:number){
    const moveZ=-nz*push;
    this.distance+=moveZ;for(const c of this.traffic)c.z+=moveZ;
    const bounds=this.roadBounds(hull(this.shape,0,0,this.yaw),this.distance);
    const beforeX=this.x;this.x=clamp(this.x-nx*push,bounds.left,bounds.right);
    return -(this.x-beforeX)*nx-moveZ*nz;
  }
  private resolveTrafficPair(a:Driver,ai:number,b:Driver,bi:number){
    if(!a.recovering&&!b.recovering)return;
    if(Math.abs(a.x-b.x)>6||Math.abs(a.z-b.z)>6)return;
    const c=carContact(npcModel(ai),a.x,-a.z,trafficHeading(a),npcModel(bi),b.x,-b.z,trafficHeading(b));
    if(!c)return;
    const {nx,nz,px,pz,depth}=c,ab=this.npcBody(a,ai,px,pz),bb=this.npcBody(b,bi,px,pz);
    const response=contactImpulse(ab,bb,nx,nz);
    if(response){setTrafficImpact(a,response.a,response.closing);setTrafficImpact(b,response.b,response.closing);}
    const shareA=bb.mass/(ab.mass+bb.mass),push=depth+.003;
    a.x-=nx*push*shareA;a.z+=nz*push*shareA;b.x+=nx*push*(1-shareA);b.z-=nz*push*(1-shareA);
    this.clampNPC(a,ai);this.clampNPC(b,bi);
  }
  private trafficStep(dt:number,old:number,parked:boolean){
    const playerSpeed = parked ? 0 : this.forward;
    this.planning -= dt;
    if (this.planning <= 0) {
      plan(this.traffic, this.x, playerSpeed, old);
      this.planning = 0.2;
    }
    moveTraffic(this.traffic, dt, this.x, playerSpeed, old);
    const previous=this.traffic.map(v=>v.z);
    for(const [i,v] of this.traffic.entries()){
      v.z+=this.distance-old-v.speed*dt;
      this.clampNPC(v,i);
    }
    for (const [trafficIndex,v] of this.traffic.entries()) {
      const before=previous[trafficIndex],gap=Math.abs(v.x-this.x);
      const trafficYaw=trafficHeading(v);
      const contact=carContact(this.shape,this.x,0,this.yaw,npcModel(trafficIndex),v.x,-v.z,trafficYaw);
      if(contact){
        const {nx,nz,depth,px,pz}=contact,[w,l]=shapeSize(this.shape),mass=this.collisionMass;
        const player:ContactBody={mass:parked?Infinity:mass,
          inertia:parked?Infinity:bodyInertia(mass,w,l),vx:parked?0:this.vx,
          vz:parked?0:this.forward,rate:parked?0:this.rate,rx:px-this.x,rz:pz};
        const npc=this.npcBody(v,trafficIndex,px,pz),response=contactImpulse(player,npc,nx,nz);
        if(response){
          if(!parked){
            const own=bodyZone(this.yaw,nx,nz),other=bodyZone(trafficYaw,-nx,-nz);
            // Use the actual contact lever for a frontal/rear corner, not
            // merely the direction of the separating normal.
            const ownSide=player.rx*Math.cos(this.yaw)-player.rz*Math.sin(this.yaw);
            const otherSide=npc.rx*Math.cos(trafficYaw)-npc.rz*Math.sin(trafficYaw);
            if(own.zone!=='side'&&Math.abs(ownSide)>.35)own.side=Math.sign(ownSide);
            if(other.zone!=='side'&&Math.abs(otherSide)>.35)other.side=Math.sign(otherSide);
            this.hit("Столкновение · серия сброшена",response.severityClosing,own.side,own.zone,trafficIndex,other.zone,other.side);
            // Convert the equal/opposite world impulse into each body's frame.
            this.speed=response.a.vx*Math.sin(this.yaw)+response.a.vz*Math.cos(this.yaw);
            this.lateral=response.a.vx*Math.cos(this.yaw)-response.a.vz*Math.sin(this.yaw);
            this.rate=clamp(response.a.rate,-3.2,3.2);
          }
          setTrafficImpact(v,response.b,response.closing);
        }
        // Correct only the small sampled overlap, in proportion to inverse mass.
        // A parked or rail-constrained body transfers its leftover correction to the other.
        const push=depth+.003,share=parked?0:npc.mass/(mass+npc.mass);
        const applied=parked?0:this.movePlayerApart(nx,nz,push*share);
        const rest=Math.max(0,push-applied);
        const oldX=v.x,oldZ=v.z;
        v.x+=nx*rest;v.z-=nz*rest;
        this.clampNPC(v,trafficIndex);
        const resolved=(v.x-oldX)*nx-(v.z-oldZ)*nz;
        if(!parked&&resolved+applied<push-.0001)this.movePlayerApart(nx,nz,push-applied-resolved);
        v.passed=true;
      }
      if (!parked && before <= 0 && v.z > 0 && !v.passed && this.impact === 0) {
        v.passed = true;
        if (this.forward > v.speed + 2) {
          const close = gap < 3.6;
          this.emit({ type: "pass", close, speed: this.forward });
          const gain = (close ? 250 : 50) * this.combo;
          this.points += gain;
          if (close) {
            this.combo = Math.min(15, this.combo + 1);
            this.remaining = 8;
          }
          this.event((close ? "Впритирку" : "Обгон") + "  +" + gain);
        }
      }
      if (v.z < -15) v.passed = false;
      v.recycleWait = Math.max(0, (v.recycleWait ?? 0) - dt);
      if ((v.z > 110 || v.z < -540) && v.recycleWait === 0) {
        const behind = v.z < 0;
        const z = behind ? 84 : -470;
        v.recycleWait = 0.4;
        const lane = [...laneCentersAt(this.distance - z)]
          .sort((a, b) => Math.abs(a - v.x) - Math.abs(b - v.x))
          .find((l) =>
            this.traffic.every(
              (o) =>
                o === v ||
                Math.abs(o.z - z) > 26 ||
                Math.min(Math.abs(o.x - l), Math.abs((o.goal ?? o.x) - l)) > 2,
            ),
          );
        if (lane !== undefined) {
          v.x = v.goal = lane;
          v.z = z;
          v.passed = behind;
          v.indicator = 0;
          v.speed = v.desired ?? 22;
          v.wait = 1;
          v.signalLead = v.vx = v.sense = 0;
          clearTrafficReaction(v);
        }
      }
    }
    // Only a disturbed traffic body needs rigid-body contacts with its nearby
    // neighbours; the ordinary motorway perception loop handles steady cars.
    for(let i=0;i<this.traffic.length;i++)for(let j=i+1;j<this.traffic.length;j++){
      this.resolveTrafficPair(this.traffic[i],i,this.traffic[j],j);
    }
  }
}
