import { World, Vec2 } from "planck";
// Planar rigid body. Body axes are forward and right. SI units, positive yaw right.
const mass = 1660,
  inertia = 2720,
  wheelbase = 2.85,
  track = 1.58,
  cg = 0.52,
  gravity = 9.81;
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
// Dimensionless ratios; each selected model and its installed parts are applied
// once against the base car, not multiplied into the previous selection.
export type VehicleTuning = {
  power?: number;
  grip?: number;
  brakes?: number;
  steer?: number;
  response?: number;
  drift?: number;
};
const ratio = (value: number | undefined, lo: number, hi: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? clamp(value, lo, hi)
    : 1;

export class Vehicle {
  private world = new World(Vec2(0, 0));
  private chassis = this.world.createDynamicBody({ allowSleep: false });
  constructor() {
    this.chassis.setMassData({ mass, center: Vec2(0, 0), I: inertia });
  }
  x = 2;
  distance = 0;
  speed = 0;
  lateral = 0;
  yaw = 0;
  rate = 0;
  steering = 0;
  roll = 0;
  pitch = 0;
  braking = false;
  handbrake = false;
  slip = 0;
  wheels = [0, 0, 0, 0];
  tuning = { power: 1, grip: 1, brakes: 1, steer: 1, response: 1, drift: 1 };
  /** High-speed steering assistance is only enabled by Race on the highway. */
  roadAssist = false;
  assistHeading = 0;
  setTuning(t: VehicleTuning = {}) {
    this.tuning = {
      power: ratio(t.power, 0.65, 1.75),
      grip: ratio(t.grip, 0.78, 1.35),
      brakes: ratio(t.brakes, 0.7, 1.55),
      steer: ratio(t.steer, 0.78, 1.3),
      response: ratio(t.response, .75, 1.35),
      drift: ratio(t.drift, .68, 1.3),
    };
  }
  // Grip is restored progressively instead of switching the instant Space lifts.
  private slide = 0;
  private slideSide = 0;
  // Power-over is available only after the rear axle really breaks away.
  // A short correction should set the line, not instantly restore full grip.
  private powerCornerTime=0;
  private driftCarry=0;
  private counterTime=0;
  private neutralTime=0;
  private turnInput = 0;
  private gasInput = 0;
  private brakeInput = 0;
  private rearLock = 0;
  private handbrakeWasDown = false;
  private handbrakeArmed = false;
  private flickSide = 0;
  private flickAge = 0;
  private driveDirection = 1;
  /** A real impact unloads the driven tyres; gas alone cannot relatch. */
  protected interruptDriftCarry() {
    this.powerCornerTime=this.driftCarry=this.counterTime=this.neutralTime=0;
    this.slide=this.slideSide=this.flickAge=0;
    this.handbrakeArmed=false;
  }
  get driftAmount() { return this.slide; }
  private ax = 0;
  private ay = 0;
  private reverseDelay = 0;
  get forward() {
    return this.speed * Math.cos(this.yaw) - this.lateral * Math.sin(this.yaw);
  }
  get vx() {
    return this.speed * Math.sin(this.yaw) + this.lateral * Math.cos(this.yaw);
  }
  get magnitude() {
    return Math.hypot(this.speed, this.lateral);
  }
  drive(dt: number, keys: Set<string>) {
    if(!Number.isFinite(dt)||dt<=0)return;
    dt=Math.min(.25,dt);
    const steps=Math.max(1,Math.ceil(dt*120-1e-8));
    for(let i=0;i<steps;i++)this.driveTick(dt/steps,keys);
  }
  private driveTick(dt:number, keys:Set<string>) {
    const gas = keys.has("KeyW") || keys.has("ArrowUp");
    const stop = keys.has("KeyS") || keys.has("ArrowDown");
    this.handbrake = keys.has("Space");
    const rawTurn =
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft"));
    const u = this.speed,
      v = this.lateral,
      r = this.rate;
    const abs = Math.abs(u);
    // Keyboard and touch both express intent, rather than changing the
    // virtual steering rack and drive torque in a single simulation tick.
    const steerRate = (rawTurn ? 12.2 - 5.1*clamp(abs/55,0,1) : 15) * this.tuning.response;
    this.turnInput += (rawTurn-this.turnInput)*(1-Math.exp(-dt*steerRate));
    const turn=this.turnInput;
    this.reverseDelay = stop && !gas && u < 0.12 ? this.reverseDelay + dt : 0;
    const reverse = this.reverseDelay > 0.38;
    this.braking = (stop && !reverse) || (gas && u < -0.25);
    this.brakeInput += (Number(this.braking)-this.brakeInput)*(1-Math.exp(-dt*38));
    const driveCommand = this.braking?0:Number(gas||reverse);
    this.gasInput += (driveCommand-this.gasInput)*(1-Math.exp(-dt*(driveCommand?15:30)));
    if(reverse)this.driveDirection=-1;
    else if(gas)this.driveDirection=1;
    const requestedPower = this.braking||this.gasInput<=.025 ? 0 : this.driveDirection<0
      ? -Math.max(0,4800-abs*490)*this.gasInput
      : Math.min(9900,183000/Math.max(1,abs))*this.gasInput;
    const sideslip = Math.atan2(v,Math.max(3,abs));
    // Traction-control limits excessive powered wheelspin, not body angle.
    // Progressively ease engine torque beyond the rear-tyre slip band;
    // the recovering tyre itself provides the lateral force.
    // Forecast a fraction of a second of rear slip using the measured
    // yaw velocity. A pre-loaded Civic must start releasing brake pressure
    // before its steering reaches the rack stop. This is actual rear
    // tyre pressure/engine intervention, never a changed chassis pose.
    const forecast=Math.abs(this.slip)+Math.abs(r)*.20;
    const arrest=clamp((forecast-.35)/.23,0,1)*clamp(this.slide*1.35,0,1);
    const excessive=clamp((forecast-.49)/.29,0,1)*clamp(this.slide*1.35,0,1);
    const torqueDelivery=1-.65*excessive;
    const power=requestedPower>0?requestedPower*torqueDelivery:requestedPower;
    // Short, nimble models retain their stronger turn-in. At motorway
    // speed their extra drift gain tapers progressively toward stock grip.
    const fast=clamp((abs-19)/22,0,1);
    const effectiveDrift=this.tuning.drift>1
      ? 1+(this.tuning.drift-1)*(1-.83*fast):this.tuning.drift;
    const speedGate=clamp((u-5.5)/4,0,1);
    // A real handbrake tap or deliberate steering feint is needed to
    // initiate oversteer. A single ordinary lane-shift is never auto-drift.
    if(this.handbrake&&!this.handbrakeWasDown)this.handbrakeArmed=true;
    if(!this.handbrake)this.handbrakeArmed=false;
    this.flickAge=Math.max(0,this.flickAge-dt);
    if(rawTurn&&this.flickSide&&rawTurn!==this.flickSide&&Math.abs(turn)>.29)
      this.flickAge=.28;
    if(rawTurn)this.flickSide=rawTurn;
    if(!this.slideSide||this.slide<.055&&Math.abs(this.slip)<.13){
      const feint=gas&&!stop&&this.flickAge>0&&Math.abs(sideslip)>.095&&u>10&&rawTurn&&rawTurn*r>=-.15;
      if(speedGate>0&&rawTurn&&((this.handbrake&&this.handbrakeArmed)||feint)){
        this.slideSide=rawTurn;this.handbrakeArmed=false;
      }
      else if(this.slide<.055&&!this.handbrake)this.slideSide=0;
    }
    const opposing=!!rawTurn&&!!this.slideSide&&this.slide>.035&&rawTurn!==this.slideSide;
    const initiating=this.handbrake&&!!rawTurn&&rawTurn===this.slideSide&&speedGate>0;
    const poweredFeint=!this.handbrake&&this.slideSide===rawTurn&&rawTurn&&gas&&this.flickAge>0;
    const maintaining=!this.braking&&gas&&!!rawTurn&&!opposing&&this.slideSide!==0&&
      (this.slide>.12||poweredFeint);
    const signedSlip=-sideslip*this.slideSide;
    const same=rawTurn!==0&&rawTurn===this.slideSide;
    this.counterTime=opposing?this.counterTime+dt:0;
    this.neutralTime=!rawTurn?this.neutralTime+dt:0;
    if(!gas||stop||this.handbrake||speedGate<.35||this.counterTime>.25||this.neutralTime>1.30){
      this.powerCornerTime=0;
    }else if(same&&signedSlip>.14&&this.slide>.48){
      this.powerCornerTime=Math.min(.6,this.powerCornerTime+dt);
    }
    const transfer=this.powerCornerTime>=.22&&this.slide>.13&&signedSlip>.065;
    if(!transfer&&!same&&this.driftCarry<.04)this.powerCornerTime=0;
    this.driftCarry+=(Number(transfer)-this.driftCarry)*(1-Math.exp(-dt*(transfer?3.5:12)));
    const carry=this.driftCarry;
    const catchingOnPower=opposing&&gas&&!stop&&!this.handbrake&&Math.abs(this.slip)>.20;
    const retain=catchingOnPower?.54*clamp((Math.abs(this.slip)-.18)/.19,0,1):0;
    const trim=opposing?.77:rawTurn?1:.89;
    const desiredSlide=Math.max(initiating?1:maintaining?.87:retain,carry*trim)*speedGate;
    this.slide+=(desiredSlide-this.slide)*(1-Math.exp(-dt*(initiating?10:maintaining?4.7:opposing?6.6:4.8)));
    // Progressive rear release while catching even if Space is still held.
    const lockRequest=Number(this.handbrake)*(opposing?.18:1)*(1-.65*arrest);
    this.rearLock+=(lockRequest-this.rearLock)*(1-Math.exp(-dt*(lockRequest>this.rearLock?32:11)));
    this.handbrakeWasDown=this.handbrake;
    const maxAngle=(.565/(1+.0078*u*u)+.009+this.slide*.20*effectiveDrift)*this.tuning.steer;
    // On the straight procedural highway the assist guides velocity toward a
    // manageable lateral pace; parking/free manoeuvres keep full body physics.
    const angle=this.yaw-this.assistHeading;
    const heading=Math.atan2(Math.sin(angle),Math.cos(angle));
    const roadWeight=this.roadAssist
      ? clamp((u-6)/9,0,1)*clamp((1.9-Math.abs(heading))/.78,0,1)
      : 0;
    const pathSpeed=turn*5.3*clamp(1-this.slide*1.08,.06,1)*this.tuning.steer;
    const lateralAim=clamp(pathSpeed/Math.max(9,u),-.23,.23);
    const driftTarget=.40+carry*(opposing?.075:rawTurn?.20:.135);
    const desiredSlip=-this.slideSide*this.slide*driftTarget*effectiveDrift;
    const aimHeading=lateralAim-desiredSlip;
    const headingError=aimHeading-heading;
    const roadAngle=clamp(headingError*(3.7*wheelbase/Math.max(9,abs)), -maxAngle,maxAngle);
    const requested=turn*maxAngle*(1-roadWeight)+roadAngle*roadWeight;
    const assist = !this.handbrake&&u>2
      ? clamp(sideslip*(.66-.28*this.slide)-r*.045,-.36,.36) : 0;
    // The drift rack catches the actual front axle velocity, not a demanded
    // spin animation. Steer into a new slide; blend toward countersteer
    // as rear angle develops. A/D left/right reversal remains immediate.
    const rackBlend=clamp(this.slide*1.35,0,1)*clamp((u-5)/6,0,1);
    const freeYawTarget=this.slideSide*clamp(7.5/Math.max(8,abs),.12,.65);
    const roadYawTarget=clamp(headingError*1.0,-1.30,1.30);
    const yawTarget=freeYawTarget*(1-roadWeight)+roadYawTarget*roadWeight;
    const axleHeading=Math.atan2(v+1.37*r,Math.max(2.4,u));
    const rearSlip=Math.atan2(v-1.48*r,Math.max(2.4,u));
    const slipError=Math.abs(rearSlip)-Math.abs(desiredSlip);
    const initiateRack=turn*maxAngle;
    // Finite tyre slip: more angle asks for earlier countersteer and yaw
    // braking, less angle keeps the front axle pulling into the corner.
    const catchRack=axleHeading+clamp((yawTarget-r)*.18
      +this.slideSide*clamp(-slipError*.64-.06,-.18,.06),-.29,.29);
    const lockedRack=initiateRack+(catchRack-initiateRack)*Math.max(clamp(Math.abs(rearSlip)/.40,0,1)*.86,arrest);
    const driftRack=opposing?(catchingOnPower
      ? catchRack+rawTurn*.075:axleHeading+rawTurn*.18):(initiating?lockedRack:catchRack);
    const target=clamp((requested+assist)*(1-rackBlend)+driftRack*rackBlend,-.56,.56);
    this.steering+=(target-this.steering)*(1-Math.exp(-dt*(rawTurn?(initiating?19:12+8*rackBlend):19)*this.tuning.response));
    // Friction circles at four contact patches. Load shifts with measured acceleration.
    let fx = -0.43 * u * abs - 195 * Math.tanh(u * 2),
      fy = 0,
      resistance = fx;
    // Planck integrates one step in the current body frame. Resetting the origin
    // keeps precision on long runs. The track resolves contacts between steps.
    const body = this.chassis;
    body.setTransform(Vec2(0, 0), 0);
    body.setLinearVelocity(Vec2(u, v));
    body.setAngularVelocity(r);
    body.applyForceToCenter(Vec2(resistance, 0));
    const frontLoad = (mass * (gravity * 1.48 - this.ax * cg)) / wheelbase;
    let tyreMoment=0;
    for (let i = 0; i < 4; i++) {
      const front = i < 2,
        side = i % 2 ? 1 : -1;
      const a = front ? 1.37 : -1.48,
        b = side * track * 0.5;
      const normal = Math.max(
        300,
        (front ? frontLoad : mass * gravity - frontLoad) * 0.5 -
          (side * mass * this.ay * cg) / (2 * track),
      );
      const angle = front
        ? Math.atan2(
            wheelbase * Math.sin(this.steering),
            wheelbase * Math.cos(this.steering) - b * Math.sin(this.steering),
          )
        : 0;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const longitudinal = (u - r * b) * c + (v + r * a) * s;
      const transverse = (v + r * a) * c - (u - r * b) * s;
      const slip = Math.atan2(
        transverse,
        Math.max(2.4, Math.abs(longitudinal)),
      );
      // The transition between sliding and rolling grip is continuous, so
      // releasing the handbrake doesn't jump from a locked tyre to full grip.
      const lock=front?0:this.rearLock;
      const driftDrive=this.slide*this.gasInput*torqueDelivery*(1-lock);
      const rollingGrip=normal*this.tuning.grip*(front?.96:.96-driftDrive*.12*effectiveDrift);
      const grip=rollingGrip*(1-lock)+normal*this.tuning.grip*.59*lock;
      let drive =
        power *
          this.tuning.power *
          (front ? 0.19 - this.slide * 0.08 : 0.31 + this.slide * 0.08) -
        (front ? 5600 : 3350)*this.tuning.brakes*this.brakeInput*Math.tanh(longitudinal*3);
      // Powered rear tyres retain longitudinal traction but lose lateral
      // authority as the contact patch enters combined slip.
      let corner = -grip * Math.tanh((front ? 10 : 12) * slip)*
        (front?1:Math.max(.09,1-driftDrive*.855*effectiveDrift));
      if(lock>.001){
        const scale=grip/Math.max(1,Math.hypot(longitudinal,transverse));
        drive=drive*(1-lock)-longitudinal*scale*lock;
        corner=corner*(1-lock)-transverse*scale*lock;
      }
      this.wheels[i]+=(longitudinal*dt*(1-lock))/.338;
      const saturation = Math.max(1, Math.hypot(drive, corner) / grip);
      const f = (drive * c - corner * s) / saturation,
        t = (drive * s + corner * c) / saturation;
      fx += f;
      fy += t;
      body.applyForce(Vec2(f, t), Vec2(a, b));
      tyreMoment+=a*t-b*f;
    }
    // Steering response is rate-limited: the highway assist is a torque and
    // a gentle lateral force, never a teleport or lane-center constraint.
    const freeWanted=turn*clamp(u*maxAngle/wheelbase,-8/Math.max(5,abs),8/Math.max(5,abs));
    const roadWanted=clamp(headingError*(opposing?5.6:4.5),-1.95,1.95);
    const wanted=freeWanted*(1-roadWeight)+roadWanted*roadWeight;
    const catchAngle=clamp(sideslip*2.6,-1.45,1.45)*clamp(u/8,0,1);
    const excess=r-wanted-(this.handbrake?0:catchAngle*(1-roadWeight*.78));
    const damping=this.handbrake?1.5+roadWeight*1.8:Math.abs(turn)<.08?6.8:3.1+roadWeight*(opposing?3.0:1.8);
    // Keep the existing damped steering for normal lane/parking controls;
    // fade that assist out during a live slide. The four tyres initiate yaw;
    // sustained countersteer assistance engages only after real breakaway.
    const normalAssist=(1-rackBlend);
    body.applyTorque(-inertia*clamp(excess*damping,-8,8)*normalAssist);
    if(!this.handbrake&&u>0&&normalAssist>.001){
      const lost=clamp((Math.abs(sideslip)-.04)*4,0,1);
      const stabilityForce=-mass*clamp(v*(1.9+lost*2),-7,7)*normalAssist;
      body.applyForceToCenter(Vec2(0,stabilityForce));
      fy+=stabilityForce;
    }
    // A loaded rear axle can carry the slide through a brief midpoint of
    // the steering rack. Regulate yaw response, not chassis orientation or
    // velocity. No drift may be fabricated from a normal lane change.
    if(carry>.001){
      const freeCurve=this.slideSide*clamp(5.6/Math.max(8,abs),.09,.54);
      const freeDemand=freeCurve+clamp((sideslip-desiredSlip)*2.8,-1,1);
      const demand=freeDemand*(1-roadWeight)+clamp(headingError*2.8,-1.2,1.2)*roadWeight;
      const required=clamp((demand-r)*5.2,-4,4)*inertia;
      body.applyTorque(clamp(required-tyreMoment,-8500,8500)*carry);
    }
    if(roadWeight>0){
      const across=u*Math.sin(heading)+v*Math.cos(heading);
      const pathCorrection=clamp((pathSpeed-across)*2.5,-8,8)*roadWeight*(.38+.62*Math.max(this.slide,opposing?1:0));
      // The road-space guide cannot accelerate a sliding car. Project the
      // corrective acceleration perpendicular to actual velocity when the
      // guide would otherwise inject positive work. No prescribed v or yaw.
      let pathFx=mass*pathCorrection*Math.sin(heading),pathFy=mass*pathCorrection*Math.cos(heading);
      const work=pathFx*u+pathFy*v,energy=u*u+v*v;
      if(this.slide>.01&&work>0&&energy>1){pathFx-=u*work/energy;pathFy-=v*work/energy;}
      body.applyForceToCenter(Vec2(pathFx,pathFy));
      fx+=pathFx;fy+=pathFy;
    }
    this.ax += (fx / mass - this.ax) * dt * 10;
    this.ay += (fy / mass - this.ay) * dt * 10;
    this.roll = -this.ay * 0.006;
    this.pitch = this.ax * 0.004;
    this.world.step(dt);
    const delta = body.getAngle(),
      c = Math.cos(delta),
      s = Math.sin(delta);
    const velocity = body.getLinearVelocity();
    this.speed = velocity.x * c + velocity.y * s;
    this.lateral = velocity.y * c - velocity.x * s;
    this.rate = body.getAngularVelocity();
    if (!power && this.magnitude < 0.075)
      this.speed = this.lateral = this.rate = 0;
    const displacement = body.getPosition();
    this.x +=
      displacement.x * Math.sin(this.yaw) + displacement.y * Math.cos(this.yaw);
    this.distance +=
      displacement.x * Math.cos(this.yaw) - displacement.y * Math.sin(this.yaw);
    this.yaw += delta;
    this.slip = Math.atan2(
      this.lateral - 1.48 * this.rate,
      Math.max(1, Math.abs(this.speed)),
    );
  }
  // Resolve a wall impulse in world coordinates before returning to body axes.
  rebound(nx: number, nz: number) {
    const closing = this.vx * nx + this.forward * nz;
    if (closing >= 0) return;
    this.speed -=
      1.12 * closing * (nx * Math.sin(this.yaw) + nz * Math.cos(this.yaw));
    this.lateral -=
      1.12 * closing * (nx * Math.cos(this.yaw) - nz * Math.sin(this.yaw));
    this.rate *= 0.35;
  }
}
