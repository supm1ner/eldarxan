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

test("city traffic is a fixed pool of real moving graph followers across rings and radials",()=>{
 const r=new CityRace({traffic:true}),fleet=r.cityTraffic,player=r.worldPoint;
 assert.equal(fleet.length,28);assert.equal(fleet.filter(v=>v.active).length,28);
 assert.ok(new Set(fleet.map(v=>v.personality)).size===4);
 const initial=fleet.map(v=>({x:v.x,z:v.z,g:v.generation}));
 let transitions=0,largest=0,visited=new Set(),moved=false;
 for(let n=0;n<35*120;n++){
   const prior=fleet.map(v=>({x:v.x,z:v.z,g:v.generation,road:v.roadId}));
   r.stepParkedTraffic(dt);
   for(const v of fleet)if(v.active){
     const a=prior[v.id];
     assert.ok(Number.isFinite(v.speed)&&v.speed>=0&&v.speed<58);
     assert.ok(insideDrivable(v,.2),"actual model center remains on the paved union");
     if(v.generation===a.g){
       largest=Math.max(largest,Math.hypot(v.x-a.x,v.z-a.z));
       if(v.roadId!==a.road)transitions++;
       if(Math.hypot(v.x-initial[v.id].x,v.z-initial[v.id].z)>100)moved=true;
     }
     visited.add(cityRoad(v.roadId).kind);
   }
 }
 assert.ok(transitions>=6&&visited.has("mkad")&&visited.has("arterial")&&moved);
 assert.ok(largest<.68,"no teleport in the visible pool");
 assert.deepEqual(r.worldPoint,player);
 assert.equal(r.drainEvents().length,0);
 const id=r.cityTraffic[0].generation;r.reset();
 assert.equal(r.cityTraffic.length,28);assert.ok(r.cityTraffic[0].generation>id);
 assert.equal(new CityRace({traffic:false}).cityTraffic.length,0);
});

test("city traffic exchanges actual impulse with player, keeps both bodies on road and stable IDs",()=>{
 const road=cityRoad("mkad:0"),r=new CityRace({traffic:true,roadId:road.id,offset:125});
 const p=r.worldPoint,yaw=r.yaw,v=r.cityTraffic[0];r.cityTraffic.forEach(o=>{o.active=o===v;});
 r.speed=27;
 const tx=Math.sin(yaw),tz=-Math.cos(yaw);
 Object.assign(v,{x:p.x+tx*4.7,z:p.z+tz*4.7,yaw,speed:9,vx:tx*9,vz:tz*9,rate:0,reaction:2,roadId:road.id,s:130,dir:1,lane:0});
 const generation=v.generation;step(r,3);
 const events=r.drainEvents().filter(e=>e.type==="impact");
 assert.ok(events.length===1&&events[0].trafficIndex===0&&events[0].zone==="front"&&events[0].trafficZone==="rear");
 assert.ok(v.speed>9&&r.speed<27&&r.isOnRoad);
 assert.equal(v.generation,generation);
 assert.ok(v.reaction>0);
 const original={x:v.x,z:v.z};step(r,45);
 assert.ok(Math.hypot(v.x-original.x,v.z-original.z)>1&&v.generation===generation);
 assert.ok(insideDrivable(v,.1)&&r.isOnRoad);
});

test("walking focus relocates only remote pool slots and never moves a parked car",()=>{
 const r=new CityRace({traffic:true}),park=r.worldPoint,focus={x:120,z:20};
 r.setTrafficFocus(focus);
 const prior=r.cityTraffic.map(v=>v.generation);let recycled=0;
 for(let i=0;i<13*120;i++){
   const before=r.cityTraffic.map(v=>({x:v.x,z:v.z,g:v.generation}));
   r.stepParkedTraffic(dt);
   for(const v of r.cityTraffic)if(v.active&&v.generation!==before[v.id].g){
     assert.ok(Math.hypot(before[v.id].x-focus.x,before[v.id].z-focus.z)>1120);
     assert.ok(Math.hypot(v.x-focus.x,v.z-focus.z)>=390);recycled++;
   }
 }
 assert.ok(recycled>=15);
 assert.deepEqual(r.worldPoint,park);
 assert.ok(r.cityTraffic.filter(v=>v.active&&v.generation>prior[v.id]).length>=15);
 r.setTrafficFocus(null);
});

test("inner-city junction traffic can turn and recover a tight curb without indefinite stuck cars",()=>{
 const r=new CityRace({roadId:"boulevard:3",offset:100,traffic:true});
 const fleet=r.cityTraffic;let largest=0,longestStall=0,transitions=0;
 for(let n=0;n<40*120;n++){
   const before=fleet.map(v=>({x:v.x,z:v.z,g:v.generation,road:v.roadId}));
   r.stepParkedTraffic(dt);
   for(const v of fleet)if(v.active){
     const p=before[v.id];
     assert.ok(insideDrivable(v,.1));
     longestStall=Math.max(longestStall,v.stalled);
     if(v.generation===p.g){largest=Math.max(largest,Math.hypot(v.x-p.x,v.z-p.z));if(v.roadId!==p.road)transitions++;}
   }
 }
 assert.ok(transitions>20&&largest<.68&&longestStall<1.8);
});

// Camera-domain test uses actual CityRace poses, not decorative cars or fixture
// teleport. Scope matches the road view: 220m circular range and forward cone.
function trafficAhead(r){
 const p=r.worldPoint,tx=Math.sin(r.yaw),tz=-Math.cos(r.yaw);
 const q=r.cityTraffic.filter(v=>{
  const dx=v.x-p.x,dz=v.z-p.z,advance=dx*tx+dz*tz,lateral=dx*(-tz)+dz*tx;
  return v.active&&Math.hypot(dx,dz)<220&&advance>12&&Math.abs(lateral)<advance*.8;
 });
 return [q.filter(v=>Math.cos(v.yaw-r.yaw)>.6).length,q.filter(v=>Math.cos(v.yaw-r.yaw)<-.6).length];
}
test("wide MKAD actually has visible moving traffic in both directions at entry, all ten lanes without extra slots",()=>{
 for(const id of ["mkad:0","mkad:5","mkad:12"])for(const offset of [100,cityRoad(id).length*.5])for(const reverse of [false,true]){
   const r=new CityRace({roadId:id,offset,reverse,traffic:true});
   const q=r.cityTraffic;
   assert.equal(q.length,28);assert.equal(q.filter(v=>v.active).length,28);
   const [same,opposite]=trafficAhead(r);
   assert.ok(same>=3&&opposite>=3,{id,offset,reverse,same,opposite});
   const lanes=new Set(q.filter(v=>v.roadId.startsWith("mkad")).map(v=>v.dir+":"+v.lane));
   assert.equal(lanes.size,10);
   assert.ok(q.every(v=>distance(v,r.worldPoint)>=45&&v.speed>10&&insideDrivable(v,.2)));
   for(const a of q)for(const b of q)if(a.id<b.id)assert.ok(distance(a,b)>=7.4,"no generated overlap");
 }
});

test("persistent corridor traffic replenishes incoming invisible actors and stays flowing while parked",async()=>{
 const {CITY_TRAFFIC_RECYCLE}=await import("../src/citytraffic.ts");
 const r=new CityRace({traffic:true}),p=r.worldPoint;let sum=0,samples=0,empty=0,maxSlow=0,recycled=0;
 for(let n=0;n<75*120;n++){
   const prior=r.cityTraffic.map(v=>({x:v.x,z:v.z,g:v.generation,active:v.active}));
   r.stepParkedTraffic(dt);
   if(n%600===0){
     const [a,b]=trafficAhead(r),total=a+b;sum+=total;samples++;empty+=Number(total<2);
     maxSlow=Math.max(maxSlow,r.cityTraffic.filter(v=>v.speed<3).length);
   }
   for(const v of r.cityTraffic){
     const old=prior[v.id];if(old.g===v.generation)continue;
     recycled++;assert.ok(!old.active||distance(old,p)>CITY_TRAFFIC_RECYCLE-.5);
     assert.ok(distance(v,p)>CITY_TRAFFIC_RECYCLE);
     const radial=(v.vx*(v.x-p.x)+v.vz*(v.z-p.z))/distance(v,p);
     assert.ok(radial<-.35*v.speed,"replacement heads toward observer");
     for(const other of r.cityTraffic)if(other!==v&&other.active)assert.ok(distance(v,other)>7.1,"new actor never appears through another");
   }
 }
 assert.ok(sum/samples>4.5&&empty===0&&maxSlow<=4,{average:sum/samples,empty,maxSlow});
 assert.ok(recycled>25&&r.cityTraffic.length===28);
 assert.deepEqual(r.worldPoint,p);
});

test("normal steering and throttle drive through live MKAD traffic for nearly a kilometre",async()=>{
 const {CITY_TRAFFIC_RECYCLE}=await import("../src/citytraffic.ts");
 const r=new CityRace({traffic:true}),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
 let both=0,frameCount=0,maxStep=0,hits=0,recycled=0;
 for(let n=0;n<40*120;n++){
   const p=r.worldPoint,proj=projectRoad(p),yaw=Math.atan2(proj.tangent.x,-proj.tangent.z);
   const across=(p.x-proj.point.x)*(-proj.tangent.z)+(p.z-proj.point.z)*proj.tangent.x;
   const error=wrap(yaw-r.yaw+Math.atan2(5-across,Math.max(18,r.magnitude*.9)));
   const keys=new Set();
   if(error>.035)keys.add("KeyD");if(error<-.035)keys.add("KeyA");
   // A conservative driver slows for the actual preceding car, using only
   // the real model's buttons. No state mutation or synthetic pose in play.
   let desired=28;
   for(const v of r.cityTraffic)if(v.active){
     const dx=v.x-p.x,dz=v.z-p.z,advance=dx*Math.sin(r.yaw)-dz*Math.cos(r.yaw),lateral=dx*Math.cos(r.yaw)+dz*Math.sin(r.yaw);
     if(advance>0&&advance<100&&Math.abs(lateral)<2.6){
       const lead=Math.max(0,v.vx*Math.sin(r.yaw)-v.vz*Math.cos(r.yaw));
       desired=Math.min(desired,Math.max(0,lead+(advance-13)*.38),Math.sqrt(lead*lead+Math.max(0,2*2.7*(advance-10))));
     }
   }
   if(r.speed<desired-.5)keys.add("KeyW");if(r.speed>desired+.55)keys.add("KeyS");
   const before=r.cityTraffic.map(v=>({g:v.generation,x:v.x,z:v.z,active:v.active}));
   r.step(dt,keys);hits+=r.drainEvents().filter(e=>e.type==="impact").length;
   maxStep=Math.max(maxStep,distance(p,r.worldPoint));assert.ok(r.isOnRoad);
   for(const v of r.cityTraffic)if(v.generation!==before[v.id].g){
     recycled++;assert.ok(!before[v.id].active||distance(before[v.id],p)>CITY_TRAFFIC_RECYCLE-1);
     assert.ok(distance(v,r.worldPoint)>CITY_TRAFFIC_RECYCLE);
   }
   if(n%(480)===0){frameCount++;const [a,b]=trafficAhead(r);both+=Number(a>=1&&b>=1);}
 }
 assert.ok(r.travelled>850&&r.travelled<1120,{travelled:r.travelled});
 assert.ok(both>=frameCount*.9&&maxStep<.36&&recycled>=15&&hits===0,{both,frameCount,maxStep,hits,recycled});
});

import {cityDepartureRun} from "../src/cityrace.ts";
import {insideCityWalkable,parkedClearance} from "../src/citymap.ts";
import {cityCafeAccess,walkableCityExterior} from "../src/citygeometry.ts";
import {makeCityWalkContext,localCityWalkContext,cityFootClear,cityFootStepClear} from "../src/city-walk.ts";
test("city departure chooser keeps the original MKAD start and adds the actual store approach",()=>{
 const standard=new CityRace({traffic:true}),highway=cityDepartureRun("mkad"),store=cityDepartureRun("univermag");
 assert.deepEqual(highway.worldPoint,standard.worldPoint);assert.equal(highway.yaw,standard.yaw);
 const poi=CITY_MAP.landmarks.find(p=>p.id==="univermag"),p=store.worldPoint;
 assert.equal(projectRoad(p).roadId,"parking-univermag");
 assert.equal(store.arrivedLandmark()?.id,poi.id);
 const dx=poi.building.door.x-p.x,dz=poi.building.door.z-p.z,doorDistance=Math.hypot(dx,dz);
 assert.ok(doorDistance>37&&doorDistance<50);
 assert.ok((dx*Math.sin(store.yaw)-dz*Math.cos(store.yaw))/doorDistance>.99);
 assert.ok(parkedClearance(p)>10);
 assert.ok(store.isOnRoad&&store.magnitude===0&&store.travelled===0&&store.points===0&&store.combo===1);
 assert.ok(store.cityTraffic.filter(v=>v.active).length>=19);
 assert.deepEqual(store.drainEvents(),[]);
 for(const npc of store.cityTraffic.filter(v=>v.active))assert.ok(Math.hypot(npc.x-p.x,npc.z-p.z)>20);
});
test("all five garage cars can drive, open the door and reset on the univermag access lane",()=>{
 const walk=makeCityWalkContext(CITY_MAP,cityCafeAccess,insideCityWalkable,walkableCityExterior);
 for(const id of ["bmw","sedan","wagon","van","civic"]){
   const r=cityDepartureRun("univermag");r.setCarModel(id,id==="civic"?{halfWidth:.88,halfLength:2.05}:undefined);
   const p=r.worldPoint,yaw=Math.PI-r.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
   const local=localCityWalkContext(walk,p,106),atCar=(x,z)=>({x:p.x+x*c+z*s,z:p.z-x*s+z*c});
   const door=atCar(1.47,.02),stepIn=atCar(1.78,-.41);
   assert.ok(cityFootClear(door,local)&&cityFootStepClear(door,stepIn,local),id+" actual door and foot entry are clear");
   assert.ok(r.isOnRoad,id+" valid hull");
   step(r,240,"KeyW");
   assert.ok(r.travelled>8&&r.isOnRoad&&r.speed>8,id+" can move along the aisle");
   assert.deepEqual(r.drainEvents().filter(e=>e.type==="impact"),[],id+" no spawn collision");
   r.reset();
   assert.deepEqual(r.worldPoint,p);assert.equal(r.points,0);assert.equal(r.travelled,0);assert.ok(r.isOnRoad);
 }
});

test('entry scene reserves a close adjacent lane for one of the existing 28 actors',()=>{
 for(const reverse of [false,true]){
   const r=new CityRace({traffic:true,reverse}),same=new CityRace({traffic:true,reverse});
   assert.deepEqual(r.cityTraffic,same.cityTraffic,'initial scene remains deterministic');
   const p=r.worldPoint,tx=Math.sin(r.yaw),tz=-Math.cos(r.yaw),a=r.cityTraffic[0];
   const forward=v=>(v.x-p.x)*tx+(v.z-p.z)*tz;
   const lateral=v=>(v.x-p.x)*-tz+(v.z-p.z)*tx;
   assert.ok(a.active&&Math.cos(a.yaw-r.yaw)>.8);
   assert.ok(forward(a)>38&&forward(a)<86);
   assert.ok(lateral(a)>4);
   assert.ok(distance(a,p)>=46);
   assert.equal(r.cityTraffic.length,28);
 }
});
