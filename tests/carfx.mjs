import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFile } from "node:fs/promises";
import { CAR_CATALOG,createCarFX,snowStep,trafficFinish } from "../src/carfx.ts";

const sample = async name => {
  const bytes=await readFile(new URL('../public/models/'+name+'.glb',import.meta.url));
  return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
};
const findM=(obj,n)=>{let hit=null;obj.traverse(m=>{if(m.isMesh&&m.material.name===n&&!m.userData.carFxWheel)hit??=m;});return hit;};
const state={speed:19,steer:.22,winter:true,headlights:true,indicator:'left',cockpit:false,braking:false};

test('snow accumulates on stopped cars, sheds under airflow, never jumps in and out of cover',()=>{
 let parked=0,driving=0;for(let i=0;i<4500;i++){parked=snowStep(parked,1/60,0,true);driving=snowStep(driving,1/60,36,true);}
 assert.ok(parked>.65&&parked<1);assert.ok(driving<parked&&driving>.18);
 const underRoof=snowStep(parked,1/60,0,false);assert.ok(underRoof<parked&&underRoof>parked-.002);
});
test('actual vehicle GLBs: fleet swaps, paint isolation, working four-axle rim pairs, repair and driver camera',async()=>{
 const [sedan,wagon,van]=await Promise.all(['traffic','wagon','van'].map(sample));
 const bmw=sedan.clone();const body=findM(bmw,'Paint');body.material=body.material.clone();body.material.name='bmwcar_body1';
 const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van});
 assert.equal(CAR_CATALOG.length,4);
 assert.equal(fx.select('special'),false);assert.equal(fx.selected,'bmw');assert.equal(fx.paint('unset'),false);
 assert.equal(fx.paint('#1e59bd'),true);assert.equal(body.material.color.getHexString(),'1e59bd');
 const npcPaint=findM(wagon,'Paint').material.color.getHexString();
 assert.equal(fx.select('wagon'),true);assert.equal(bmw.visible,false);assert.equal(plates.visible,false);
 const alt=car.children.find(c=>c.visible&&c!==bmw&&c.children.some(o=>o.children.some(m=>m.userData.carFxWheel)));
 assert.ok(alt);assert.equal(alt.children.filter(h=>h.children.some(m=>m.userData.carFxWheel)).length,4);
 fx.paint('#ec3852');assert.equal(findM(wagon,'Paint').material.color.getHexString(),npcPaint);
 const panel=findM(alt,'Paint'),before=panel.geometry;
 const p=before.attributes.position.array.slice();
 assert.equal(fx.impact(-1,1,'front'),true);
 assert.notEqual(before,panel.geometry);
 const stored=panel.geometry.attributes.position;
 const original=before.attributes.position;
 let largest=0;for(let i=0;i<stored.count;i++)largest=Math.max(largest,Math.abs(original.getZ(i)-stored.getZ(i)));
 assert.ok(largest>.23,'front corner folds into the bonnet');
 assert.deepEqual(before.attributes.position.array,p,'source geometry unchanged');
 fx.update(1/60,{...state,cockpit:true});assert.equal(alt.visible,false);assert.ok(fx.snow>0);
 const cam=new T.PerspectiveCamera(),direction=new T.Vector3();
 car.position.set(-3,.04,8);car.rotation.y=Math.PI;
 fx.placeDriverCamera(cam);cam.getWorldDirection(direction);
 assert.ok(Math.abs(cam.position.x+3.385)<.005&&direction.z<-.98);
 fx.select('van');fx.update(1/60,{...state,cockpit:true});fx.placeDriverCamera(cam);assert.ok(cam.position.y>1.45);
 fx.reset();assert.equal(panel.geometry,before);assert.equal(fx.snow,0);assert.equal(body.material.color.getHexString(),'1e59bd');
});
test('NPC dents isolate shared source, keep tail controller and reset on recycle',async()=>{
 const source=await sample('traffic'),a=source.clone(),b=source.clone();
 const aM=findM(a,'Paint'),bM=findM(b,'Paint'),old=aM.geometry,tail=findM(a,'Tail').material;
 const npc=trafficFinish(a,12,true);npc.update(.5,true,30);npc.impact(1,.8,'rear');
 assert.notEqual(aM.geometry,old);assert.equal(bM.geometry,old);
 assert.equal(findM(a,'Tail').material,tail);assert.equal(aM.material.type,'MeshPhongMaterial');
 npc.reset();assert.equal(aM.geometry,old);
});

// Read the real BMW geometry without browser-only image decoding or external network.
// Geometry accessors, node transforms, names and GLB binary payload stay byte-for-byte intact.
async function geometryOnlyBMW(){
 const original=await readFile(new URL('../public/models/2025_bmw_330i_xdrive.glb',import.meta.url));
 const jsonSize=original.readUInt32LE(12);
 const j=JSON.parse(original.subarray(20,20+jsonSize));
 delete j.textures;delete j.images;delete j.samplers;
 for(const m of j.materials){
   delete m.extensions;
   for(const k of Object.keys(m))if(k.endsWith('Texture'))delete m[k];
   for(const k of Object.keys(m.pbrMetallicRoughness??{}))if(k.endsWith('Texture'))delete m.pbrMetallicRoughness[k];
 }
 const raw=Buffer.from(JSON.stringify(j)),json=Buffer.alloc((raw.length+3)&~3,32);raw.copy(json);
 const binary=original.subarray(20+jsonSize),header=Buffer.from(original.subarray(0,20));
 header.writeUInt32LE(20+json.length+binary.length,8);header.writeUInt32LE(json.length,12);
 const patched=Buffer.concat([header,json,binary]);
 return (await new GLTFLoader().parseAsync(patched.buffer.slice(patched.byteOffset,patched.byteOffset+patched.byteLength),'')).scene;
}
test('BMW high-detail shell dents at the struck corner; detached driver door switches with car',async()=>{
 const [bmw,sedan,wagon,van]=await Promise.all([geometryOnlyBMW(),sample('traffic'),sample('wagon'),sample('van')]);
 bmw.scale.setScalar(100);const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van});
 const shell=findM(bmw,'bmwcar_body1'),base=shell.geometry;
 let door;bmw.traverse(o=>{if(!door&&o.isMesh&&/left_door/i.test(o.name))door=o;});
 assert.ok(door);const hinge=new T.Group();car.add(hinge);hinge.attach(door);
 fx.select('sedan');assert.equal(door.visible,false);fx.select('bmw');assert.equal(door.visible,true);
 fx.impact(-1,.92,'front');assert.notEqual(base,shell.geometry);
 const gt=base.attributes.position,after=shell.geometry.attributes.position;
 const p=new T.Vector3(),q=new T.Vector3();car.updateMatrixWorld(true);let close=0,rear=0;
 for(let i=0;i<gt.count;i++){
   p.fromBufferAttribute(gt,i).applyMatrix4(shell.matrixWorld);q.fromBufferAttribute(after,i).applyMatrix4(shell.matrixWorld);
   const delta=p.distanceTo(q);
   if(p.x>0&&p.z>1)close=Math.max(close,delta);if(p.z<-.5)rear=Math.max(rear,delta);
 }
 assert.ok(close>.3);assert.ok(rear<.001);fx.reset();assert.equal(shell.geometry,base);
});

test('shaped secondary bodies preserve road footprint, isolate player wheels and share bounded traffic LOD',async()=>{
 const {roadVehicle}=await import('../src/roadcar.ts');
 for(const id of ['sedan','wagon','van']){
   const a=roadVehicle(id),b=roadVehicle(id,false),c=roadVehicle(id,false);
   assert.equal(a.hubs.length,4);
   assert.equal(b.hubs.length,0);
   const mat=new Set(),bb=new T.Box3().setFromObject(a.model);
   let meshCount=0,triangles=0;
   b.model.traverse(m=>{if(!m.isMesh)return;meshCount++;triangles+=m.geometry.index.count/3;mat.add(m.material.name);});
   assert.ok(meshCount<=10&&triangles<18000);
   assert.ok(bb.max.x<1.08&&bb.min.x>-1.08&&bb.max.z<2.42&&bb.min.z>-2.42);
   assert.ok(Math.abs(bb.min.y)<.012&&bb.max.y<2.2);
   assert.ok(mat.has('Tyre')&&mat.has('Alloy')&&mat.has('Window')&&mat.has('Head')&&mat.has('Tail'));
   assert.notEqual(b.model,c.model);
   assert.equal(findM(b.model,'Paint').geometry,findM(c.model,'Paint').geometry);
 }
});
