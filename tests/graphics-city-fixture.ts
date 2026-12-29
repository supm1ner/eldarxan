// A deliberately labelled renderer fixture. Uses the real graph, source,
// material library and landmark; only camera placement is a chosen QA position.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CITY_MAP,sampleRoad} from '../src/citymap.ts';
import {prepareCityWorld} from '../src/cityworld.ts';
import {setupDisplay,cameraResponse} from '../src/rendering.ts';
const out=document.querySelector<HTMLCanvasElement>('canvas')!;
const renderer=new T.WebGLRenderer({canvas:out,antialias:true});setupDisplay(renderer);renderer.setSize(1000,620,false);renderer.setPixelRatio(1);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1000/620,.06,380);
const source=(window as unknown as {fixtureStore:string}).fixtureStore;
const bytes=Uint8Array.from(atob(source),c=>c.charCodeAt(0));const store=(await new GLTFLoader().parseAsync(bytes.buffer,'')).scene;
const world=await prepareCityWorld(scene,new T.Group(),store,true);cameraResponse(scene);
const fixture=(window as unknown as {fixtureKind?:string}).fixtureKind||"business";
if(fixture==="univermag"||fixture==="univermag-angle"){
 const poi=CITY_MAP.landmarks.find(x=>x.id==='univermag')!;
 const dir=poi.parking.direction,park=poi.parking.center,door=poi.building.door;
 const dx=fixture==="univermag-angle"?26:6,dz=fixture==="univermag-angle"?9:14;
 const p={x:park.x-dir.x*dz-dir.z*dx,z:park.z-dir.z*dz+dir.x*dx};
 const target={x:door.x,z:door.z},distance=-p.z,yaw=Math.atan2(target.x-p.x,p.z-target.z);
 for(let f=0;f<3;f++)world.update(true,distance,0,0,p.x,yaw,true);
 camera.position.set(p.x,3.8,0);camera.lookAt(target.x,10.3,target.z+distance);
}else{
 const at=sampleRoad('garden:11',155)!,q=sampleRoad('garden:11',290)!;
 const p=at.point,target=q.point,distance=-p.z,yaw=Math.atan2(target.x-p.x,p.z-target.z);
 for(let f=0;f<3;f++)world.update(true,distance,0,0,p.x,yaw,true);
 camera.position.set(p.x,5.8,0);camera.lookAt(target.x,24,target.z+distance);
}
renderer.render(scene,camera);renderer.render(scene,camera);
document.body.dataset.ready='true';document.body.dataset.draws=String(renderer.info.render.calls);document.body.dataset.triangles=String(renderer.info.render.triangles);
