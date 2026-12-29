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

import {occupiedStoreStalls,parkingCarClearance,parkingHullClear} from "../src/store-parking.ts";
import {canRideCity,footprintInside} from "../src/citymap.ts";
import {CityRace} from "../src/cityrace.ts";
test("occupied marked spaces match all three actual mesh envelopes, with 15m+ clear route between rows",()=>{
 for(const slot of occupiedStoreStalls){
  const pt=storePoint(p,slot.u,slot.v);assert.ok(insideDrivable(pt)); // underlying asphalt only
  assert.ok(parkingCarClearance(pt,p)<-.85);assert.equal(canRideCity(pt,pt,.32),false);assert.equal(insideCityWalkable(pt,.25),false);
  const geom=parkedCarGeometry(slot.model),dir=slot.turn===0?1:-1;let lo=99,hi=-99;
  for(const g of Object.values(geom)){const a=g.attributes.position;for(let i=0;i<a.count;i++){const pos=storePoint(p,slot.u+a.getX(i)*dir,slot.v-a.getZ(i)*dir);
    const d=parkingCarClearance(pos,p);assert.ok(d<.00001,"visual car extends outside collider");lo=Math.min(lo,d);hi=Math.max(hi,d);}g.dispose();}
  assert.ok(hi>-.00001&&lo<-.13);
  assert.equal(footprintInside(localStoreRect(p,{...slot,w:1,d:2},0,1)),false);
 }
 for(let v=-23;v<=23;v+=1)assert.ok(footprintInside([[-1,-1.7],[1,-1.7],[1,1.7],[-1,1.7]].map(([u,d])=>storePoint(p,u,v+d)),.08));
 for(let u=-38;u<=38;u+=2)assert.ok(canWalkCity(storePoint(p,u,-8),storePoint(p,u,8),.28));
 assert.ok(parkingHullClear([[-14,20],[-13,20],[-13,21],[-14,21]].map(([u,v])=>storePoint(p,u,v)),p,.03));
});
test("actual vehicle cannot drive through an occupied marked stall",()=>{
 const car=new CityRace({roadId:"parking-"+p.id,traffic:false}),slot=occupiedStoreStalls[1],start=storePoint(p,slot.u,8);
 car.x=start.x;car.distance=-start.z;const dir=p.parking.direction;car.yaw=Math.atan2(dir.x,-dir.z);car.speed=14;
 let hit=false;for(let f=0;f<125;f++){car.step(1/120,new Set());assert.ok(car.isOnRoad);for(const e of car.drainEvents())if(e.type==="impact")hit=true;}
 assert.ok(hit);assert.ok(Math.hypot(car.x-start.x,-car.distance-start.z)<11);
});

import {storeSnowPlan,createStoreSnow} from "../src/place-snow.ts";
test("winter maintenance geometry keeps the refuge and parking circulation traversable",()=>{
 const snow=storeSnowPlan(p);
 assert.ok(snow.length>=15&&snow.some(s=>s.height>.3));
 for(const b of snow){
  if(b.height>.1){assert.ok(storeSolidSafe(p,b,.15));}
  else {assert.ok(b.height<=.07);assert.ok(b.u-b.w/2>=5.2||b.u+b.w/2<=-5.2);}
 }
 const mesh=createStoreSnow(p),g=mesh.geometry,positions=g.attributes.position,colors=g.attributes.color;
 assert.ok(positions.count<12000);assert.equal(colors.itemSize,4);
 for(let i=0;i<positions.count;i++){assert.ok(Number.isFinite(positions.getY(i))&&positions.getY(i)>=.0229&&positions.getY(i)<.57);
  assert.ok(colors.getW(i)>=0&&colors.getW(i)<=1);assert.ok(g.attributes.normal.getY(i)>0);}
 g.dispose();mesh.material.dispose();
});

import {parkedRoofDust} from "../src/place-snow.ts";
import * as T from "three";
test("winter roof dust lies on the real roof profiles and doesn't float over glass",()=>{
 const sections={sedan:[-.76,.40,1.43,1.45,.58],wagon:[-1.57,.46,1.50,1.51,.58],van:[-1.73,.58,1.83,1.78,.70]};
 for(const [model,[a,b,y0,y1,w]] of Object.entries(sections)){
   const mesh=parkedRoofDust([{model,pose:new T.Matrix4(),seed:0}]),v=mesh.geometry.attributes.position;
   assert.ok(v.count<200&&v.count>120);
   for(let i=0;i<v.count;i++){
    const z=v.getZ(i),roofY=y0+(y1-y0)*(z-a)/(b-a),dy=v.getY(i)-roofY;
    assert.ok(z>a&&z<b&&Math.abs(v.getX(i))<w);
    assert.ok(dy>.007&&dy<.031);assert.ok(mesh.geometry.attributes.normal.getY(i)>.97);
   }
   mesh.geometry.dispose();mesh.material.dispose();
 }
});
