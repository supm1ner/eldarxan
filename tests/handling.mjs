import { test } from "node:test";
import assert from "node:assert/strict";
import { Vehicle } from "../src/vehicle.ts";
import { Race } from "../src/race.ts";

const dt = 1 / 120;
function drive(vehicle, seconds, ...buttons) {
  const keys = new Set(buttons);
  for (let i = 0; i < Math.round(seconds / dt); i++) vehicle.drive(dt, keys);
}
function raceStep(race, seconds, ...buttons) {
  const keys = new Set(buttons);
  for (let i = 0; i < Math.round(seconds / dt); i++) race.step(dt, keys);
}

test("highway lane shift follows input and settles without snapping or continuing into a barrier", () => {
  for (const speed of [25, 40, 60]) {
    const a = new Vehicle(), b = new Vehicle();
    a.speed = b.speed = speed;
    a.roadAssist = b.roadAssist = true;
    let maximumJump = 0;
    for (let n = 0; n < 96; n++) {
      const before = a.x;
      a.drive(dt, new Set(["KeyD"]));
      b.drive(dt, new Set(["KeyA"]));
      maximumJump = Math.max(maximumJump, Math.abs(a.x - before));
    }
    drive(a, 1.1); drive(b, 1.1);
    assert.ok(a.x - 2 > 3 && a.x - 2 < 4.4);
    assert.ok(Math.abs(a.x + b.x - 4) < 1e-8);
    assert.ok(Math.abs(a.yaw) < .025 && Math.abs(a.rate) < .07);
    assert.ok(maximumJump < .08);
  }
});

test("powered highway drift holds a visible slip angle for several seconds without looping around", () => {
  for (const initialSpeed of [15, 25, 40, 60]) {
    const v = new Vehicle();
    v.speed = initialSpeed;
    v.roadAssist = true;
    drive(v, .4, "KeyW", "KeyA", "Space");
    drive(v, 3, "KeyW", "KeyA");
    // 0.4.9: a deliberate sustained powerslide should settle in the
    // deeper band, rather than being pulled back under ~25 degrees.
    assert.ok(v.driftAmount > .7 && v.slip > .46 && v.slip < .69);
    assert.ok(Math.abs(v.yaw) < .77 && Math.abs(v.rate) < .12);
    assert.ok(v.forward > initialSpeed * .65);
  }
});

test("steer-and-throttle catch recovers on the actual highway and earns one drift event either way", () => {
  for (const speed of [15, 25, 40, 60]) for (const direction of [-1, 1]) {
    const r = new Race();
    r.x = -2 * direction;
    r.distance = 350;
    r.traffic = [];
    r.speed = speed;
    const turn = direction < 0 ? "KeyA" : "KeyD";
    const opposite = direction < 0 ? "KeyD" : "KeyA";
    raceStep(r, .35, "KeyW", turn, "Space");
    raceStep(r, .65, "KeyW", turn);
    const initial = [...r.drainEvents()];
    if(speed>=40){
      // A high-speed entry builds a little longer; body-slip time, rather
      // than how long the key was held, decides payment.
      assert.ok(r.driftStatus.seconds>=.55&&r.driftStatus.seconds<.65);
      assert.ok(r.driftStatus.distance>=4&&Math.abs(r.driftStatus.angle)>10);
      assert.equal(r.points,0);
      assert.deepEqual(initial,[]);
    }else{
      assert.equal(initial.length,1);
      assert.ok(r.points>0);
    }
    raceStep(r,.10,"KeyW",turn);
    const events=[...initial,...r.drainEvents()];
    assert.equal(events.length, 1);
    assert.ok(events[0].seconds>=.65&&r.driftStatus.distance>=4&&r.points>0);
    assert.equal(events[0].type, "drift");
    assert.ok(events[0].angle * -direction > .29);
    raceStep(r, .35, "KeyW", opposite);
    raceStep(r, 1, "KeyW");
    assert.ok(Math.abs(r.x) < 6 && Math.abs(r.yaw) < .025);
    assert.ok(Math.abs(r.slip) < .02 && Math.abs(r.rate) < .06);
    assert.deepEqual(r.drainEvents(), []);
  }
});

test("opposing steering during a held handbrake catches the existing slide before starting another", () => {
  const v = new Vehicle();
  v.speed = 40;
  v.roadAssist = true;
  drive(v, .55, "KeyW", "KeyA", "Space");
  assert.ok(v.driftAmount > .9 && v.slip > .3);
  drive(v, .22, "KeyW", "KeyD", "Space");
  assert.ok(v.driftAmount < .35 && v.yaw < 0);
  drive(v, 1.3, "KeyW");
  assert.ok(Math.abs(v.yaw) < .07 && Math.abs(v.slip) < .025);
});

test("vehicle character tuning affects physical steering response and drift, and survives reset", () => {
  const calmer = new Race(), nimble = new Race();
  calmer.setTuning({ response: .76, steer: .88, drift: .72 });
  nimble.setTuning({ response: 1.29, steer: 1.12, drift: 1.25 });
  calmer.reset(); nimble.reset();
  assert.equal(nimble.tuning.response, 1.29);
  assert.equal(calmer.tuning.drift, .72);
  for (const v of [calmer, nimble]) {
    v.speed = 25; v.roadAssist = true;
    drive(v, 22 / 120, "KeyD");
  }
  assert.ok(nimble.steering > calmer.steering * 1.5);
  calmer.reset(); nimble.reset();
  for (const v of [calmer, nimble]) {
    v.speed = 25; v.roadAssist = true;
    drive(v, .4, "KeyW", "KeyA", "Space");
    drive(v, 1.5, "KeyW", "KeyA");
  }
  assert.ok(nimble.slip > calmer.slip + .1);
  assert.ok(Math.abs(nimble.yaw) < .7);
});

test("short steering taps remain responsive, and low-speed garage steering stays unrestricted", () => {
  const high = new Vehicle(), low = new Vehicle();
  high.speed = 50; high.roadAssist = true;
  drive(high, .075, "KeyD");
  const steer = high.steering;
  assert.ok(steer > 0 && steer < .08);
  drive(high, .3);
  assert.ok(Math.abs(high.steering) < steer);
  low.speed = 7;
  drive(low, 1.2, "KeyW", "KeyA");
  assert.ok(low.yaw < -.6);
});

// Real stock profiles selected by the garage, including the comparatively
// responsive Civic (which used to overshoot badly after preloading the rack).
const STOCK_DRIFT_TUNES={
  bmw:{},
  sedan:{power:.94,grip:1.05,brakes:1.02,response:1.12,drift:.94,steer:1.02},
  wagon:{power:.98,grip:.96,brakes:1.04,response:.92,drift:.90,steer:.97},
  van:{power:.80,grip:.92,brakes:1.07,response:.82,drift:.78,steer:.91},
  civic:{power:.88,grip:1.08,brakes:1.02,response:1.25,drift:1.15,steer:1.10},
};
function stockDriftTrace(tune,speed,road,intro,sign,hz){
  const v=new Vehicle();v.setTuning(tune);v.speed=speed;v.roadAssist=road;
  const turn=sign<0?"KeyA":"KeyD",counter=sign<0?"KeyD":"KeyA";
  let peak=0,above=0;
  const run=(seconds,buttons,record=false)=>{
    for(let i=0;i<Math.round(seconds*hz);i++){
      v.drive(1/hz,new Set(buttons));
      if(record){peak=Math.max(peak,-sign*v.slip);if(-sign*v.slip>.19)above+=1/hz;}
      assert.ok([v.speed,v.lateral,v.yaw,v.rate,v.steering,v.x,v.distance].every(Number.isFinite));
    }
  };
  if(intro==="brake-first")run(.2,["KeyW","Space"]);
  if(intro==="turn-first")run(.1,["KeyW",turn]);
  run(.4,["KeyW",turn,"Space"],true);run(.8,["KeyW",turn],true);
  const retained=v.speed/speed,heading=v.yaw;
  run(.4,["KeyW",counter]);run(1.3,["KeyW"]);
  return {peak,above,retained,heading,v};
}
test("five garage profiles hold a real, recoverable slide with three input orders in free and assisted drive",()=>{
  for(const [id,tune] of Object.entries(STOCK_DRIFT_TUNES))
    for(const speed of [15,25,40])
      for(const road of [true,false])
        for(const intro of ["simultaneous","turn-first","brake-first"]){
          const a=stockDriftTrace(tune,speed,road,intro,-1,120);
          const b=stockDriftTrace(tune,speed,road,intro,1,120);
          const context=id+"/"+speed+"/"+road+"/"+intro;
          for(const result of [a,b]){
            assert.ok(result.peak>.26&&result.peak<.72,context+" bounded visible rear slide");
            assert.ok(result.above>=.42,context+" sustained physical slip");
            assert.ok(result.retained>.82,context+" retains forward speed without forced acceleration");
            assert.ok(Math.abs(result.v.slip)<.035&&Math.abs(result.v.rate)<.09,context+" clean exit");
            if(road)assert.ok(Math.abs(result.v.yaw)<.04,context+" recover road heading");
          }
          assert.ok(Math.abs(a.v.x+b.v.x-4)<1e-7&&Math.abs(a.v.yaw+b.v.yaw)<1e-7,context+" mirrored physics");
        }
});
test("120Hz tyre integration keeps 30/60/120Hz callers aligned without frame-dependent boost",()=>{
  for(const [id,tune] of Object.entries(STOCK_DRIFT_TUNES))
    for(const road of [true,false]){
      const baseline=stockDriftTrace(tune,25,road,"turn-first",-1,120);
      for(const hz of [30,60]){
        const sample=stockDriftTrace(tune,25,road,"turn-first",-1,hz);
        for(const k of ["speed","lateral","yaw","rate","x","distance","steering"])
          assert.ok(Math.abs(sample.v[k]-baseline.v[k])<1e-6,id+" dt-invariant "+k);
        assert.ok(Math.abs(sample.peak-baseline.peak)<.025,id+" peak measured at caller cadence");
      }
    }
});
test("rear tyre controller never latches a drift in reverse and throttle-free steering cannot add driving speed",()=>{
  const back=new Vehicle();
  drive(back,2,"KeyS");
  assert.ok(back.speed<-.8);
  drive(back,.4,"KeyS","KeyD","Space");drive(back,.8,"KeyS","KeyD");
  assert.equal(back.driftAmount,0);
  assert.ok(back.speed<0&&Number.isFinite(back.yaw));
  for(const road of [true,false]){
    const v=new Vehicle();v.roadAssist=road;v.speed=25;
    let peak=v.magnitude;
    for(let n=0;n<150;n++){
      v.drive(1/120,new Set(n<48?["KeyA","Space"]:[]));peak=Math.max(peak,v.magnitude);
    }
    assert.ok(peak<25.1,"no invented speed with no gas");
  }
});

test("ordinary steering traces at 70 and 78 km/h earn genuine drift segments, not key presses",()=>{
 for(const [kmh,tap,hold] of [[70,.4,.6],[78,.45,.8]])for(const direction of [-1,1]){
   const r=new Race();r.traffic=[];r.x=-2*direction;r.distance=350;r.speed=kmh/3.6;
   const turn=direction<0?"KeyA":"KeyD",opposite=direction<0?"KeyD":"KeyA";
   raceStep(r,tap,"KeyW",turn,"Space");assert.equal(r.points,0);assert.deepEqual(r.drainEvents(),[]);
   raceStep(r,hold,"KeyW",turn);
   const awards=r.drainEvents();assert.equal(awards.length,1);
   assert.equal(awards[0].type,"drift");assert.ok(awards[0].seconds>=.65&&awards[0].angle*-direction>.3);
   assert.ok(r.driftStatus.distance>=4&&r.points>=20&&Math.sign(r.driftStatus.angle)===-direction);
   const credited=r.points;
   raceStep(r,.35,"KeyW",opposite);raceStep(r,1.1,"KeyW");
   assert.equal(r.driftStatus.state,"idle");assert.ok(Math.abs(r.driftStatus.angle)<1&&Math.abs(r.yaw)<.03&&Math.abs(r.rate)<.08);
   // A sufficiently long real slip may complete another distance/time
   // segment while catching. No credit after the actual body is straight.
   const tail=r.drainEvents();assert.ok(tail.length<=1);
   assert.ok(tail.every(e=>e.type==="drift"&&e.seconds>=.65&&Math.abs(e.angle)>.18));
   assert.ok(r.points>=credited);
   const settled=r.points;raceStep(r,.75,"KeyW");
   assert.deepEqual(r.drainEvents(),[]);assert.equal(r.points,settled);
 }
});

test("one handbrake tap, then throttle and feathered steering sustain a real multi-second slide",()=>{
  for(const [id,tune] of Object.entries(STOCK_DRIFT_TUNES))for(const sign of [-1,1]){
    const r=new Race();r.traffic=[];r.x=-sign*2;r.distance=350;r.speed=21.5;r.setTuning(tune);
    const turn=sign<0?"KeyA":"KeyD",counter=sign<0?"KeyD":"KeyA";
    raceStep(r,.42,"KeyW",turn,"Space");raceStep(r,.42,"KeyW",turn);
    let longest=0,count=0,metres=0,peak=0;
    for(let i=0;i<4*120;i++){
      const buttons=new Set(["KeyW"]);const phase=i%120;
      if(phase>=68&&phase<111)buttons.add(turn);
      if(phase>=111)buttons.add(counter); // brief correction is not a command to exit
      const x=r.x,z=r.distance;r.step(dt,buttons);
      const beta=-sign*Math.atan2(r.lateral,r.speed);
      if(i>60)peak=Math.max(peak,beta);
      if(beta>.18&&beta<.83&&Math.abs(r.slip)>.14){
        longest=Math.max(longest,++count);metres+=Math.hypot(r.x-x,r.distance-z);
      }else count=0;
      assert.ok(!r.drainEvents().some(e=>e.type==="impact"),id+" touches wall");
    }
    assert.ok(longest/120>=3.0,id+" sustained physical angle for "+longest/120);
    assert.ok(metres>=70&&peak>.31&&r.driftStatus.segments>=4,id+" confirmed real chain");
    raceStep(r,.40,counter);raceStep(r,1.35,"KeyW");
    assert.ok(r.driftStatus.state==="idle"&&Math.abs(r.slip)<.04&&Math.abs(r.rate)<.09,id+" exits");
  }
});
test("power-over requires real driver initiation and touch-up; it does not farm points from a parked or straight car",()=>{
  const r=new Race();r.traffic=[];r.distance=350;r.speed=21.5;
  raceStep(r,2,"KeyW");
  assert.equal(r.points,0);assert.equal(r.driftAmount,0);
  raceStep(r,.42,"KeyW","KeyA","Space");raceStep(r,.42,"KeyW","KeyA");
  raceStep(r,3.8,"KeyW");assert.ok(r.driftStatus.state==="idle");
  const settled=r.points;raceStep(r,2,"KeyW");assert.equal(r.points,settled);
});
