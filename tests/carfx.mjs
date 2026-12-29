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
 const [sedan,wagon,van,civic]=await Promise.all(['traffic','wagon','van','honda-civic-eg'].map(sample));
 const bmw=sedan.clone();const body=findM(bmw,'Paint');body.material=body.material.clone();body.material.name='bmwcar_body1';
 const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van,civic});
 assert.equal(CAR_CATALOG.length,5);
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
 assert.ok(fx.select('civic')); const authentic=car.getObjectByName('Honda Civic EG');
 assert.ok(authentic?.visible&&authentic.getObjectByName('civic-eg'));
 const civicPaint=findM(authentic,'Paint'), originalPaint=findM(civic,'Paint').material.color.getHexString();
 fx.paint('#743152'); assert.equal(civicPaint.material.color.getHexString(),'743152');
 assert.equal(findM(civic,'Paint').material.color.getHexString(),originalPaint);
 fx.update(1/60,{...state,cockpit:false});
 assert.ok(authentic.children.filter(c=>c.name.startsWith('civic-wheel-')).every(h=>Math.abs(h.rotation.x)>.1));
 const indicator=findM(authentic,'Indicator');assert.ok(indicator?.material.customProgramCacheKey().includes('civic-turn'));
 fx.select('bmw');assert.equal(authentic.visible,false);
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
 const [bmw,sedan,wagon,van,civic]=await Promise.all([geometryOnlyBMW(),sample('traffic'),sample('wagon'),sample('van'),sample('honda-civic-eg')]);
 bmw.scale.setScalar(100);const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van,civic});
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
   assert.ok(meshCount<=11&&triangles<18000);
   assert.ok(bb.max.x<1.08&&bb.min.x>-1.08&&bb.max.z<2.42&&bb.min.z>-2.42);
   assert.ok(Math.abs(bb.min.y)<.012&&bb.max.y<2.2);
   assert.ok(mat.has('Tyre')&&mat.has('Alloy')&&mat.has('Window')&&mat.has('Head')&&mat.has('Tail'));
   assert.notEqual(b.model,c.model);
   assert.equal(findM(b.model,'Paint').geometry,findM(c.model,'Paint').geometry);
 }
});

test('minor contacts scuff without reshaping, strong centred hits stay centred, repeated impacts remain bounded',async()=>{
 const {damageState,crushPoint}=await import('../src/damagefx.ts'),a=damageState(),p=new T.Vector3();
 assert.ok(a.add(0,.07,'front'));assert.equal(a.active.value,1);
 const original=[.29,.70,2.24];assert.deepEqual(crushPoint(...original,a.hits,p).toArray(),original);
 for(let i=0;i<20;i++)a.add(0,.87,'front');
 assert.equal(a.hits.length,1);
 const l=crushPoint(-.36,.71,2.24,a.hits,new T.Vector3()),r=crushPoint(.36,.71,2.24,a.hits,new T.Vector3());
 assert.ok(Math.abs(l.x+r.x)<1e-8);assert.ok(Math.abs(l.z-r.z)<1e-8);
 assert.ok(2.24-r.z>.26&&2.24-r.z<=.49);
 assert.deepEqual(crushPoint(.53,.73,-1.95,a.hits,p).toArray(),[.53,.73,-1.95]);
 a.add(-1,.82,'side');const side=crushPoint(.94,.70,.0,a.hits,new T.Vector3());
 assert.ok(side.x<.84&&side.x>.68);
 assert.deepEqual(crushPoint(-.94,.70,.0,a.hits,p).toArray(),[-.94,.70,0]);
 for(const h of a.hits)assert.ok(h.power<=1);
 a.reset();assert.equal(a.active.value,0);assert.ok(a.marks.value.every(v=>v.w===0));
});
test('panel joins keep continuous coordinates and untouched baked normals',async()=>{
 const {crush,repair,damageState}=await import('../src/damagefx.ts'),d=damageState();
 const g=new T.BufferGeometry(),positions=[.5,.8,2.18,.7,.8,2.22,.6,.9,2.15,.5,.7,-2.18,.6,.7,-2.18,.5,.8,-2.18];
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(positions.map((_,i)=>i%3===1?1:0),3));
 const p1={mesh:new T.Mesh(g),frame:new T.Matrix4()},matrix=new T.Matrix4().makeTranslation(.20,0,.30);
 const g2=g.clone().applyMatrix4(matrix.clone().invert()),p2={mesh:new T.Mesh(g2),frame:matrix};
 d.add(-1,.9,'front');crush(p1,d.hits);crush(p2,d.hits);
 const a=p1.mesh.geometry.attributes.position,b=p2.mesh.geometry.attributes.position;
 for(let i=0;i<a.count;i++){
   const p=new T.Vector3().fromBufferAttribute(a,i),q=new T.Vector3().fromBufferAttribute(b,i).applyMatrix4(matrix);
   assert.ok(p.distanceTo(q)<1e-5,'same seam position');
 }
 assert.deepEqual([...p1.mesh.geometry.attributes.normal.array.slice(9)],[...g.attributes.normal.array.slice(9)],'unstruck normals retained byte-for-byte');
 repair(p1);repair(p2);assert.equal(p1.mesh.geometry,g);assert.equal(p2.mesh.geometry,g2);
});
test('secondary indicators are actual left/right lenses in front and tail, isolated across paint and damage',async()=>{
 const {roadVehicle}=await import('../src/roadcar.ts');
 for(const id of ['sedan','wagon','van']){
   const {model}=roadVehicle(id,true);
   for(const [name,sign] of [['SignalLeft',1],['SignalRight',-1]]){
     const mesh=findM(model,name);assert.ok(mesh);
     const p=mesh.geometry.attributes.position;let front=0,rear=0;
     for(let i=0;i<p.count;i++){
       assert.ok(p.getX(i)*sign>.4);
       assert.ok(Math.abs(p.getZ(i))<=2.40); // no offset billboards or external blocks
       if(p.getZ(i)>2)front++;if(p.getZ(i)<-2)rear++;
     }
     assert.ok(front&&rear);assert.equal(mesh.material.emissiveIntensity,0);
   }
 }
});

test('BMW driver view uses actual model cockpit and clear reversible glazing',async()=>{
 const [bmw,sedan,wagon,van,civic]=await Promise.all([geometryOnlyBMW(),sample('traffic'),sample('wagon'),sample('van'),sample('honda-civic-eg')]);
 bmw.scale.setScalar(100);const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const nativeInterior=findM(bmw,'bmwcar_interior1'),glass=findM(bmw,'bmwcar_glass1'),trim=findM(bmw,'bmwcar_plast1');
 assert.ok(nativeInterior&&glass&&trim);
 const originalGeometry=nativeInterior.geometry;
 glass.material.opacity=.85;
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van,civic});
 fx.update(1/60,{...state,cockpit:true});
 assert.ok(bmw.visible&&nativeInterior.visible&&trim.visible);
 assert.equal(nativeInterior.geometry,originalGeometry);
 assert.equal(glass.material.opacity,.09);
 assert.equal(glass.material.depthWrite,false);
 const camera=new T.PerspectiveCamera(),direction=new T.Vector3();
 car.rotation.y=Math.PI;fx.placeDriverCamera(camera);camera.getWorldDirection(direction);
 assert.ok(camera.position.x<-.32&&camera.position.x>-.45&&camera.position.y>1.15&&camera.position.y<1.38);
 assert.ok(direction.z<-.99&&Math.abs(direction.x)<.01);
 car.updateWorldMatrix(true,true);
 // Sightline through native geometry: a forward ray must not hit opaque
 // trim/interior/hood within the cabin. Glazing remains visible but clear.
 const ray=new T.Raycaster(camera.position,direction,0,1.10);
 const block=ray.intersectObjects([nativeInterior,trim,findM(bmw,'bmwcar_body1')],false);
 assert.equal(block.length,0,'BMW driver gaze must clear dashboard, headrest and roof');
 // Ensure an upward central ray at 18° also clears the aperture; prevents the
 // roof filling much of the first-person view as in the original test frame.
 const upward=new T.Raycaster(camera.position,new T.Vector3(0,Math.sin(Math.PI*.1),-Math.cos(Math.PI*.1)),.04,3);
 assert.equal(upward.intersectObjects([nativeInterior,trim,findM(bmw,'bmwcar_body1')],false).length,0);
 fx.update(1/60,{...state,cockpit:false}); assert.equal(glass.material.opacity,.85);assert.equal(bmw.visible,true);
 fx.select('wagon');fx.update(1/60,{...state,cockpit:true}); assert.equal(bmw.visible,false);
});

test('Honda Civic cockpit retains native dash, seats and steering wheel with working analog telemetry',async()=>{
 const [bmw,sedan,wagon,van,civic]=await Promise.all([geometryOnlyBMW(),sample('traffic'),sample('wagon'),sample('van'),sample('honda-civic-eg')]);
 const trimSource=civic.getObjectByName('civic-egTrim'),sourceGeometry=trimSource.geometry,sourceIndices=sourceGeometry.index.count;
 bmw.scale.setScalar(100);const car=new T.Group(),plates=new T.Group();car.add(bmw,plates);
 const fx=createCarFX({car,bmw,plates,wheels:[],sedan,wagon,van,civic});
 fx.select('civic');
 const native=car.getObjectByName('Honda Civic EG'),trim=native.getObjectByName('civic-egTrim'),
   seats=native.getObjectByName('civic-egCabinCloth'),glass=native.getObjectByName('civic-egWindow'),
   pivot=native.getObjectByName('Civic original steering pivot'),wheel=pivot.getObjectByName('Original Civic steering wheel'),
   gauge=native.getObjectByName('Civic analog instruments');
 assert.ok(native&&trim&&seats&&glass&&pivot&&wheel&&gauge);
 assert.equal(sourceGeometry,trimSource.geometry,'source GLB geometry not changed');
 assert.equal(trim.geometry.index.count+wheel.geometry.index.count,sourceIndices,'all original wheel/dash triangles retained exactly');
 assert.ok(wheel.geometry.attributes.position.count<1000);
 assert.ok(gauge.geometry.attributes.position.count<250,'small gauge face, not a new dashboard');
 const tint=glass.material.opacity;
 fx.update(.2,{...state,cockpit:true,speed:20,steer:.20,rev:.65});
 assert.ok(native.visible&&seats.visible&&trim.visible);
 assert.ok(!car.getObjectByName('Driver cockpit').visible);
 assert.equal(glass.material.opacity,.075);
 assert.equal(gauge.userData.kmh,72);
 assert.equal(gauge.userData.rpm,4900);
 assert.ok(pivot.quaternion.angleTo(new T.Quaternion())>.5);
 const eye=new T.PerspectiveCamera(),dir=new T.Vector3();car.rotation.y=Math.PI;fx.placeDriverCamera(eye);eye.getWorldDirection(dir);
 assert.ok(eye.position.x<-.33&&eye.position.x>-.39&&eye.position.y>1.08&&eye.position.y<1.17&&dir.z<-.99);
 car.updateWorldMatrix(true,true);
 const opaque=[trim,seats,native.getObjectByName('civic-egPaint')];
 assert.equal(new T.Raycaster(eye.position,dir,.04,2.5).intersectObjects(opaque,false).length,0);
 const upper=new T.Vector3(0,Math.sin(Math.PI/9),-Math.cos(Math.PI/9));
 assert.equal(new T.Raycaster(eye.position,upper,.04,3).intersectObjects(opaque,false).length,0);
 fx.update(0,{...state,cockpit:true,speed:0,steer:0,rev:.15});assert.equal(gauge.userData.kmh,72,'pause retains actual needle positions');
 fx.update(1/60,{...state,cockpit:false});assert.equal(glass.material.opacity,tint);
 fx.select('bmw');assert.ok(!native.visible);
 fx.reset();assert.equal(gauge.userData.kmh,0);
});

test('paint stack distinguishes enamel, glazing and rubber without high-cost transmission or NPC clearcoat', async()=>{
 const {finishVehicleSurface}=await import('../src/vehiclefinish.ts');
 const surface=(name)=>{const a=new T.MeshStandardMaterial({color:'#3c5159'});a.name=name;return a;};
 const paint=surface('Paint'),hero=finishVehicleSurface(paint,false),traffic=finishVehicleSurface(paint,false,false),software=finishVehicleSurface(paint,true);
 assert.ok(hero.isMeshPhysicalMaterial&&hero.clearcoat===1&&hero.clearcoatRoughness<hero.roughness);
 assert.notEqual(hero,paint);assert.equal(paint.isMeshPhysicalMaterial,undefined);
 assert.ok(traffic.isMeshStandardMaterial&&!traffic.isMeshPhysicalMaterial);
 assert.ok(software.isMeshPhongMaterial);
 const softGlass=surface('bmwcar_glass1');softGlass.transparent=true;softGlass.opacity=.85;
 const original=new T.MeshPhysicalMaterial({color:'#71858c',transparent:true,opacity:.85,transmission:.65});original.name=softGlass.name;
 const glass=finishVehicleSurface(original,false),tire=finishVehicleSurface(surface('Tyre'),false);
 assert.equal(glass.transmission,0);assert.equal(original.transmission,.65);assert.ok(glass.transparent);
 assert.ok(tire.roughness>.74&&tire.metalness===0&&glass.roughness<.18);
 assert.ok(finishVehicleSurface(surface('Tyre'),true).shininess<software.shininess);
});

test('winter finish and localized damage compose on clearcoat without additional meshes and reset as one state',async()=>{
 const {coat}=await import('../src/snowfx.ts'),{installWear,damageState}=await import('../src/damagefx.ts');
 const mat=new T.MeshPhysicalMaterial({clearcoat:1}),snow={value:.5},warm={value:.25},dam=damageState(),frame=new T.Matrix4();
 coat(mat,frame,snow,false,warm);installWear(mat,frame,dam,'paint');
 const shader={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
 mat.onBeforeCompile(shader,{});
 assert.equal(shader.uniforms.fxWarm,warm);assert.equal(shader.uniforms.fxSnow,snow);assert.equal(shader.uniforms.damageCount,dam.active);
 assert.match(shader.fragmentShader,/material\.clearcoat\*=1\.-snowMask/);assert.match(shader.fragmentShader,/float thaw/);
 assert.match(shader.fragmentShader,/clearcoatRoughness=mix/);
 const glass=new T.MeshPhongMaterial(),frag={uniforms:{},vertexShader:T.ShaderLib.phong.vertexShader,fragmentShader:T.ShaderLib.phong.fragmentShader};
 installWear(glass,frame,dam,'glass');glass.onBeforeCompile(frag,{});
 assert.match(frag.fragmentShader,/vec2 cp=uv-/);assert.match(frag.fragmentShader,/atan\(cp\.y,cp\.x\)/);
});

test('boot and bonnet caps close the former gap at road-car lamp height in both LODs',async()=>{
 const {roadVehicle}=await import('../src/roadcar.ts');
 for(const detailed of [false,true]){
   const {model}=roadVehicle('sedan',detailed);model.updateMatrixWorld(true);
   const paint=findM(model,'Paint');
   // Both heights lie above the former flat end cap but below the deck crown.
   for(const [z,y] of [[-2.27,.879],[2.27,.665]]){
     const dir=Math.sign(z);
     const ray=new T.Raycaster(new T.Vector3(.11,y,3*dir),new T.Vector3(0,0,-dir));
     const hit=ray.intersectObject(paint)[0];assert.ok(hit&&Math.abs(hit.point.z-z)<.013,'no daylight under deck');
   }
 }
});

test('authored mirror optics preserve native geometry and expose selective capture metadata',async()=>{
 const {mirrorOptics,nativeMirrorKind,MIRROR_BOUNDS}=await import('../src/vehiclefinish.ts');
 const frame=new T.Matrix4(),mat=new T.MeshPhongMaterial();
 mat.name='bmwcar_interior1';assert.equal(nativeMirrorKind(mat.name,true),'bmw-rear');
 mirrorOptics(mat,frame,'bmw-rear');
 assert.equal(mat.name,'bmwcar_interior1');
 assert.equal(mat.userData.opticalRear.kind,'bmw-rear');assert.ok(mat.userData.opticalRear.extent[0]<.26);
 assert.ok(MIRROR_BOUNDS['bmw-rear'][2]>1.19);
 const sh={uniforms:{},vertexShader:T.ShaderLib.phong.vertexShader,fragmentShader:T.ShaderLib.phong.fragmentShader};
 mat.onBeforeCompile(sh,{});
 assert.match(sh.fragmentShader,/float opticRearMask=opticMirrorMask/);
 assert.match(sh.fragmentShader,/smoothstep\(\.60,\.82,-normalize\(opticsN\)\.z\)/);
 assert.match(sh.fragmentShader,/specularStrength\*=opticMirrorMask/);
});
test('BMW native lamp guide separates braking and headlights by surface position',async()=>{
 const {bmwLuminaire}=await import('../src/vehiclelamps.ts'),mat=new T.MeshStandardMaterial(),channels={value:new T.Vector3(0,1,0)};
 mat.name='bmwcar_emissive1';bmwLuminaire(mat,new T.Matrix4(),channels);
 const sh={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
 mat.onBeforeCompile(sh,{});assert.equal(sh.uniforms.lampChannels,channels);
 assert.match(sh.fragmentShader,/float isNose=step\(0\.,lampP\.z\)/);
 assert.match(sh.fragmentShader,/float braking=lampChannels.y/);
 assert.match(sh.fragmentShader,/mix\(rearLight\*braking,warmLight\*running,isNose\)/);
});

test('road-car side windows expose real aperture and seat parallax without extra traffic batches',async()=>{
 const {roadVehicle}=await import('../src/roadcar.ts');
 for(const id of ['sedan','wagon','van']){
   const {model}=roadVehicle(id,false);model.updateMatrixWorld(true);
   const paint=findM(model,'Paint'),window=findM(model,'Window'),trim=findM(model,'Ink');
   assert.ok(window.material.transparent&&!window.material.depthWrite);
   assert.ok(window.material.opacity<.55&&trim.material.vertexColors);
   assert.ok(trim.geometry.attributes.color.normalized);
   const y=id==='van'?1.42:1.16,z=id==='van'?.20:.09;
   const ray=new T.Raycaster(new T.Vector3(2,y,z),new T.Vector3(-1,0,0));
   assert.ok(ray.intersectObject(window).length,'sightline crosses side glass');
   assert.equal(ray.intersectObject(paint).length,0,'no painted door wall behind side glass');
   assert.ok(ray.intersectObject(trim).some(h=>Math.abs(h.point.x)<.61),'seat or driver in actual cabin');
 }
});

test('actual lamp colors feed the clear finish; no added lights, thermal wetness composes in both paths',async()=>{
 const {coat}=await import('../src/snowfx.ts'),{enamelOptics}=await import('../src/vehiclefinish.ts');
 for(const [mat,shader] of [[new T.MeshPhongMaterial(),T.ShaderLib.phong],[new T.MeshPhysicalMaterial(),T.ShaderLib.physical]]){
   for(const pane of [false,true]){
     mat.name=pane?'bmwcar_glass1':'Paint';
     coat(mat,new T.Matrix4(),{value:.42},pane,{value:.34});enamelOptics(mat,pane);
     const sh={uniforms:{},vertexShader:shader.vertexShader,fragmentShader:shader.fragmentShader};mat.onBeforeCompile(sh,{});
     assert.match(sh.fragmentShader,/pointLights\[k\]\.color/);
     assert.match(sh.fragmentShader,/weight\*lobe\*\(1\.-snowMask\)\/dist2/);
     assert.match(sh.fragmentShader,pane?/diffuseColor\.a\*=mix\(mix\(\.43/:/float channel=/);
     assert.equal(sh.fragmentShader.split('#include <opaque_fragment>').length,2);
   }
 }
});

test('headlamp contact pool is NPC-only, suppresses indoors, and reuses the contact batch',async()=>{
 const {contactShadows,footprint}=await import('../src/contact-shadows.ts');
 const scene=new T.Scene(),road=new T.Group(),hero=new T.Group(),npc=new T.Group(),cam=new T.PerspectiveCamera();
 scene.add(road,hero,npc);npc.position.z=5;
 const decals=contactShadows(scene,2),actors=[{root:hero,spec:footprint('bmw'),rear:0},{root:npc,spec:footprint('sedan'),head:.82,rear:.22}];
 decals.update(actors,road,cam,false);
 const brightness=decals.mesh.geometry.getAttribute('headspill');
 assert.equal(decals.mesh.count,2);assert.equal(brightness.getX(0),0);assert.ok(brightness.getX(1)>.8);
 decals.update(actors,road,cam,true);assert.equal(brightness.getX(1),0);
 assert.equal(footprint('sedan').axle,1.45);
});

test('NPC lamps use only the fitted existing light guide geometry, with running and brake levels distinct',async()=>{
 const {TRAFFIC_LAMPS}=await import('../src/vehiclelamps.ts'),{roadVehicle}=await import('../src/roadcar.ts');
 for(const id of ['sedan','wagon','van']){
   const {model}=roadVehicle(id,false);model.updateMatrixWorld(true);
   const head=findM(model,'Head'),tail=findM(model,'Tail'),paint=findM(model,'Paint');
   assert.equal(head.material.emissiveIntensity,TRAFFIC_LAMPS.head);
   assert.equal(tail.material.emissiveIntensity,TRAFFIC_LAMPS.tail);
   assert.ok(TRAFFIC_LAMPS.stop/TRAFFIC_LAMPS.tail>3);
   const g=head.geometry,b=new T.Box3().setFromBufferAttribute(g.attributes.position),pb=new T.Box3().setFromBufferAttribute(paint.geometry.attributes.position);
   assert.ok(b.max.z-pb.max.z<=.013,'guide is still attached to the front fascia');
   const tb=new T.Box3().setFromBufferAttribute(tail.geometry.attributes.position);
   assert.ok(pb.min.z-tb.min.z<=.013,'stop/tail guide is attached to rear fascia');
 }
});

test('powder rejects smoothed vertical bumpers and keeps patchy low-opacity road film separate',async()=>{
 const {coat}=await import('../src/snowfx.ts');
 for(const [mat,shader] of [[new T.MeshPhongMaterial(),T.ShaderLib.phong],[new T.MeshPhysicalMaterial(),T.ShaderLib.physical]]){
   coat(mat,new T.Matrix4(),{value:.42},false);
   const sh={uniforms:{},vertexShader:shader.vertexShader,fragmentShader:shader.fragmentShader};mat.onBeforeCompile(sh,{});
   assert.match(sh.fragmentShader,/cross\(dFdx\(fxObjectP\),dFdy\(fxObjectP\)\)/);
   assert.match(sh.fragmentShader,/surfaceUp=min\(surfaceUp/);
   assert.match(sh.fragmentShader,/float up=smoothstep\(\.42,\.86,surfaceUp\)/);
   assert.match(sh.fragmentShader,/rear\*specks\*\.18/);
   assert.match(sh.fragmentShader,/roadFilm\*=1\.-snowMask/);
   assert.doesNotMatch(sh.fragmentShader,/\.44,\.47,\.51/);
 }
});

test('cheap 330i rear plate recess and painted fascia calibrate only local direct specular',async()=>{
 const {coat}=await import('../src/snowfx.ts'),{enamelOptics}=await import('../src/vehiclefinish.ts');
 const frame=new T.Matrix4(),snow={value:0};
 for(const [name,cheap] of [['bmwcar_body1',true],['bmwcar_bodykit1',true],['bmwcar_hood1',true],['Paint',true],['bmwcar_body1',false]]){
   const mat=cheap?new T.MeshPhongMaterial():new T.MeshPhysicalMaterial();mat.name=name;
   coat(mat,frame,snow,false);enamelOptics(mat,false);
   const p=cheap?T.ShaderLib.phong:T.ShaderLib.physical;
   const sh={uniforms:{},vertexShader:p.vertexShader,fragmentShader:p.fragmentShader};mat.onBeforeCompile(sh,{});
   const scoped=cheap&&(name==='bmwcar_body1'||name==='bmwcar_bodykit1');
   assert.equal(sh.fragmentShader.includes('reflectedLight.directSpecular*=1.-rearRecess'),scoped);
   if(scoped){
     assert.match(sh.fragmentShader,/smoothstep\(2\.07,2\.155,-fxObjectP\.z\)/);
     assert.match(sh.fragmentShader,/1\.-smoothstep\(\.875,\.945,fxObjectP\.y\)/);
     assert.match(sh.fragmentShader,/rearRecess\*\(1\.-grazing\)\*\.72/);
     assert.doesNotMatch(sh.fragmentShader,/reflectedLight\.directDiffuse\*=/);
     assert.ok(sh.fragmentShader.includes('#include <envmap_fragment>'));
   }
 }
});
