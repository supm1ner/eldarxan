import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {lightSnow} from "../src/light-snow.ts";
import {winterTree,ploughBank} from "../src/winter-tree.ts";
import {airlinerModel,civilFlyover} from "../src/cityflight.ts";
import {createMobilityVisual} from "../src/mobility-visual.ts";
import {MobilityRide} from "../src/mobility.ts";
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
