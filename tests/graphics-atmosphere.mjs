import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {lightSnow} from "../src/light-snow.ts";
import {winterTree,ploughBank,snowSpruce,snowCrust} from "../src/winter-tree.ts";
import {airlinerModel,civilFlyover} from "../src/cityflight.ts";
import {createMobilityVisual} from "../src/mobility-visual.ts";
import {MobilityRide} from "../src/mobility.ts";
import {readFileSync} from "node:fs";
import {skids,tyrePrint} from "../src/skids.ts";

test("light snowfall is shared, deterministic and responsive to live motion preferences",()=>{
 let reduced=false;const orig=globalThis.matchMedia;
 globalThis.matchMedia=()=>({get matches(){return reduced}});
 try{
  for(const [software,max] of [[true,1350],[false,3250]]){
   const s=new T.Group(),a=lightSnow(s,software,11,false),other=new T.Group();
   lightSnow(other,software,11,true);
   const p=s.children[0];assert.equal(s.children.length,1);assert.deepEqual(p.geometry.attributes.position.array,other.children[0].geometry.attributes.position.array);
   reduced=false;a.update(1/60,321,25);assert.equal(p.geometry.drawRange.count,max);assert.equal(p.material.uniforms.origin.value,321);
   reduced=true;a.update(1,370,60);assert.ok(p.geometry.drawRange.count<max*.27);assert.equal(p.material.uniforms.motion.value,0);
   assert.ok(p.material.uniforms.clock.value<.10);
  }
 }finally{if(orig===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=orig;}
});
test("trees and banks are bounded single geometries and never corrode collision extents",()=>{
 for(const [m,minH,maxH,limit] of [[winterTree(),6,8,4000],[ploughBank(),.3,.8,1000]]){
  m.computeBoundingBox();const b=m.boundingBox;
  assert.ok(b.max.y>minH&&b.max.y<maxH);assert.ok(b.min.y>-.2);assert.ok(m.index.count/3<limit);
  assert.equal(m.attributes.position.count,m.attributes.color.count);
  for(const v of m.attributes.position.array)assert.ok(Number.isFinite(v));
 }
});
test("three animated rigs retain wheels / fork steering with a bounded draw budget",()=>{
 for(const id of ["gyro","scooter","chair"]){
  const rig=createMobilityVisual(id),ride=new MobilityRide(id,{x:10,z:-10,yaw:0});
  rig.update(ride.pose(),{x:1,z:2});assert.deepEqual(rig.root.position.toArray(),[9,0,-12]);
  let nodes=0;rig.root.traverse(o=>{if(o.isMesh){nodes++;assert.ok(o.geometry.attributes.position.count>0)}});
  assert.ok(nodes<32,id+" draw count: "+nodes);
  rig.update({...ride.pose(),airSpin:.9,jumpY:.6,lean:.1,steer:.6,wheelRoll:1.9,boosting:true});
  assert.equal(rig.root.getObjectByName("fictional-boost").visible,id==="chair");
  rig.dispose();rig.dispose();
 }
});
test("twinjet body is batched, has a fixed flight route, and never strobes under reduced motion",()=>{
 const a=airlinerModel();a.body.geometry.computeBoundingBox();assert.ok(a.body.geometry.boundingBox.max.x>14);
 assert.equal(a.group.children.length,7);
 const orig=globalThis.matchMedia;globalThis.matchMedia=()=>({matches:true});
 try {
  const parent=new T.Group(),tick=civilFlyover(parent);tick(12,48,18);
  const g=parent.children[0];assert.equal(g.visible,true);assert.equal(g.position.x,48);
  assert.deepEqual(g.children.slice(3).map(o=>o.visible),[false,false,false,false]);tick(19,48,18);assert.equal(g.visible,false);
 }finally{if(orig===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=orig;}
});
test("skid footprint feathers edges and does not bridge discontinuities or zero travel",()=>{
 const tex=tyrePrint(),a=tex.image.data;assert.ok(a[3]<4);assert.ok(a[(24*4)+3]>120);
 const scene=new T.Scene(),tick=skids(scene),r={parking:false,distance:0,magnitude:10,yaw:0,x:0,slip:.5,handbrake:true};
 tick(r,true);tick(r,true);const mesh=scene.children[0];assert.equal(mesh.count,0);
 tick({...r,distance:.5},true);assert.equal(mesh.count,2);
 tick({...r,distance:80},true);assert.equal(mesh.count,2);tick(r,false);assert.equal(mesh.count,0);
});


test("a deterministic library of 3D winter tree shapes varies without exceeding fixed detail budgets",()=>{
 const trees=[0,1,2].map(n=>winterTree(n));
 for(const g of trees){g.computeBoundingBox();assert.ok(g.boundingBox.max.y<8);assert.ok(g.index.count/3<3000);}
 assert.notDeepEqual(trees[0].attributes.position.array,trees[1].attributes.position.array);
 for(let i=0;i<2;i++){const fir=snowSpruce(i);fir.computeBoundingBox();assert.ok(fir.boundingBox.max.y<6);
   assert.ok(fir.index.count/3<1800);assert.ok(fir.attributes.color.count===fir.attributes.position.count);}
 const crust=snowCrust();crust.computeBoundingBox();assert.ok(crust.boundingBox.max.y<.03&&crust.boundingBox.min.y>=0);
 assert.equal(crust.attributes.color.itemSize,4);
 assert.ok(crust.attributes.color.getW(crust.attributes.color.count-1)===0);
});

test("original driver glTF preserves the dyeable Eldarhanka shirt, sane shape bounds and embedded assets",()=>{
 const bytes=readFileSync(new URL("../public/models/player.glb",import.meta.url));
 assert.equal(bytes.toString("utf8",0,4),"glTF");
 const len=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+len));
 const shirt=doc.materials.findIndex(m=>m.name==="Eldarhanka");
 assert.ok(shirt>=0&&doc.materials[shirt].pbrMetallicRoughness.baseColorTexture);
 assert.ok(doc.images.every(i=>i.bufferView!==undefined));
 assert.ok(doc.buffers.every(b=>b.uri===undefined));
 const pos=doc.meshes.flatMap(m=>m.primitives.map(p=>doc.accessors[p.attributes.POSITION]));
 const min=Math.min(...pos.map(p=>p.min[1])),max=Math.max(...pos.map(p=>p.max[1]));
 assert.ok(min>=0&&min<.02,"feet at ground");assert.ok(max>1.8&&max<1.9,"same height");
 assert.ok(bytes.length<950000);
 const primitive=doc.meshes.flatMap(m=>m.primitives).find(p=>p.material===shirt);
 assert.ok(primitive.attributes.TEXCOORD_0!==undefined);
});

test("skid phase is independent of frame rate and pressure follows actual lateral slip",()=>{
 const simulate=step=>{
   const scene=new T.Scene(),tick=skids(scene);
   for(let i=0;i<=Math.round(2/step);i++)tick({parking:true,distance:i*step,magnitude:10,yaw:0,x:0,slip:.42,handbrake:true},true);
   const m=scene.children[0],att=m.geometry.getAttribute("treadInfo"),last=m.count-2;
   return {distance:Array.from({length:m.count},(_,i)=>i%2===0?att.getY(i):0).reduce((a,b)=>a+b),phase:att.getX(last),alpha:att.getZ(last)};
 };
 const a=simulate(.20),b=simulate(.10);assert.ok(Math.abs(a.distance-b.distance)<.011);
 assert.ok(Math.abs(a.phase-b.phase)<.011);assert.ok(a.alpha>.5&&a.alpha<.65);
});

test("the detail pass preserves a strict small-vehicle triangle budget",()=>{
 for(const id of ["gyro","scooter","chair"]){
  const rig=createMobilityVisual(id);let count=0;rig.root.traverse(m=>{if(m.isMesh)count+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;});
  assert.ok(count<21000,id+": "+count);rig.dispose();
 }
});

import {projectParcels,lampMood,practicalLight,highwayStations,HORIZON_MIN,HORIZON_MAX,HORIZON_ELEVATION} from "../src/night-atmosphere.ts";
import {cityChunks} from "../src/citygeometry.ts";
import {sampleRoad} from "../src/citymap.ts";

test("the night horizon contains only existing distant city parcels in stable azimuth bounds",()=>{
 const index=cityChunks(),all=[...index.values()].flatMap(q=>q.buildings);
 const spawn=sampleRoad("mkad:0",38).point,sky=projectParcels(all,spawn.x,spawn.z);
 assert.ok(sky.length>30);
 assert.deepEqual(sky,projectParcels(all,spawn.x,spawn.z));
 for(let i=0;i<sky.length;i++){
   const k=sky[i];
   assert.ok(k.distance>=HORIZON_MIN&&k.distance<=HORIZON_MAX);
   assert.ok(k.u>=0&&k.u<1&&k.span>0&&k.span<.1&&k.bottom<0&&k.top<=HORIZON_ELEVATION);
   if(i)assert.ok(sky[i-1].distance>=k.distance);
 }
 assert.notDeepEqual(sky,projectParcels(all,spawn.x+40,spawn.z));
});
test("practical lamps keep stable colors and power, rebase scene coordinates and bound low-end shaders",()=>{
 const lights=[...cityChunks().values()].flatMap(q=>q.lamps);
 const colors=new Set(lights.map(l=>lampMood(l).hex));
 assert.ok(colors.size===2);
 for(const l of lights.slice(0,40)){
   const a=lampMood(l);assert.deepEqual(a,lampMood(l));
   assert.ok(a.power>=.9&&a.power<=1.14);
 }
 for(const low of [true,false]){
   const lighting=practicalLight(low),n=low?4:6,a=new T.MeshBasicMaterial(),b=new T.MeshBasicMaterial();
   assert.equal(lighting.lamps.length,n);
   lighting.update(lights.slice(0,n),500);
   assert.equal(lighting.lamps[0].y,lights[0].tipZ+500);
   lighting.install(a);lighting.install(b,true);
   const sh=()=>({vertexShader:"#include <project_vertex>",fragmentShader:"#include <color_fragment>",uniforms:{}});
   const facade=sh(),ground=sh();a.onBeforeCompile(facade,{});b.onBeforeCompile(ground,{});
   assert.ok(facade.vertexShader.includes("streetWash"));assert.ok(ground.fragmentShader.includes("streetWash"));
   assert.ok(facade.vertexShader.includes("practicalLamps["+n+"]"));
   lighting.update([],500);assert.ok(lighting.lamps.every(p=>p.w===0));
 }
});

test("highway practical sources cross a fixture station without teleporting light",()=>{
 for(const d of [-48,-24,0,24,48,240]){
   const a=highwayStations(d-.001),b=highwayStations(d+.001);
   const stayed=a.findIndex((q,i)=>q.station===b[i].station);
   assert.ok(stayed>=0);
   assert.equal(a[stayed].fade,b[stayed].fade);
   assert.ok(a[1-stayed].fade<.00001&&b[1-stayed].fade<.00001);
 }
});

test("sky azimuth wrap uses a filtered periodic cloud field without derivative-dependent mip seams",()=>{
 const file=readFileSync(new URL("../src/world.ts",import.meta.url),"utf8");
 assert.match(file,/clouds\.wrapS=T\.RepeatWrapping/);
 assert.match(file,/clouds\.generateMipmaps=false;clouds\.minFilter=T\.LinearFilter/);
 assert.match(file,/texture2D\(strata,vec2\(az,/);
 assert.doesNotMatch(file,/texture2D\(strata,vec2\(fract\(az\)/);
});

import {CITY_MAP} from "../src/citymap.ts";
import {rankLuminaires,storeLuminaires,practicalSlots} from "../src/city-luminaires.ts";
import {storePoint,planStoreDistrict} from "../src/citystore-layout.ts";
test("parking geometry and shaded receivers share the exact same physical lamp head and height",()=>{
 const store=CITY_MAP.landmarks.find(l=>l.kind==="department-store");
 const plan=planStoreDistrict(store),sources=storeLuminaires(store);
 assert.ok(sources.length>=8);assert.equal(sources.length,plan.lamps.length);
 for(let i=0;i<plan.lamps.length;i++){
   const a=plan.lamps[i],l=sources[i],p=storePoint(store,a.u+a.toward*1.39,a.v);
   assert.equal(l.tipX,p.x);assert.equal(l.tipZ,p.z);assert.equal(l.height,a.h-.18);
   assert.equal(lampMood(l).hex,0xffe6c6);
   const nearby=rankLuminaires(sources,p.x,p.z);assert.strictEqual(nearby[0],l);
   const uniforms=practicalLight(true);uniforms.update(nearby,155.5);
   assert.ok(Math.abs(uniforms.heights[0]-l.height)<1e-5);assert.equal(uniforms.lamps[0].y,p.z+155.5);
 }
});
test("local material highlights keep fixture IDs through reorder and fade before reassignment",()=>{
 const q=i=>({x:i*15,z:12,tipX:i*15+1,tipZ:12,heading:1,radius:14});
 const [a,b,c]=[q(0),q(1),q(2)],track=practicalSlots();
 const snap=(ls,dt)=>track(ls,dt).map(s=>[s.at,s.power]);
 assert.deepEqual(snap([a,b],0),[[a,1],[b,1]]);
 assert.deepEqual(snap([b,a],1/60),[[a,1],[b,1]]);
 let state=snap([b,c],1/60);assert.deepEqual(state,[[a,.875],[b,1]]);
 for(let i=0;i<6;i++)state=snap([b,c],1/60);
 assert.deepEqual(state,[[a,.125],[b,1]]);
 assert.deepEqual(snap([b,c],1/60),[[c,.125],[b,1]]);
 for(let i=0;i<15;i++)state=snap([],1/60);
 assert.deepEqual(state,[[null,0],[null,0]]);
});
test("real material shader chains incidence, beam cutoff and exposure",()=>{
 const l=practicalLight(true),a=new T.MeshBasicMaterial();l.install(a);const b=T.ShaderLib.basic;
 const p={vertexShader:b.vertexShader,fragmentShader:b.fragmentShader,uniforms:{}};a.onBeforeCompile(p,{});
 l.beam.set(8,0,Math.PI/2,1);assert.deepEqual(p.uniforms.dippedDriver.value.toArray(),[8,0,Math.PI/2,1]);
 assert.equal((p.vertexShader.match(/practicalWash=streetWash/g)||[]).length,1);
 for(const token of ["dFdx(practicalWorld)","dippedBody(practicalWorld)","#include <tonemapping_fragment>"])assert.ok(p.fragmentShader.includes(token));
 l.beam.w=0;assert.equal(p.uniforms.dippedDriver.value.w,0);
});
