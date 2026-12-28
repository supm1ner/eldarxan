import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";import * as T from "three";
import {makeCityWalkContext,localCityWalkContext,toAbsolute,toScene,cafeCoordinates,cityFootClear,cityFootStepClear,cityCameraClear,currentCityCafe,cityCoffeeReach} from "../src/city-walk.ts";
const hook=registerHooks({resolve(s,c,n){if(s==="./world"&&c.parentURL?.endsWith("/parking.ts"))return{url:"data:text/javascript,export const ground=()=>({position:{set(){}},visible:true});",shortCircuit:true};return n(s,c)}});
const {parking}=await import("../src/parking.ts");hook.deregister();
const axis={x:.6,z:.8},door={x:160,z:-550};
const point=(a,b=0)=>({x:door.x+axis.x*a-axis.z*b,z:door.z+axis.z*a+axis.x*b});
const cafe={id:"coffee-rotated",name:"Кофемания",kind:"coffee",parking:{direction:axis},building:{door,corners:[point(0,-12),point(0,12),point(14,12),point(14,-12)]}};
const storeDoor={x:200,z:-500},store={id:"store",name:"Универмаг",kind:"department-store",parking:{direction:{x:0,z:1}},building:{door:storeDoor,corners:[{x:190,z:-500},{x:210,z:-500},{x:210,z:-470},{x:190,z:-470}]}};
const map={bounds:{minX:-2500,maxX:2500,minZ:-2500,maxZ:2500},landmarks:[cafe,store],river:{width:20,points:[{x:0,z:-100},{x:100,z:-100}]}};
const access=()=>({axis,door,counter:point(10.4),approach:point(8.75),halfWidth:12,depth:14,doorHalfWidth:1.45});
const all=()=>makeCityWalkContext(map,access);
test("absolute coordinates round trip and rotated cafe wall only admits its real door",()=>{
 const ctx=all(),origin=point(-25);
 assert.deepEqual(toAbsolute(...[toScene(origin,650).x,toScene(origin,650).z,650]),origin);
 const local=localCityWalkContext(ctx,origin);
 assert.equal(local.cafes.length,1);
 assert.ok(cityFootStepClear(point(-2),point(2),local),"real doorway traversal");
 assert.ok(!cityFootStepClear(point(-2,3),point(2,3),local),"no walk-through wall");
 assert.ok(!cityFootStepClear(point(16),point(12),local),"rear wall blocks");
 assert.ok(!cityFootStepClear(point(5,13),point(5,11),local),"side wall blocks");
 assert.ok(cityFootStepClear(point(1,0),point(8.75),local));
 assert.ok(!cityFootStepClear(point(8),point(11),local),"counter is solid");
 assert.ok(!cityFootClear(point(3.2,9.95),local),"actual booth is solid");
 assert.ok(!cityFootClear(point(7.2,8.25),local),"actual table is solid");
 assert.ok(!cityFootClear(point(11.88,6.64),local),"actual café chair is solid");
 assert.ok(cityFootClear(point(7.2,4),local),"wide central aisle remains accessible");
 assert.ok(cityCoffeeReach(point(8.75),currentCityCafe(point(8.75),local)));
 assert.ok(!cityCoffeeReach(point(4),local.cafes[0]));
 const coord=cafeCoordinates(point(8.75,2),local.cafes[0]);
 assert.ok(Math.abs(coord.along-8.75)<1e-8&&Math.abs(coord.across-2)<1e-8);
});
test("store bounds, water, world edges and generic building collisions",()=>{
 const ctx=all();
 assert.ok(!cityFootClear({x:200,z:-490},ctx));
 assert.ok(!cityFootClear({x:50,z:-100},ctx));assert.ok(cityFootClear({x:50,z:-84},ctx));
 assert.ok(!cityFootClear({x:2500,z:0},ctx));
 const sidewalk=makeCityWalkContext(map,access,p=>p.z<-400,p=>p.x<300);
 assert.ok(!cityFootClear({x:320,z:-600},sidewalk));
 assert.ok(!cityFootClear({x:150,z:-200},sidewalk));
 // The city ground callback intentionally excludes interior floor; the
 // oriented cafe doorway allows entry, but solid opaque walls still block.
 const strict=makeCityWalkContext(map,access,p=>cafeCoordinates(p,access()).along<=0,()=>true);
 assert.ok(cityFootStepClear(point(-2),point(8.75),strict));
 assert.ok(!cityFootStepClear(point(-1,4),point(1,4),strict));
 assert.ok(!cityCameraClear(point(-1,4),point(1,4),strict));
});
function fixture(){
 const btn={textContent:"",disabled:true},old=globalThis.document;
 globalThis.document={getElementById:()=>btn};
 const scene=new T.Scene(),car=new T.Group(),driver=new T.Group(),bmw=new T.Group();scene.add(car,driver);car.add(bmw);
 const look={yaw:0,pitch:0,zoom:1};const walk=parking(scene,driver,car,bmw,look),camera=new T.PerspectiveCamera();
 return {btn,car,driver,walk,look,step(n,...keys){let done=false;for(let i=0;i<n;i++)done=walk.update(1/60,new Set(keys),camera)||done;return done;},restore(){if(old)globalThis.document=old;else delete globalThis.document;}};
}
test("exit on accessible door, preserve absolute parked car, re-enter from side",()=>{
 const f=fixture();try{
   f.car.position.set(300,0,0);f.car.rotation.y=Math.PI;
   const ctx=makeCityWalkContext(map,access,p=>p.x>299);
   assert.ok(f.walk.exitCity(700,ctx));
   assert.ok(f.walk.worldPoint.x>300,"passenger side used when driver side obstructed");
   assert.equal(f.walk.worldPoint.z<-699&&f.walk.worldPoint.z>-701,true);
   f.step(1);assert.equal(f.btn.disabled,false);assert.match(f.btn.textContent,/Сесть/);
   f.walk.enter();assert.equal(f.step(121),true);assert.deepEqual(f.car.position.toArray(),[300,0,0]);assert.equal(f.car.rotation.y,Math.PI);
 }finally{f.restore();}
});
test("walk actual rotated cafe threshold, drink coffee, and return to parked car",()=>{
 const f=fixture();try{
   const base=point(-22),distance=-base.z;
   f.car.position.set(base.x,0,0);f.car.rotation.y=Math.PI-Math.atan2(axis.x,-axis.z);
   const ctx=all();assert.ok(f.walk.exitCity(distance,ctx));
   const off=toScene(point(-1.7,3.3),distance);f.driver.position.set(off.x,0,off.z);
   f.look.yaw=Math.atan2(axis.x,-axis.z);f.step(150,"KeyW");
   assert.ok(cafeCoordinates(f.walk.worldPoint,access()).along<.2,"wall blocks side approach");
   const entrance=toScene(point(-1.8),distance);f.driver.position.set(entrance.x,0,entrance.z);
   f.step(345,"KeyW");
   assert.ok(cafeCoordinates(f.walk.worldPoint,access()).along>8.0);
   assert.match(f.btn.textContent,/Выпить кофе/);f.walk.enter();f.step(1);assert.match(f.btn.textContent,/Пьёшь/);
   f.step(130);assert.match(f.btn.textContent,/Кофе выпит/);
   f.step(370,"KeyS");assert.ok(cafeCoordinates(f.walk.worldPoint,access()).along<0);
   assert.deepEqual(f.car.position.toArray(),[base.x,0,0]);
 }finally{f.restore();}
});
test("mobility dismount preserves remote actual position and walking is centered there",()=>{
 const f=fixture();try{
   f.car.position.set(200,0,0);
   assert.ok(f.walk.spawnCityAt(600,all(),{x:1450,z:-1300},Math.PI/2));
   assert.deepEqual(f.walk.worldPoint,{x:1450,z:-1300});
   f.step(80,"KeyW");assert.ok(f.walk.worldPoint.x>1451);
   assert.deepEqual(f.car.position.toArray(),[200,0,0]);
   const before=f.walk.worldPoint;
   assert.equal(f.walk.spawnCityAt(600,all(),point(10.4),0),false);
   assert.deepEqual(f.walk.worldPoint,before,"invalid dismount cannot relocate pedestrian");
   const sceneZ=f.driver.position.z;
   f.walk.rebaseCityScene(640);
   assert.ok(Math.abs(f.driver.position.z-sceneZ-40)<1e-8);
   assert.deepEqual(f.walk.worldPoint,before,"renderer rebase preserves absolute player");
 }finally{f.restore();}
});
