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
  assert.ok(MOBILITY_SPECS.chair.boost<14);
});
