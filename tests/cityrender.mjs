import test from "node:test";
import assert from "node:assert/strict";
import { CITY_MAP,insideDrivable,sampleRoad } from "../src/citymap.ts";
import { cityChunks,chunksNear,cityCafeAccess,walkableCityExterior } from "../src/citygeometry.ts";

test("render chunk index covers every real road segment exactly once with finite widths and bounded streaming",()=>{
 const chunks=cityChunks(),all=[...chunks.values()];
 const segments=all.flatMap(c=>c.roads);
 assert.equal(segments.length,CITY_MAP.roads.reduce((n,r)=>n+r.points.length-1,0));
 for(const s of segments){
   assert.ok(s.length>0&&s.road.width>0);
   assert.ok(Math.abs(Math.hypot(s.nx,s.nz)-1)<1e-8);
   const q={x:(s.a.x+s.b.x)/2,z:(s.a.z+s.b.z)/2};
   assert.ok(insideDrivable(q));
 }
 for(const id of ["mkad:0","garden:1","radial-0:0","parking-univermag"]){
   const p=sampleRoad(id,37).point,visible=chunksNear(chunks,p.x,p.z);
   assert.ok(visible.length>0&&visible.length<42);
   assert.ok(visible.some(c=>c.roads.some(s=>s.road.id===id)));
 }
});
test("city building parcels cannot stand on playable roads and exact landmark entrances are reachable",()=>{
 const c=cityChunks(),buildings=[...c.values()].flatMap(x=>x.buildings);
 assert.ok(buildings.length>500);
 for(const b of buildings){
    assert.ok(!insideDrivable(b));
    assert.equal(walkableCityExterior(b),false);
 }
 for(const p of CITY_MAP.landmarks.filter(p=>p.kind==="coffee")){
   const a=cityCafeAccess(p);
   assert.deepEqual(a.door,p.building.door);
   assert.ok(Math.abs(Math.hypot(a.counter.x-a.door.x,a.counter.z-a.door.z)-10.4)<1e-7);
   assert.ok(Math.abs(Math.hypot(a.approach.x-a.door.x,a.approach.z-a.door.z)-8.75)<1e-7);
   assert.ok(insideDrivable(p.parking.center));
   assert.equal(walkableCityExterior(a.door),true);
 }
});

test("urban junction crossings lie on actual drivable graph corridors, signs outside the road",()=>{
 const crossings=[...cityChunks().values()].flatMap(c=>c.crossings);
 assert.ok(crossings.length>35);
 for(const q of crossings){
   assert.ok(insideDrivable(q.point));
   assert.ok(!insideDrivable(q.sign,.05));
   assert.ok(insideDrivable({x:q.point.x+q.normal.x*(q.half-.9),z:q.point.z+q.normal.z*(q.half-.9)}));
   assert.ok(insideDrivable({x:q.point.x-q.normal.x*(q.half-.9),z:q.point.z-q.normal.z*(q.half-.9)}));
 }
});
