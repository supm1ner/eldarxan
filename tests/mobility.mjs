import {test} from "node:test";
import assert from "node:assert/strict";
import {MobilityRide,MOBILITY_IDS,MOBILITY_SPECS} from "../src/mobility.ts";
const ride=id=>new MobilityRide(id,{x:0,z:0,yaw:0});
const tick=(r,n,...keys)=>{for(let i=0;i<n;i++)r.step(1/60,new Set(keys))};
test("three independent rides travel north and have genuinely different bounded cruise speeds",()=>{
  const v=MOBILITY_IDS.map(ride);
  for(const r of v){tick(r,900,"KeyW");assert.ok(r.z<0);assert.ok(Math.abs(r.x)<.01);assert.ok(r.speed<=r.spec.cruise+1e-8);assert.ok(r.speed>r.spec.cruise*.94)};
  assert.ok(v[1].speed>v[0].speed+1.5);
});
test("steering and balance are distinct, scooter cannot magic-pivot from rest",()=>{
  const g=ride("gyro"),s=ride("scooter");
  tick(g,60,"KeyD");tick(s,60,"KeyD");assert.ok(g.yaw>.4);assert.equal(s.yaw,0);
  assert.equal(g.x,0);assert.equal(s.x,0);
  tick(s,80,"KeyW","KeyD");assert.ok(s.x>0&&s.lean>0&&s.lean<=s.spec.lean);assert.equal(s.drainEvents().length,0);
});
test("fictional turbo is exclusive to chair, finite charge and hard-bounded speed",()=>{
  const c=ride("chair");let peak=0;
  for(let i=0;i<360;i++){tick(c,1,"KeyW","ShiftLeft");peak=Math.max(peak,c.speed)}
  assert.ok(peak>c.spec.cruise+3);assert.ok(peak<=c.spec.boost);
  assert.equal(c.charge,0);assert.equal(c.boosting,false);
  tick(c,420,"KeyW");assert.ok(c.charge>.95);assert.ok(c.speed<=c.spec.cruise+.01);
  for(const id of ["gyro","scooter"]){const r=ride(id);tick(r,600,"KeyW","ShiftLeft");assert.equal(r.boosting,false);assert.ok(r.speed<=r.spec.cruise)}
});
test("corridor collision uses swept substeps, no scoring by wall or blocked landing",()=>{
  const r=ride("chair"),bounds=(_,to,radius)=>to.z>=-3+radius;
  for(let i=0;i<900;i++)r.step(1/60,new Set(["KeyW","ShiftLeft"]),bounds);
  assert.ok(r.z>=-3+r.spec.radius-1e-7);
  assert.equal(r.trickPoints,0);assert.equal(r.drainEvents().filter(e=>e.type==="blocked").length,1);
});
test("valid jumps/spins pay only on landing and holding jump cannot auto-farm",()=>{
  const r=ride("gyro");tick(r,110,"KeyW");tick(r,1,"Space","KeyA");
  assert.equal(r.airborne,true);assert.equal(r.trickPoints,0);
  for(let i=0;i<120&&r.airborne;i++)tick(r,1,"Space",...(r.airSpin>-2*Math.PI+.10?["KeyA"]:[]));
  assert.equal(r.airborne,false);const first=r.drainEvents();assert.equal(first.length,1);assert.equal(first[0].type,"stunt");assert.equal(Math.abs(first[0].turns),1);
  const before=r.trickPoints;tick(r,180,"Space","KeyW");assert.equal(r.trickPoints,before);
  tick(r,1,"KeyW");tick(r,1,"Space","KeyW");tick(r,90,"KeyW");assert.ok(r.trickPoints>before);assert.equal(r.airborne,false);
});
test("incomplete stunt resets combo without creating points",()=>{
  const r=ride("scooter");tick(r,90,"KeyW");tick(r,1,"Space");tick(r,15,"KeyA");tick(r,90);
  assert.equal(r.combo,1);assert.equal(r.trickPoints,0);assert.ok(r.drainEvents().some(e=>e.type==="miss"));
});
test("invalid spawn and non-finite dt cannot corrupt ride",()=>{
  assert.throws(()=>new MobilityRide("gyro",{x:NaN,z:1,yaw:0}));
  const r=ride("chair");r.step(NaN,new Set(["KeyW","Space"]));assert.equal(r.speed,0);assert.equal(r.airborne,false);
  assert.equal(MOBILITY_SPECS.chair.boost,39.6);
});

test("threefold caps and actual turbo cooldown return to cruise while throttle stays held",()=>{
  for(const [id,old,oldBoost] of [["gyro",5.6,5.6],["scooter",8.4,8.4],["chair",5.8,13.2]]){
    const r=ride(id);tick(r,300,"KeyW");assert.ok(Math.abs(r.speed-3*old)<1e-7);
    tick(r,120,"KeyW","ShiftLeft");assert.ok(Math.abs(r.speed-3*oldBoost)<1e-7);
    tick(r,480,"KeyW","ShiftLeft");assert.ok(Math.abs(r.speed-3*old)<1e-7);
  }
});
test("holding J lifts, feathering balances; score once on real moving touchdown per ride",()=>{
 for(const id of MOBILITY_IDS){
   const r=ride(id);tick(r,180,"KeyW");tick(r,65,"KeyW","KeyJ");
   const peak=r.pose();assert.ok(peak.manualAngle>.12&&peak.manualMeters>=3);
   assert.ok(peak.manualSeconds>=.55);assert.equal(r.trickPoints,0);
   tick(r,3,"KeyW");assert.ok(r.pose().manualAngle<peak.manualAngle);
   tick(r,6,"KeyW","KeyJ");tick(r,100,"KeyW");
   const result=r.drainEvents();assert.equal(result.length,1);assert.equal(result[0].type,"stunt");
   assert.ok(result[0].points>=12);assert.ok(result[0].label.startsWith(id==="gyro"?"Баланс на оси":"Вилли"));
   const points=r.trickPoints;tick(r,240,"KeyW");assert.equal(r.trickPoints,points);
 }
});
test("manual fails safely on sustained over-tilt, never pays on wall, reverse, standing, brake or focus loss",()=>{
 for(const id of MOBILITY_IDS){
   const r=ride(id);tick(r,300,"KeyJ");tick(r,120,"KeyS","KeyJ");
   assert.equal(r.trickPoints,0);assert.equal(r.pose().manualAngle,0);
   tick(r,180,"KeyW");tick(r,360,"KeyW","KeyJ");
   assert.equal(r.drainEvents().filter(e=>e.type==="miss").length,1);assert.equal(r.trickPoints,0);
   tick(r,2,"KeyW");tick(r,65,"KeyW","KeyJ");r.step(1/60,new Set(["KeyW"]),()=>false);tick(r,50);
   assert.equal(r.trickPoints,0);assert.ok(r.drainEvents().some(e=>e.type==="blocked"));
   tick(r,180,"KeyW");tick(r,65,"KeyW","KeyJ");tick(r,2,"KeyS");tick(r,80);assert.equal(r.trickPoints,0);
   tick(r,180,"KeyW");tick(r,65,"KeyW","KeyJ");r.cancelManual();tick(r,90,"KeyW");assert.equal(r.trickPoints,0);
 }
});
test("blocked at turbo speed without crossing thin obstacle; jump and manual cannot double count",()=>{
 const r=ride("chair");tick(r,180,"KeyW");tick(r,120,"KeyW","ShiftLeft");assert.ok(r.speed>=39);
 const barrier=r.z-2.1;const test=(a,b)=>a.z>=barrier&&b.z>=barrier;
 r.step(.15,new Set(["KeyW","KeyJ","ShiftLeft"]),test);assert.ok(r.z>=barrier);assert.equal(r.trickPoints,0);
 const s=ride("scooter");tick(s,180,"KeyW");tick(s,1,"KeyW","KeyJ","Space");assert.equal(s.airborne,false);
 tick(s,10,"KeyW","KeyJ");tick(s,30,"KeyW");tick(s,1,"KeyW","Space");assert.equal(s.airborne,true);
 tick(s,90,"KeyW","KeyJ");assert.equal(s.drainEvents().filter(e=>e.type==="stunt").length,1);
});
