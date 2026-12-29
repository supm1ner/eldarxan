import test from "node:test";
import assert from "node:assert/strict";
import { CITY_MAP, drivableClearance, insideCityWalkable, canWalkCity, insideDrivable } from "../src/citymap.ts";
import { storePoint, planStoreDistrict, localStoreRect, storeSolidSafe } from "../src/citystore-layout.ts";
import { parkedCarGeometry } from "../src/parkedcar.ts";
const p=CITY_MAP.landmarks.find(x=>x.kind==="department-store");
const plan=planStoreDistrict(p);
test("department store has a deliberate district rather than placeholders",()=>{
 assert.ok(plan.buildings.length>=6&&plan.cars.length>=10&&plan.trees.length>=10&&plan.lamps.length>=12&&plan.benches.length>=4);
 assert.equal(p.id,"univermag");assert.deepEqual(p.building.door,storePoint(p,0,p.parking.halfLength+4));
});
test("all added solids including parked car envelopes are outside existing driving and walking corridors",()=>{
 const a=p.parking;
 for(const c of plan.cars){assert.ok(storeSolidSafe(p,c,.23));for(const pt of localStoreRect(p,c,.23,6))assert.ok(!insideCityWalkable(pt)&&drivableClearance(pt)<-3.45);}
 for(const c of plan.lamps)assert.ok(storeSolidSafe(p,{...c,w:.45,d:.45}));
 for(const c of plan.trees)assert.ok(storeSolidSafe(p,{...c,w:1.05,d:1.05},.25));
 for(const b of plan.benches)assert.ok(storeSolidSafe(p,b,.25));
 for(const b of plan.buildings){
  const dx=b.x-a.center.x,dz=b.z-a.center.z,u=-dx*a.direction.z+dz*a.direction.x,v=dx*a.direction.x+dz*a.direction.z;
  assert.ok(storeSolidSafe(p,{u,v,w:b.w,d:b.d},.80));
  assert.ok(Math.hypot(b.x-p.building.center.x,b.z-p.building.center.z)>Math.hypot(b.w/2,b.d/2)+25);
 }
});
test("unchanged access road, full parking bay and original walking entrance remain traversable",()=>{
 const v=p.parking.halfLength;
 for(let a=-40;a<=40;a+=5)for(let b=-23;b<=23;b+=5)assert.equal(insideDrivable(storePoint(p,a,b),.25),true);
 assert.ok(canWalkCity(storePoint(p,0,v-1),storePoint(p,0,v+3.9),.25));
 assert.ok(!insideCityWalkable(storePoint(p,6,v+4.1),.25));
});
test("static parking meshes retain low-poly budget and bounded real metre-size silhouettes",()=>{
 const roof=[];
 for(const id of ["sedan","wagon","van"]){
  const a=parkedCarGeometry(id);let triangles=0,h=0;
  for(const g of Object.values(a)){
   triangles+=(g.index?.count||g.attributes.position.count)/3;const v=g.attributes.position;
   assert.ok(g.attributes.normal&&v.count>0);
   for(let i=0;i<v.count;i++){
    assert.ok(Math.abs(v.getX(i))<=1.05&&Math.abs(v.getZ(i))<=2.425);
    assert.ok(v.getY(i)>=-.01&&v.getY(i)<=1.95);h=Math.max(h,v.getY(i));
   }
   g.dispose();
  }
  assert.ok(triangles>=500&&triangles<=1200);roof.push(h);
 }
 assert.ok(roof[0]<roof[1]&&roof[1]<roof[2]);
});
