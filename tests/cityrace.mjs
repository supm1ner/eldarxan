import {test} from "node:test";
import assert from "node:assert/strict";
import {CityRace} from "../src/cityrace.ts";
import {CITY_MAP,cityRoad,projectRoad,insideDrivable} from "../src/citymap.ts";
const dt=1/120;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function step(r,frames,...buttons){
  const keys=new Set(buttons);
  for(let i=0;i<frames;i++)r.step(dt,keys);
}

test("city spawn is absolute and valid, reset preserves the chosen model and tuning",()=>{
 const r=new CityRace();
 const original={p:r.worldPoint,yaw:r.yaw};
 assert.equal(r.mode,"city");assert.equal(r.parking,false);
 assert.equal(r.traffic.length,0);assert.equal(r.worldPoint.z,-r.distance);
 assert.equal(projectRoad(r.worldPoint).roadId,"mkad:0");
 assert.ok(r.isOnRoad&&r.magnitude===0&&r.travelled===0);
 r.setCarModel("civic",{halfWidth:.85,halfLength:2.03});
 r.setTuning({power:.94,steer:1.12,response:1.25,drift:1.1});
 step(r,240,"KeyW");assert.ok(r.travelled>5);
 r.reset(true);
 assert.deepEqual(r.worldPoint,original.p);assert.equal(r.yaw,original.yaw);
 assert.equal(r.tuning.response,1.25);assert.ok(r.isOnRoad&&!r.parking);
 assert.equal(r.travelled,0);assert.equal(r.traffic.length,0);
});

test("actual car drives hundreds of metres around a ring seam continuously and stays on pavement",()=>{
 const first=cityRoad("mkad:0");
 const r=new CityRace({roadId:first.id,offset:first.length-45});r.speed=24;
 let largest=0,ids=new Set();
 const gas=new Set(["KeyW"]);
 for(let i=0;i<14*120;i++){
   const pose=r.worldPoint;r.step(dt,gas);
   largest=Math.max(largest,distance(pose,r.worldPoint));
   assert.ok(r.isOnRoad);
   ids.add(projectRoad(r.worldPoint).roadId);
 }
 assert.ok(ids.has("mkad:0")&&ids.has("mkad:1"));
 assert.ok(r.travelled>500&&r.travelled<680);
 assert.ok(largest<.55);assert.ok(r.speed>45);
 assert.deepEqual(r.drainEvents().filter(e=>e.type==="impact"),[]);
});

test("all three coffee parking lots and the department-store frontage are physically reachable",()=>{
 for(const poi of CITY_MAP.landmarks){
   const road=cityRoad("parking-"+poi.id);
   const r=new CityRace({roadId:road.id,offset:road.length-32});
   r.speed=7;
   assert.equal(r.arrivedLandmark(),undefined);
   step(r,240);step(r,92,"KeyS");
   assert.equal(r.arrivedLandmark()?.id,poi.id);
   assert.equal(r.speed,0);
   assert.ok(r.isOnRoad&&r.travelled>14&&r.travelled<19);
   assert.deepEqual(r.drainEvents(),[]);
   const before=r.worldPoint;
   r.stepParkedTraffic(.25);assert.deepEqual(r.worldPoint,before);
   const path=r.routeTo("univermag");assert.ok(path&&path.distance>=0);
   // An actual building isn't drivable, even though its entrance is walkable.
   assert.equal(insideDrivable(poi.building.center),false);
 }
});

test("perpendicular collision stops penetration at the swept road boundary and emits a front hit",()=>{
 const r=new CityRace({roadId:"mkad:2",offset:cityRoad("mkad:2").length*.5});
 r.yaw+=Math.PI/2;r.speed=24;
 let largest=0,hits=[];
 for(let i=0;i<180;i++){
   const before=r.worldPoint;r.step(dt,new Set());
   largest=Math.max(largest,distance(before,r.worldPoint));
   assert.ok(r.isOnRoad);
   hits.push(...r.drainEvents().filter(e=>e.type==="impact"));
 }
 assert.equal(hits.length,1);assert.equal(hits[0].zone,"front");
 assert.ok(hits[0].severity>.8);
 assert.ok(r.speed<5 && r.travelled<19 && largest<.3);
});

test("northbound, southbound and east-facing starts use real world headings instead of a north-only constraint",()=>{
 const directions=[
   new CityRace({roadId:"radial-0:0",offset:150}),
   new CityRace({roadId:"radial-0:0",offset:150,reverse:true}),
   new CityRace({roadId:"mkad:0",offset:100}),
 ];
 for(const r of directions){
   const p=r.worldPoint,yaw=r.yaw;
   r.speed=18;step(r,180);
   const delta={x:r.x-p.x,z:r.worldPoint.z-p.z};
   assert.ok(delta.x*Math.sin(yaw)-delta.z*Math.cos(yaw)>20);
   assert.ok(distance(r.worldPoint,p)<35&&r.isOnRoad);
   assert.deepEqual(r.drainEvents().filter(e=>e.type==="impact"),[]);
 }
});

test("city steering can choose an urban road at a junction rather than being locked to the ring",()=>{
 const r=new CityRace({roadId:"mkad:15",offset:cityRoad("mkad:15").length-12});
 assert.equal(projectRoad(r.worldPoint).roadId,"mkad:15");
 r.speed=12;
 step(r,204,"KeyD");step(r,300,"KeyW");
 assert.equal(projectRoad(r.worldPoint).roadId,"radial-0:0");
 assert.ok(r.isOnRoad&&r.travelled>50&&r.travelled<75);
 assert.deepEqual(r.drainEvents().filter(e=>e.type==="impact"),[]);
});
