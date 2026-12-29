import {test} from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import * as T from 'three';
import {CITY_MAP,landmark,insideCityWalkable,navigateToLandmark} from '../src/citymap.ts';
import {makeCityWalkContext,cityFootClear,cityFootStepClear} from '../src/city-walk.ts';
import {officeLocal,officeWorld,officeInside,officeZone,officeClear} from '../src/office-layout.ts';
import {cityCafeAccess,walkableCityExterior} from '../src/citygeometry.ts';
const hook=registerHooks({resolve(s,c,n){if(s==="./world"&&c.parentURL?.endsWith("/parking.ts"))return{url:"data:text/javascript,export const ground=()=>({position:{set(){}},visible:true});",shortCircuit:true};return n(s,c)}});
const {parking}=await import('../src/parking.ts');hook.deregister();
const p=landmark('rassvet-office'),o={axis:p.parking.direction,door:p.building.door},gp=(x,z)=>officeWorld({x,z},o);
const ctx=makeCityWalkContext(CITY_MAP,cityCafeAccess,insideCityWalkable,walkableCityExterior);
test('office is graph-connected; authored geometry and all floors are offline',()=>{
 const q=navigateToLandmark(landmark('univermag').parking.center,p.id);assert.ok(q.distance>1000);assert.deepEqual(q.points.at(-1),p.parking.center);
 const buf=gunzipSync(readFileSync(new URL('../public/models/rassvet-office.glb.gz',import.meta.url)));assert.equal(buf.toString('ascii',0,4),'glTF');
 const g=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));assert.equal(g.meshes.length,12);
 assert(!g.images.some(x=>x.uri));for(const f of [0,1,2])for(const kind of ['shell','rooms'])assert(g.nodes.some(n=>n.name==='Rassvet_'+f+'_'+kind+'_opaque'));
});
test('building walls, furniture and upstairs window block, open central threshold passes',()=>{
 assert(cityFootStepClear(gp(0,12),gp(0,8),ctx));for(const x of [-4,3,7])assert(!cityFootStepClear(gp(x,11),gp(x,8),ctx));assert(!officeClear({x:0,z:10},1));
 assert(!cityFootStepClear(gp(-13,4),gp(-10.6,4),ctx));assert(cityFootClear(gp(4.8,-3.3),ctx));assert(!officeInside({x:0,z:11}));
});
test('actual pedestrian, from parked car through the doorway at running speed, visits the lift, eight offices and returns',()=>{
 const old=globalThis.document,btn={textContent:'',disabled:true};globalThis.document={getElementById:()=>btn};
 try{
  const scene=new T.Scene(),car=new T.Group(),driver=new T.Group(),bmw=new T.Group(),look={yaw:0,pitch:0,zoom:1},camera=new T.PerspectiveCamera();
  const at=gp(0,19),distance=-at.z;car.position.set(at.x,0,0);const walk=parking(scene,driver,car,bmw,look),snap=car.position.toArray();
  assert(walk.exitCity(distance,ctx));const door=walk.worldPoint;
  const step=(n,key=false)=>{let v=false;for(let i=0;i<n;i++)v=walk.update(1/120,key?new Set(['KeyW','ShiftLeft']):new Set(),camera)||v;return v;};
  const moveWorld=(q)=>{for(let i=0;i<700;i++){const cur=walk.worldPoint,dx=q.x-cur.x,dz=q.z-cur.z;if(Math.hypot(dx,dz)<.09){step(30);return;}look.yaw=Math.atan2(dx,-dz);step(1,true);}assert.fail('blocked '+JSON.stringify([officeLocal(walk.worldPoint,o),officeLocal(q,o)]));};
  const move=(x,z)=>moveWorld(gp(x,z));move(0,12);move(0,8);assert.match(btn.textContent,/Лобби/);
  assert.equal(walk.officeLiftTo(2),false);move(0,3.6);move(4.8,3.6);move(4.8,-3.35);assert.match(btn.textContent,/Лифт/);
  for(const f of [1,2]){assert(walk.officeLiftTo(f));step(130);assert.equal(walk.officeLevel,f);assert(camera.position.y>f*5+1.5);move(4.8,.8);
   for(let j=0;j<4;j++){const x=-10.29+6*j;move(x,.8);move(x,2.8);assert.equal(officeZone(officeLocal(walk.worldPoint,o),f),'Кабинет '+(f+1)+'0'+(j+1));move(x,.8);}
   move(4.8,.8);move(4.8,-3.35);
  }
  walk.enter();step(130);assert.equal(walk.officeLevel,0);move(4.8,3.6);move(0,3.6);move(0,8);move(0,12);moveWorld(door);assert.match(btn.textContent,/Сесть/);walk.enter();assert(step(235));assert.deepEqual(snap,car.position.toArray());
 }finally{globalThis.document=old;}
});
