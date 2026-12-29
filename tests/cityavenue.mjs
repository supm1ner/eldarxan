import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {insideDrivable,insideCityWalkable,sampleRoad} from "../src/citymap.ts";
import {cityChunks,chunksNear,walkableCityExterior,surfaceLaneCoords} from "../src/citygeometry.ts";
import {avenueFootprint,avenuePlan,addAvenue} from "../src/cityavenue.ts";
const spawn=sampleRoad("mkad:0",100).point;
const nearby=chunksNear(cityChunks(),spawn.x,spawn.z,490);
const dest=(q,x)=>({x:q.point.x+x*Math.cos(q.yaw),z:q.point.z-x*Math.sin(q.yaw)});
function free(q){assert.ok(!insideDrivable(q),"road encroachment "+JSON.stringify(q));assert.ok(!insideCityWalkable(q,.22),"pedestrian encroachment "+JSON.stringify(q));assert.ok(walkableCityExterior(q,.30),"building encroachment");}
test("finite ring contains a designed medium-distance streetscape with no blocked route",()=>{
 const a=nearby.flatMap(c=>avenuePlan(c).rails);
 const f=nearby.flatMap(c=>avenuePlan(c).fixtures);
 const g=nearby.flatMap(c=>avenuePlan(c).gantries);
 assert.ok(a.length>80);assert.ok(f.length>40);assert.ok(g.length>=1);
 for(const side of [-1,1])for(const kind of ["trees","kiosk","shelter"])assert.ok(f.some(p=>p.kind===kind&&p.side===side));
 assert.ok(g.some(q=>q.road.road.id==="mkad:0"&&Math.hypot(q.point.x-spawn.x,q.point.z-spawn.z)<72));
 for(const q of a)for(const p of avenueFootprint(q.point,q.yaw,.3,q.length+.06))free(p);
 for(const q of f)for(const p of avenueFootprint(q.point,q.yaw,q.kind==="trees"?5:q.kind==="shelter"?5.2:4.7,q.kind==="trees"?3.4:q.kind==="shelter"?2.7:3.45))free(p);
 for(const q of g)for(const side of [-1,1])for(const p of avenueFootprint(dest(q,side*q.width*.5),q.yaw,.63,.66))free(p);
});
test("roadside details are two merged draws per occupied chunk with bounded geometry",()=>{
 let count=0,calls=0;const mats={art:new T.MeshBasicMaterial(),sign:new T.MeshBasicMaterial()};
 for(const c of nearby){
  const scene=new T.Group(),geos=addAvenue(scene,c,mats);
  assert.ok(scene.children.length<=2);assert.equal(scene.children.length,geos.length);calls+=geos.length;
  for(const geo of geos){
    const p=geo.attributes.position;const tris=(geo.index?.count??p.count)/3;count+=tris;
    assert.ok(tris<20000);assert.ok(geo.boundingSphere&&Number.isFinite(geo.boundingSphere.radius));
    if(geo.attributes.uv)assert.equal(geo.attributes.uv.count,p.count);
    for(let i=0;i<p.count;i++)assert.ok(Number.isFinite(p.getX(i)+p.getY(i)+p.getZ(i)));
    // No floor-level vertices occupy a driveable lane; overhead boards are at 6m+.
    if(!geo.attributes.uv)for(let i=0;i<p.count;i+=3)if(p.getY(i)<5.5)assert.equal(insideDrivable({x:p.getX(i),z:p.getZ(i)}),false);
  }
  geos.forEach(g=>g.dispose());
 }
 assert.ok(count<85000);assert.ok(calls<=20);mats.art.dispose();mats.sign.dispose();
});

test("shoulder distances are reconstructed after lateral coordinate interpolation, not baked into vertices",()=>{
 const c=nearby.find(o=>o.roads.some(s=>s.road.kind==="mkad"));
 const s=c.roads.find(s=>s.road.kind==="mkad"),h=s.road.width*.5;
 const left={x:s.a.x-s.nx*h,z:s.a.z-s.nz*h},right={x:s.a.x+s.nx*h,z:s.a.z+s.nz*h};
 const low=surfaceLaneCoords(s,left),high=surfaceLaneCoords(s,right),center=surfaceLaneCoords(s,s.a);
 for(const r of [low,high,center])assert.equal(r[3],s.road.lanes);
 const edge=x=>Math.max(0,Math.min(x,s.road.lanes-x))*3.65;
 assert.ok(edge(low[0])<1e-8&&edge(high[0])<1e-8);
 assert.ok(edge((low[0]+high[0])/2)>16);
 assert.ok(Math.abs((low[0]+high[0])/2-center[0])<1e-8);
 assert.equal(surfaceLaneCoords(undefined,{x:0,z:0})[3],-1);
});

test("flat road hardware is deterministic, stays in the driveable surface and off bridge joints", async()=>{
 const {roadFixings}=await import("../src/roadfixings.ts");
 const stats=[0,0,0];const keys=new Set();let patchNearSpawn=false;
 for(const c of cityChunks().values())for(const s of c.roads){
   const records=roadFixings(s);assert.deepEqual(records,roadFixings(s));
   for(const q of records){
     stats[q.kind-8]++;
     assert.ok(q.station>=s.s0-.000001&&q.station<s.s0+s.length);
     assert.ok(q.width>0&&q.length>0&&Math.abs(q.offset)+q.width/2<=s.road.width/2);
     const key=[s.road.id,q.station,q.kind].join(":");assert.ok(!keys.has(key));keys.add(key);
     const center={x:s.a.x+s.ux*(q.station-s.s0)+s.nx*q.offset,z:s.a.z+s.uz*(q.station-s.s0)+s.nz*q.offset};
     assert.ok(insideDrivable(center));
     if(s.road.id==="mkad:0"&&Math.abs(q.station-100)<85&&q.kind===10)patchNearSpawn=true;
     assert.ok(!s.road.bridges.some(b=>Math.abs(b.offset-q.station)<b.length/2+q.length/2));
   }
 }
 assert.ok(stats.every(n=>n>80));assert.ok(patchNearSpawn);
});

test("road albedo changes remain bounded; wet and repaired areas don't become opaque dark polygons", async()=>{
 const {ROAD_FINISH:f,roadFinishGLSL}=await import("../src/road-finish.ts");
 // All broad material factors are in linear colour space, and the same
 // constants are interpolated into the GLSL functions in both renderers.
 assert.ok(f.wetDiffuse/f.dryDiffuse>=.77);
 assert.ok(f.patchDiffuseMin>=.85&&f.patchDiffuseMax<=1.);
 assert.ok(1-f.rutLoss>=.86);
 assert.ok(f.sealLoss<=.42&&f.patchSeamLoss<=.30);
 assert.ok(roadFinishGLSL.includes(String(f.wetDiffuse))&&roadFinishGLSL.includes(String(f.patchDiffuseMin)));
 const read=(await import('node:fs/promises')).readFile;
 for(const p of ['cityroad','asphalt']){
   const shader=await read(new URL('../src/'+p+'.ts',import.meta.url),'utf8');
   assert.ok(shader.includes('${roadFinishGLSL}'));assert.ok(shader.includes('asphaltDiffuse(damp)'));
 }
 const shader=await read(new URL('../src/cityroad.ts',import.meta.url),'utf8');
 assert.ok(shader.includes('base=gradedAsphalt*asphaltPatch('));
 assert.ok(!shader.includes('if(radius>1.) discard'));
});

test("gantry face is above its own approaching right-hand carriageway, not the opposite one",()=>{
 const c=nearby.find(o=>avenuePlan(o).gantries.some(g=>g.road.road.id==="mkad:0"));
 const g=avenuePlan(c).gantries.find(o=>o.road.road.id==="mkad:0"),root=new T.Group();
 const a=new T.MeshBasicMaterial(),b=new T.MeshBasicMaterial(),geos=addAvenue(root,c,{art:a,sign:b});
 const mesh=root.getObjectByName("avenue/wayfinding");const p=mesh.geometry.attributes.position;
 const faces=[];
 for(let i=0;i<p.count;i+=6){
   const A=new T.Vector3().fromBufferAttribute(p,i),B=new T.Vector3().fromBufferAttribute(p,i+1),C=new T.Vector3().fromBufferAttribute(p,i+2);
   if(Math.abs((A.y+C.y)/2-7.1)>.01||Math.hypot((A.x+C.x)/2-g.point.x,(A.z+C.z)/2-g.point.z)>g.width/2)continue;
   const n=B.clone().sub(A).cross(C.clone().sub(A)).normalize();const dx=(A.x+C.x)/2-g.point.x,dz=(A.z+C.z)/2-g.point.z;
   // Driver heading = -normal; the right side is (normal.z, -normal.x).
   assert.ok(dx*n.z-dz*n.x>3);faces.push(n);
 }
 assert.equal(faces.length,2);assert.ok(faces[0].dot(faces[1])<-.99);
 geos.forEach(o=>o.dispose());a.dispose();b.dispose();
});
