import { test } from "node:test";
import assert from "node:assert/strict";
import { Race, carContact } from "../src/race.ts";
import { Vehicle } from "../src/vehicle.ts";
import { population, plan, moveTraffic } from "../src/traffic.ts";
import { roadRightAt } from "../src/route.ts";
const dt = 1 / 120;
function drive(v, frames, ...keys) {
  const input = new Set(keys);
  for (let n = 0; n < frames; n++) v.drive(dt, input);
}
function step(r, frames, ...keys) {
  const input = new Set(keys);
  for (let n = 0; n < frames; n++) r.step(dt, input);
}
function scalar(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test("timed handbrake tap sets up a powered slide; countersteer catches it in either direction", () => {
  for (const speed of [15, 24, 40, 60])
    for (const right of [false, true]) {
      const v = new Vehicle();
      v.speed = speed;
      const turn = right ? "KeyD" : "KeyA",
        recover = right ? "KeyA" : "KeyD",
        sign = right ? -1 : 1;
      drive(v, 48, "KeyW", turn, "Space");
      drive(v, 72, "KeyW", turn);
      assert.ok(v.slip * sign > 0.19 && v.slip * sign < 0.7);
      assert.ok(v.speed > speed * 0.72 && Math.abs(v.rate) < 1.2);
      drive(v, 42, "KeyW", recover);
      drive(v, 90, "KeyW");
      assert.ok(Math.abs(v.slip) < 0.04 && Math.abs(v.rate) < 0.1);
    }
});
test("sustained slide pays discrete distance-time events, never for parking or standing burnouts", () => {
  const r = new Race();
  r.traffic = [];
  r.speed = 18;
  r.distance = 120;
  r.x = -2;
  r.yaw = 0.19;
  step(r, 40, "Space", "KeyA", "KeyW");
  assert.deepEqual(r.drainEvents(), []);
  step(r, 75, "KeyA", "KeyW");
  // This used to pay after elapsed input time, even though the new physical
  // car has actually held sideways travel for only about .567 s.
  assert.ok(r.driftStatus.seconds>=.5&&r.driftStatus.seconds<DRIFT_SECONDS);
  assert.ok(r.driftStatus.distance>=DRIFT_METRES&&Math.abs(r.driftStatus.angle)>6);
  assert.equal(r.points,0);
  assert.deepEqual(r.drainEvents(),[]);
  step(r, 14, "KeyA", "KeyW");
  const out = r.drainEvents();
  assert.equal(out.length, 1);
  assert.ok(r.points>0&&r.driftStatus.distance>=DRIFT_METRES);
  assert.equal(out[0].type, "drift");
  assert.ok(out[0].seconds >= 0.65 && Math.abs(out[0].angle) > 0.19);
  assert.deepEqual(r.drainEvents(), []);
  const parked = new Race();
  parked.parking = true;
  step(parked, 240, "Space", "KeyA");
  assert.deepEqual(parked.drainEvents(), []);
});
test("pass requires crossing the player's longitudinal position; crash emits severity once", () => {
  const r = new Race();
  r.speed = 36;
  r.traffic = [{ x: 4.6, z: 2, speed: 10, passed: false }];
  step(r, 1);
  assert.deepEqual(r.drainEvents(), []);
  r.traffic = [{ x: 4.6, z: -0.05, speed: 10, passed: false }];
  step(r, 25);
  const passes = r.drainEvents();
  assert.equal(passes.length, 1);
  assert.equal(passes[0].type, "pass");
  assert.equal(passes[0].close, true);
  r.traffic = [{ x: 2, z: -4.49, speed: 12, passed: false }];
  step(r, 12);
  const hits = r.drainEvents();
  assert.equal(hits.length, 1);
  assert.equal(hits[0].type, "impact");
  assert.ok(hits[0].severity > 0.8 && hits[0].severity <= 1);
  assert.equal(hits[0].side, 0);
  assert.equal(hits[0].zone, "front");
  assert.equal(hits[0].trafficIndex, 0);
  assert.equal(hits[0].trafficZone, "rear");
  assert.equal(r.combo, 1);
});
test("tuning applies relative to stock once and survives a reset", () => {
  const stock = new Vehicle(),
    tuned = new Race();
  tuned.setTuning({ power: 1.45, brakes: 1.3 });
  tuned.setTuning({ power: 1.45, brakes: 1.3 });
  tuned.reset();
  assert.equal(tuned.tuning.power, 1.45);
  stock.speed = tuned.speed = 25;
  drive(stock, 120, "KeyW");
  drive(tuned, 120, "KeyW");
  assert.ok(tuned.speed > stock.speed + 0.3);
  stock.speed = tuned.speed = 25;
  drive(stock, 66, "KeyS");
  drive(tuned, 66, "KeyS");
  assert.ok(tuned.speed < stock.speed);
  tuned.setTuning({ power: NaN, steer: Infinity });
  assert.equal(tuned.tuning.power, 1);
  assert.equal(tuned.tuning.steer, 1);
});
test("seeded population has four distinct driving styles and visibly different cruise speeds", () => {
  const a = population(scalar(42)),
    b = population(scalar(42));
  assert.deepEqual(a, b);
  const styles = new Set(a.map((v) => v.personality));
  assert.equal(styles.size, 4);
  for (const v of a) assert.ok(Number.isFinite(v.desired) && v.speed > 0);
  const careful = a.filter((v) => v.personality === "careful"),
    express = a.filter((v) => v.personality === "express");
  assert.ok(
    Math.min(...express.map((v) => v.speed)) >
      Math.max(...careful.map((v) => v.speed)) + 12,
  );
  assert.ok(careful[0].headway > express[0].headway);
});
test("NPCs signal and merge before their lane ends; café apron belongs to player, not NPCs", () => {
  const v = {
    x: 6,
    goal: 6,
    z: 0,
    desired: 30,
    headway: 1,
    speed: 30,
    passed: false,
    wait: 0,
  };
  let d = 1700,
    merged = false,
    signaled = false;
  for (let i = 0; i < 1600; i++) {
    if (i % 20 === 0) plan([v], -6, 0, d);
    signaled ||= v.indicator === -1;
    moveTraffic([v], dt, -6, 0, d);
    d += v.speed * dt;
    assert.ok(v.x + 0.91 <= roadRightAt(d) + 0.001);
    if (v.x < 2.12) merged = true;
    if (d > 1940) break;
  }
  assert.ok(signaled && merged && d > 1940);
  const r = new Race();
  r.distance = 260;
  r.x = 15.5;
  r.traffic = [];
  step(r, 1);
  assert.equal(r.x, 15.5);
  r.distance = 50;
  step(r, 1);
  assert.ok(r.x <= 7.061);
});
test("garage-to-road handoff keeps body heading and speed continuous", () => {
  const r = new Race();
  r.parking = true;
  r.speed = 18;
  r.distance = 42.94;
  r.yaw = 0.18;
  r.traffic = [];
  step(r, 1);
  assert.equal(r.parking, false);
  assert.ok(r.yaw > 0.15 && r.speed > 17.6);
});
test("the road stays alive on foot without moving the parked car or awarding coins", () => {
  const r = new Race();
  r.speed = 11;
  r.distance = 200;
  r.traffic = [{ x: -6, z: -10, speed: 18, passed: false }];
  for (let i = 0; i < 120; i++) r.stepParkedTraffic(dt);
  assert.equal(r.distance, 200);
  assert.equal(r.x, 2);
  assert.ok(Math.abs(r.traffic[0].z + 28) < 1e-7);
  assert.deepEqual(r.drainEvents(), []);
});

test("rear and oblique wall impacts identify struck body region without an NPC index", () => {
  const r = new Race();
  r.traffic = [{ x: 2, z: 4.3, speed: 28, passed: false }];
  step(r, 1);
  const e = r.drainEvents()[0];
  assert.equal(e.type, "impact");
  assert.equal(e.zone, "rear");
  assert.equal(e.trafficIndex, 0);
  assert.equal(e.trafficZone, "front");
  const wall = new Race();
  wall.yaw = Math.PI / 2;
  wall.x = 7;
  wall.speed = 12;
  wall.traffic = [];
  step(wall, 1);
  const w = wall.drainEvents()[0];
  assert.equal(w.type, "impact");
  assert.equal(w.zone, "front");
  assert.equal(w.trafficIndex, undefined);
});

test("oriented chamfered hulls reject phantom corner hits and return diagonal contact normal",()=>{
  // Both pairs overlap the former axis-aligned broad-phase rectangles.
  // Only the second pair intersects actual rotated bumper silhouettes.
  assert.equal(carContact("bmw",0,0,Math.PI/4,"van",3.2,3.4,0),null);
  const c=carContact("bmw",0,0,Math.PI/4,"van",2.8,3.4,0);
  assert.ok(c && c.depth>.10 && c.depth<.25);
  assert.ok(c.nx>.69 && c.nz>.69);
  const shifted=carContact("bmw",-c.nx*(c.depth+.001),-c.nz*(c.depth+.001),Math.PI/4,"van",2.8,3.4,0);
  assert.equal(shifted,null);
  // Rounded bumper corners don't make invisible square edges collide.
  assert.equal(carContact("bmw",0,0,0,"van",1.85,4.60,0),null);
});
test("separating overlaps correct geometry without phantom damage or slowing the player",()=>{
 const r=new Race();r.speed=10;r.traffic=[{x:2,z:-4.2,speed:25,passed:false}];
 step(r,1);assert.deepEqual(r.drainEvents(),[]);
 assert.ok(r.speed>9.9);
 assert.equal(carContact("bmw",r.x,0,r.yaw,"van",r.traffic[0].x,-r.traffic[0].z,0),null);
});
test("high relative speed and long paint frame still hit a bumper instead of tunneling",()=>{
 const r=new Race();r.speed=80;r.traffic=[{x:2,z:-12,speed:10,passed:false}];
 r.step(.25,new Set());
 const hits=r.drainEvents();assert.equal(hits.length,1);assert.equal(hits[0].type,"impact");
 assert.equal(hits[0].zone,"front");assert.equal(hits[0].trafficZone,"rear");
 assert.equal(hits[0].severity,1);assert.ok(r.speed<55 && r.traffic[0].speed>25 && r.traffic[0].z<0);
 assert.ok(r.forward<r.traffic[0].speed);
});
test("true side contact identifies both struck sides and resolves overlap",()=>{
 const r=new Race();r.lateral=6;r.traffic=[{x:3.8,z:0,speed:0,passed:false}];
 step(r,1);
 const e=r.drainEvents()[0];assert.equal(e.type,"impact");
 assert.equal(e.zone,"side");assert.equal(e.side,1);assert.equal(e.trafficSide,-1);
 assert.ok(e.severity>.1 && r.lateral<5 && r.traffic[0].vx>r.vx);
 assert.equal(carContact("bmw",r.x,0,r.yaw,"van",r.traffic[0].x,-r.traffic[0].z,0),null);
});
test("contact cooldown ignores micro taps but allows significant escalation and independent NPC strikes",()=>{
 const r=new Race();r.traffic=[];
 r.hit("tiny",.8);assert.deepEqual(r.drainEvents(),[]);
 r.hit("light",2);for(let i=0;i<120;i++)r.hit("same contact",2);
 let e=r.drainEvents();assert.equal(e.length,1);assert.ok(e[0].severity<.1);
 r.hit("stronger",18);r.hit("same stronger",18);r.hit("other car",5,0,"front",0,"rear",0);
 e=r.drainEvents();assert.equal(e.length,2);assert.ok(e[0].severity>.8);assert.equal(e[1].trafficIndex,0);
 step(r,48);r.hit("new contact",4);assert.equal(r.drainEvents().length,1);
});
test("solid parking boundaries produce front/rear damage and retain selected model geometry",()=>{
 for(const [distance,speed,zone] of [[44,20,"front"],[-22,-10,"rear"]]){
  const r=new Race();r.parking=true;r.x=20;r.distance=distance;r.speed=speed;r.traffic=[];step(r,1);
  const e=r.drainEvents()[0];assert.equal(e.type,"impact");assert.equal(e.zone,zone);
  assert.ok(e.severity>.4);assert.equal(e.trafficIndex,undefined);assert.ok(speed*r.speed<0);
 }
 const van=new Race();van.setCarModel("van");van.reset();van.traffic=[];van.x=7.3;step(van,1);assert.ok(Math.abs(van.x-7.035)<1e-8);
 const sedan=new Race();sedan.setCarModel("sedan");sedan.reset();sedan.traffic=[];sedan.x=7.3;step(sedan,1);assert.ok(Math.abs(sedan.x-7.073)<1e-8);
});

test("measured hatchback footprint survives reset and invalid dimensions fall back to stock",()=>{
 const r=new Race();r.setCarModel("civic",{halfWidth:.847,halfLength:2.035});r.reset();r.traffic=[];r.x=7.3;step(r,1);
 assert.ok(Math.abs(r.x-7.153)<1e-8);
 r.setCarModel("civic",{halfWidth:NaN,halfLength:99});r.x=7.3;step(r,1);
 assert.ok(Math.abs(r.x-7.06)<1e-8);
});

import { contactImpulse, vehicleMass, bodyInertia } from "../src/traffic-impulse.ts";
import { setTrafficImpact, trafficHeading, clearTrafficReaction } from "../src/traffic.ts";
test("two-body impulses conserve planar momentum, lose kinetic energy, and move lighter vehicles farther",()=>{
 const body=(id,vx,vz,rx=0,rz=0)=>({vx,vz,rate:0,mass:vehicleMass(id),inertia:bodyInertia(vehicleMass(id),.94,2.3),rx,rz});
 const a=body("bmw",0,36,0,2.2);
 function strike(id){
   const b=body(id,0,12,0,-2.2),r=contactImpulse(a,b,0,1);
   assert.ok(r);
   const before=a.mass*a.vz+b.mass*b.vz,after=a.mass*r.a.vz+b.mass*r.b.vz;
   assert.ok(Math.abs(before-after)<1e-8);
   const kinetic=(v,m,I)=>.5*m*(v.vx*v.vx+v.vz*v.vz)+.5*I*v.rate*v.rate;
   assert.ok(kinetic(r.a,a.mass,a.inertia)+kinetic(r.b,b.mass,b.inertia)<kinetic(a,a.mass,a.inertia)+kinetic(b,b.mass,b.inertia));
   assert.ok(r.a.vz<36&&r.b.vz>12&&r.a.vz<r.b.vz);
   assert.equal(r.a.rate,0);assert.equal(r.b.rate,0);
   return r;
 }
 const light=strike("sedan"),heavy=strike("van");
 assert.ok(light.b.vz>heavy.b.vz&&heavy.a.vz<light.a.vz);
 assert.ok(heavy.energy>light.energy);
 assert.equal(contactImpulse(body("bmw",0,8),body("van",0,22),0,1),null);
 const corner=contactImpulse(body("bmw",4,28,.71,2.1),body("sedan",0,15,-.71,-2.1),0,1);
 assert.ok(Math.abs(corner.a.rate)>.1&&Math.abs(corner.b.rate)>.1);
 const gentle=contactImpulse(body("bmw",0,13),body("sedan",0,12),0,1);
 assert.ok(gentle.energy<light.energy/100&&gentle.b.vz<13);
});
test("rear and side contacts push the struck NPC instead of teleporting or cancelling its velocity",()=>{
 const rear=new Race();rear.speed=7;rear.traffic=[{x:2,z:4.5,speed:26,passed:false}];step(rear,1);
 assert.ok(rear.forward>7&&rear.traffic[0].speed<26&&rear.traffic[0].speed<rear.forward);
 const off=new Race();off.speed=33;off.lateral=1.3;off.x=2;
 off.traffic=[{x:3.1,z:-4.5,speed:16,passed:false,goal:2,desired:27,headway:1}];
 step(off,1);const v=off.traffic[0],x0=v.x;
 assert.ok(v.recovering&&Math.abs(v.yawRate)>.15&&Math.abs(v.vx)>.1);
 let maxHeading=0,travel=0,px=v.x;
 for(let i=0;i<60;i++){
   step(off,1);travel+=Math.abs(v.x-px);px=v.x;maxHeading=Math.max(maxHeading,Math.abs(trafficHeading(v)));
 }
 assert.ok(travel>.12&&travel<4.2&&Math.abs(v.x-x0)<4.2);
 assert.ok(maxHeading>.03&&maxHeading<=.88);
 assert.ok(Number.isFinite(v.speed)&&v.speed>=0);
});
test("impulsed traffic waits for a safe lane, then smoothly recentres",()=>{
 const car={x:2,z:-35,speed:20,goal:2,desired:29,passed:false,headway:1,wait:0};
 setTrafficImpact(car,{vx:4.8,vz:20,rate:1.1},9);
 const start=car.x,blocker={x:2,z:-31,speed:18,goal:2,passed:false},
   otherBlocker={x:6,z:-31,speed:18,goal:6,passed:false};
 for(let i=0;i<175;i++){
   const before=car.x;
   moveTraffic([car,blocker,otherBlocker],dt,-6,0,100);
   assert.ok(Math.abs(car.x-before)<=.086&&Math.abs(trafficHeading(car))<=.88);
 }
 assert.ok(car.x>start+.7&&car.recovering,"inertia persists while lane is occupied");
 const stopped=car.x;
 for(let i=0;i<45;i++)moveTraffic([car,blocker,otherBlocker],dt,-6,0,100);
 assert.ok(Math.abs(car.x-stopped)<.3&&car.recovering);
 for(let i=0;i<900;i++)moveTraffic([car],dt,-6,0,100);
 assert.ok(Math.abs(car.x-(car.goal??car.x))<.16&&Math.abs(trafficHeading(car))<.1&&!car.recovering);
 clearTrafficReaction(car);assert.equal(car.heading,0);assert.equal(car.recovering,false);
});
test("a knocked car transfers energy to a nearby neighbour without sustained overlaps",()=>{
 const r=new Race();r.speed=35;r.traffic=[
   {x:2,z:-4.5,speed:8,passed:false,goal:2,desired:8},
   {x:2,z:-9.1,speed:8,passed:false,goal:2,desired:8}
 ];
 step(r,16);
 assert.ok(r.traffic[1].speed>10,"second car participates in the impulse chain");
 assert.ok(r.traffic.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.speed)&&v.speed>=0&&v.speed<45));
 assert.ok(Math.abs(r.traffic[0].z-r.traffic[1].z)>4);
 const events=r.drainEvents();assert.ok(events.some(e=>e.type==="impact"));assert.ok(events.length<6);
});

import {DriftJudge,DRIFT_SECONDS,DRIFT_METRES} from "../src/drift-judge.ts";
const judgeFrame=(sign=1,extra={})=>({dt:.01,speed:18,lateral:6*sign,forward:18,slip:.38*sign,yawRate:.2*sign,travelled:.19,blocked:false,...extra});
function judgeTicks(j,n,sign=1,extra={}){
 const awards=[];
 for(let i=0;i<n;i++){const a=j.update(judgeFrame(sign,extra));if(a)awards.push(a);}
 return awards;
}
test("a real drift must cover continuous time AND distance before the first score, in both directions",()=>{
 for(const sign of [-1,1]){
  const j=new DriftJudge();assert.deepEqual(judgeTicks(j,64,sign),[]);
  assert.equal(j.state,"building");assert.equal(j.points,0);
  const a=judgeTicks(j,1,sign)[0];assert.ok(a&&a.seconds>=DRIFT_SECONDS&&a.distance>=DRIFT_METRES);
  assert.ok(a.angle*sign>.36&&a.points>25);assert.equal(j.state,"scoring");
  assert.ok(Math.abs(j.angle-Math.atan2(6*sign,18)*180/Math.PI)<1e-8);
  assert.equal(j.segments,1);
 }
 const short=new DriftJudge();assert.deepEqual(judgeTicks(short,75,1,{travelled:.04}),[]);
 assert.equal(short.segments,0);
});
test("drift score cannot be manufactured with wheel angle, reverse, stationary tyres, loss of control, or wall clipping",()=>{
 for(const bad of [{lateral:0},{speed:0},{forward:-10},{speed:-18},{slip:1.2},{yawRate:2.4},{travelled:0},{blocked:true}]){
  const j=new DriftJudge();
  assert.deepEqual(judgeTicks(j,250,1,bad),[]);
  assert.equal(j.segments,0);assert.equal(j.points,0);
 }
 const j=new DriftJudge();assert.deepEqual(judgeTicks(j,40),[]);
 j.update(judgeFrame(1,{blocked:true}));
 assert.deepEqual(judgeTicks(j,30),[]);assert.equal(j.segments,0);
});
test("clean countersteer crosses a neutral gap without points and links the next paid opposite slide",()=>{
 const j=new DriftJudge(),a=judgeTicks(j,65)[0];assert.ok(a&&!a.linked);
 const distance=j.distance;
 assert.deepEqual(judgeTicks(j,14,1,{lateral:0,slip:0}),[]);assert.equal(j.state,"transition");
 assert.equal(j.distance,distance);assert.equal(j.segments,1);
 const b=judgeTicks(j,65,-1)[0];assert.ok(b.linked&&b.angle<-.36&&b.points>a.points);
 assert.equal(j.segments,2);assert.equal(j.state,"scoring");
 judgeTicks(j,48,-1,{lateral:0,slip:0});assert.equal(j.state,"idle");assert.equal(j.segments,0);
 for(let i=0;i<8;i++){assert.deepEqual(judgeTicks(j,24),[]);assert.deepEqual(judgeTicks(j,20,1,{lateral:0,slip:0}),[]);}
 assert.equal(j.segments,0);
});

import {CityRace} from "../src/cityrace.ts";
test("city graph: left and right slides pay only once per completed section, then actual countersteer settles",()=>{
 for(const speed of [15,25,40])for(const side of ["KeyA","KeyD"]){
   const r=new CityRace({roadId:"mkad:0",offset:100});r.speed=speed;
   step(r,48,"KeyW",side,"Space");assert.equal(r.points,0);
   step(r,126,"KeyW",side);
   const awards=r.drainEvents();
   assert.ok(awards.length>=1&&awards.every(e=>e.type==="drift"));
   assert.ok(awards.every(e=>e.seconds>=DRIFT_SECONDS&&Math.sign(e.angle)===(side==="KeyA"?1:-1)));
   assert.ok(r.points>15&&r.isOnRoad);
   const credited=r.points;
   step(r,42,"KeyW",side==="KeyA"?"KeyD":"KeyA");step(r,240,"KeyW");
   assert.equal(r.driftStatus.state,"idle");
   assert.ok(Math.abs(r.driftStatus.angle)<1&&r.isOnRoad);
   assert.ok(r.drainEvents().every(e=>e.type!=="impact"));
   const settled=r.points;
   step(r,60,"KeyW");
   assert.ok(settled>=credited&&r.points===settled);
 }
});
