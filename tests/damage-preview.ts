// Repeatable render of original BMW and generated vehicle with the actual game
// carFX, including real materials, collision warping and surface lamp shaders.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCarFX } from '../src/carfx.ts';
import { showroom } from '../src/showroom.ts';
import { paintProbes, setupDisplay } from '../src/rendering.ts';
import { roadVehicle, type RoadCarId } from '../src/roadcar.ts';
import { trafficFinish } from '../src/carfx.ts';

const q=new URLSearchParams(location.search),id=q.get('car')??'bmw',view=q.get('view')??'front';
const wet=q.get('winter')==='1',v=Number(q.get('kmh')??0)/3.6,cockpit=view==='cockpit';
const after=q.get('damage')==='1',on=q.get('lights')!=='0',software=q.get('software')==='1';
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(1);
setupDisplay(renderer);
document.body.append(renderer.domElement);
const scene=new T.Scene(),studio=new T.Group();scene.add(studio);showroom(studio);
const probes=paintProbes(scene,software);
const car=new T.Group();scene.add(car);
const load=async(name:string)=>(await new GLTFLoader().loadAsync('/models/'+name+'.glb')).scene;
const [bmw,plates,sedan,wagon,van,civic]=await Promise.all(['2025_bmw_330i_xdrive','plates','traffic','wagon','van','honda-civic-eg'].map(load));
bmw.scale.setScalar(100);car.add(bmw,plates);
bmw.traverse(m=>{
 if(!(m instanceof T.Mesh))return;
 const mat=m.material as T.MeshStandardMaterial;
 if(mat.name==='bmwcar_glass1'){mat.opacity=.85;mat.color.set(0x161b2c);}
});
const fx=createCarFX({car,bmw,plates,sedan,wagon,van,civic,wheels:[],software});
fx.select(id);fx.paint(id==='civic'?'#415864':'#a93447');
if(q.get('traffic')==='1'&&['sedan','wagon','van'].includes(id)){
  car.visible=false;
  const npc=roadVehicle(id as RoadCarId,false).model;scene.add(npc);
  trafficFinish(npc,7,software);probes.collect(npc);
  npc.traverse(m=>{if(m instanceof T.Mesh&&m.material.name==='Paint')m.material.color.set('#596b82');});
}else probes.collect(car);
if(after){
 if(view==='rear'||view==='chase')fx.impact(1,.87,'rear');
 else fx.impact(-1,.88,'front');
 fx.impact(view==='rear'||view==='chase'?1:-1,.63,'side');
}
fx.update(wet?38:.016,{speed:v,steer:0,winter:wet,headlights:on,indicator:q.get('indicator')==='1'?'hazard':'off',cockpit,braking:on&&q.get('brake')!=='0'});
const camera=new T.PerspectiveCamera(q.get('close')==='1'?32:42,innerWidth/innerHeight,.04,100);
camera.position.set(...(view==='chase'?[0,1.93,-7.1]:view==='rear'?[-4.65,2.12,-5.6]:[4.65,2.18,5.6]) as [number,number,number]);camera.lookAt(0,.72,0);
if(cockpit){camera.fov=72;camera.updateProjectionMatrix();fx.placeDriverCamera(camera);}
(document.getElementById('label')!).textContent=id.toUpperCase()+' · '+(after?'COLLISION':'UNDAMAGED')+' · '+(on?'LAMPS ON':'LAMPS OFF')+' · '+view;
await renderer.compileAsync(scene,camera);
renderer.render(scene,camera);
(document.body.dataset as Record<string,string>).ready='true';
