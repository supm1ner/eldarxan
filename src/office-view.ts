import * as T from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {officeLocal,officeInside,type OfficeEntrance} from "./office-layout.ts";
import type {CityPoint,Landmark} from "./citymap.ts";

function wordmark() {
 const c=document.createElement("canvas");c.width=960;c.height=128;const g=c.getContext("2d")!;
 g.fillStyle="#171b2b";g.fillRect(0,0,960,128);
 const grad=g.createLinearGradient(0,0,0,128);grad.addColorStop(0,"#43d5f6");grad.addColorStop(1,"#8b56fc");g.fillStyle=grad;
 g.fillRect(12,13,7,102);g.font="600 58px sans-serif";g.fillStyle="#f1f4ff";g.fillText("рассвет.xyz",49,86);
 g.fillStyle="#aabbcf";g.font="500 28px sans-serif";g.fillText("ОФИС   /   ВХОД",662,78);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;return tex;
}
// One model, only for the office district; neither the garage nor the default highway reads it.
async function readOffice(){
 const url="./models/rassvet-office.glb.gz",pack=(window as Window&{models?:Record<string,string>}).models;
 let bytes:Uint8Array<ArrayBuffer>;
 if(pack?.[url]){const uri=pack[url];bytes=Uint8Array.from(atob(uri.slice(uri.indexOf(",")+1)),c=>c.charCodeAt(0));delete pack[url];}
 else{const r=await fetch(url);if(!r.ok)throw new Error("Office asset "+r.status);bytes=new Uint8Array(await r.arrayBuffer());}
 // A server or service worker may already have decoded transfer compression.
 const model=bytes[0]===0x1f&&bytes[1]===0x8b?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():bytes.buffer;
 return (await new GLTFLoader().parseAsync(model,"")).scene;
}
export function makeOfficeView(p:Landmark) {
 const loc:OfficeEntrance={door:p.building.door,axis:p.parking.direction},g=new T.Group();
 g.name="Офис Рассвета · архивная модель";g.position.set(loc.door.x,0,loc.door.z);g.rotation.y=p.building.yaw;
 const shell=new T.Group();g.add(shell);shell.position.z=-10;
 const box=new T.BoxGeometry(),mat=(color:number)=>new T.MeshBasicMaterial({color}),trim=mat(0x333849),panel=mat(0x737e92),accent=mat(0x67e5ee),warm=mat(0xffe8b8);
 function cube(w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material,par:T.Group=shell){
  const v=new T.Mesh(box,m);v.scale.set(w,h,d);v.position.set(x,y,z);par.add(v);return v;
 }
 // Join the three original slabs at their real five-metre storey pitch.
 for(const y of [4.65,9.65]){
  cube(24.18,.54,.16,0,y,10,trim);cube(24.18,.54,.16,0,y,-5,trim);
  for(const x of [-12,12])cube(.15,.54,15,x,y,2.5,trim);
 }
 const canopy=cube(6.2,.25,1.38,0,3.05,10.58,trim);
 cube(5.81,.035,.07,0,2.916,11.18,warm);g.name+=" · вход";
 const sign=new T.Mesh(new T.PlaneGeometry(5.65,.75),new T.MeshBasicMaterial({map:wordmark(),toneMapped:false}));sign.position.set(0,3.55,10.16);shell.add(sign);
 for(const s of [-1,1]){cube(.10,2.76,.13,s*1.19,1.38,10.01,trim);cube(.025,2.54,.1,s*1.21,1.4,10.10,accent);}
 canopy.name="Вход с парковки";
 const cabin=shell.clone(false);
 shell.add(cabin);cabin.position.set(0,0,0);
 const leaves=[-1,1].map(s=>{const d=new T.Group();cabin.add(d);cube(.887,2.86,.079,0,0,0,panel,d);cube(.018,2.8,.087,-s*.426,0,0,accent,d);return d;});
 let ready=false,loading:Promise<void>|undefined,near=0;
 const details:[T.Object3D,number][]=[];
 function load(){return loading??=(async()=>{
  const model=await readOffice();
  model.traverse(o=>{const m=/^Rassvet_([012])_rooms_/.exec(o.name);if(m)details.push([o,+m[1]]);
    if(o instanceof T.Mesh){o.castShadow=o.receiveShadow=false;if(o.material.transparent)o.material.depthWrite=false;}
  });shell.add(model);ready=true;
 })();}
 function frame(point:CityPoint,floor:number|null,closing:boolean,dt:number){
  const local=officeLocal(point,loc),d=Math.hypot(local.x,local.z-2.5);
  if(d<465&&!loading)load().catch(e=>console.error("Офис Рассвета",e));
  const f=floor??0,inside=floor!==null&&officeInside(local);
  for(const [o,level]of details)o.visible=d<64&&(inside?level===f:level===0);
  cabin.visible=ready&&d<36;cabin.position.y=f*5;
  const wants=inside&&!closing&&Math.abs(local.x-4.8)<1.65&&local.z<1.5;
  near=T.MathUtils.clamp(near+Math.max(0,dt)*(wants?3.3:-4.6),0,1);
  leaves.forEach((o,i)=>o.position.set(4.8+(i?1:-1)*(.44+.88*near*near*(3-2*near)),1.43,-2.012));
 }
 return {g,load,frame};
}
