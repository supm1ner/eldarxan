// Night displays in the door-free front bays, in the original GLB's local
// metre axes. Leave the eight original shop names, signs and entries visible.
import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
export function dressStoreWindows(parent:T.Object3D){
 parent.traverse(o=>{if(!(o instanceof T.Mesh)||Array.isArray(o.material))return;
  const m=o.material;if(!(m instanceof T.MeshStandardMaterial)||!m.map||m.emissiveMap)return;
  const clone=m.clone();clone.emissiveMap=m.map;clone.emissive.setHex(0xffdbc1);clone.emissiveIntensity=.47;o.material=clone;
 });
 const g=new T.Group();g.name="Вечерние витрины";
 const art=document.createElement("canvas");art.width=1536;art.height=256;const q=art.getContext("2d")!,W=384,H=256;
 const palettes=[["#74765b","#b7976a"],["#8b745f","#cfa785"],["#706962","#c79873"],["#696c66","#d5a77c"]];
 function rect(x:number,y:number,w:number,h:number,c:string){q.fillStyle=c;q.fillRect(x,y,w,h);}
 function poly(c:string,vs:number[][]){q.beginPath();vs.forEach(([x,y],i)=>i?q.lineTo(x,y):q.moveTo(x,y));q.closePath();q.fillStyle=c;q.fill();}
 function ellipse(x:number,y:number,rx:number,ry:number,c:string){q.fillStyle=c;q.beginPath();q.ellipse(x,y,rx,ry,0,0,Math.PI*2);q.fill();}
 let seed=90215;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<4;i++){q.save();q.translate(i*W,0);q.beginPath();q.rect(0,0,W,H);q.clip();
  const [wall,wood]=palettes[i],light=q.createLinearGradient(0,14,0,250);light.addColorStop(0,"#655c53");light.addColorStop(.21,wall);light.addColorStop(.65,wood);light.addColorStop(1,"#685344");q.fillStyle=light;q.fillRect(0,0,W,H);
  poly("#675c4f",[[0,0],[W,0],[328,48],[58,48]]);poly("#867563",[[0,0],[58,48],[58,190],[0,H]]);poly("#655b51",[[W,0],[328,48],[328,190],[W,H]]);poly("#514c44",[[0,H],[58,190],[328,190],[W,H]]);
  for(let j=0;j<4;j++)rect(74+j*71,47,1.2,145,"#60564b");
  for(const x of [65,175,280]){rect(x,16,44,2.4,"#fff1c8");const glow=q.createRadialGradient(x+22,48,1,x+22,90,90);glow.addColorStop(0,"#ffdf9e7a");glow.addColorStop(1,"#ffecbd00");q.fillStyle=glow;q.fillRect(x-70,16,180,167);}
  if(i===0||i===3){
   for(const sy of [103,145,185]){rect(58,sy,267,3.8,"#544333");rect(61,sy+4,262,1.8,"#f7d8a0");
    for(let j=0;j<18;j++){if(rnd()<.18)continue;const x=61+j*14.15+rnd()*4,w=5+rnd()*5,h=9+rnd()*16,c=["#785747","#b9aa89","#566b5c","#d3bf99","#896961","#cfaf83"][Math.floor(rnd()*6)];
     rect(x,sy-h,w,h,c);rect(x+1.5,sy-h-2,w-3,3,"#806f57");if(i===0)rect(x+1,sy-h*.6,w-2,2.8,"#ded2b7");else rect(x+1.3,sy-h+2,1.2,h-4,"#ceb88c");}}
   poly("#ac8e68",[[48,215],[162,207],[223,223],[65,232]]);poly("#816047",[[65,232],[223,223],[223,256],[65,256]]);ellipse(95,208,14,9,"#496253");
  }else{
   rect(53,76,274,3,"#595b55");rect(59,77,2,106,"#534e46");rect(312,78,2,105,"#534e46");
   const sw=["#716d61","#b39876","#81685f","#64736f","#b09782","#655d59"];
   for(let j=0;j<11;j++){const x=(i===1?150:60)+j*10;rect(x,80,1,7,"#514b43");
    poly(sw[j%6],[[x,87],[x+5,91],[x+9,105],[x+5,109],[x+3,103],[x+5,137+j%5],[x-3,139+j%5],[x-2,103],[x-6,109],[x-9,105],[x-5,91]]);}
   for(const [x,s,c] of [[i===1?95:247,1.02,"#795348"],[i===1?131:286,.88,"#9f927c"]] as const){
    q.save();q.translate(x,201);q.scale(s,s);ellipse(0,2,15,3,"#4b453f");rect(-1.3,-37,2.6,39,"#938776");ellipse(0,-95,6.6,8.5,"#c0ab8a");rect(-2,-88,4,7,"#ad997c");
    poly(c,[[0,-83],[11,-79],[19,-59],[13,-56],[8,-67],[7,-52],[12,-32],[-12,-32],[-7,-52],[-8,-67],[-13,-56],[-18,-59],[-10,-79]]);q.restore();}
  }
  const glass=q.createLinearGradient(0,0,0,H);glass.addColorStop(0,"#a7c3d036");glass.addColorStop(.5,"#5977890d");glass.addColorStop(1,"#24374748");q.fillStyle=glass;q.fillRect(0,0,W,H);
  for(const x of [95.5,195.5,285]){rect(x,0,1.2,H,"#494641");rect(x+1.2,0,.8,H,"#c8af90");}
  for(let j=0;j<1700;j++){q.fillStyle=j%2?"#fff0ce0e":"#2d323010";q.fillRect(rnd()*W,rnd()*H,.8,.9);}q.restore();
 }
 const atlas=new T.CanvasTexture(art);atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4;const parts:T.BufferGeometry[]=[];
 for(const [x,ix,ww] of [[-19.32,3,4.99],[-8.28,0,5.04],[2.76,1,4.98],[8.28,2,4.98],[19.32,3,5.02]]){
  const geom=new T.PlaneGeometry(ww,2.66);geom.translate(x,1.81,1.969);const uv=geom.attributes.uv;for(let n=0;n<uv.count;n++)uv.setX(n,(ix+.004+.992*uv.getX(n))/4);parts.push(geom);
 }
 const panes=new T.Mesh(mergeGeometries(parts),new T.MeshBasicMaterial({map:atlas,color:0xdfd5c1}));parts.forEach(b=>b.dispose());g.add(panes);
 const c=document.createElement("canvas");c.width=128;c.height=192;const p=c.getContext("2d")!,im=p.createImageData(128,192);
 for(let z=0;z<192;z++)for(let x=0;x<128;x++){const u=(x-63.5)/64,v=z/192,fall=Math.exp(-u*u*(7-4*v)-v*3.1)*(1-v*v)*Math.min(1,(1-Math.abs(u))*5)*Math.min(1,(v+.01)*12);
 const a=(z*128+x)*4;im.data[a]=255;im.data[a+1]=209;im.data[a+2]=158;im.data[a+3]=255*fall*(.72+.28*rnd());}
 p.putImageData(im,0,0);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
 const pools=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2}),6);
 const bulbs=new T.InstancedMesh(new T.BoxGeometry(.78,.045,.21),new T.MeshBasicMaterial({color:0xffe6bd}),6);
 const d=new T.Object3D();[-19.32,-13.80,-6.12,2.76,13.8,19.32].forEach((x,i)=>{d.position.set(x,.072,6.8);d.scale.set(8.7,1,8.1);d.updateMatrix();pools.setMatrixAt(i,d.matrix);d.position.set(x,3.51,2.19);d.scale.setScalar(1);d.updateMatrix();bulbs.setMatrixAt(i,d.matrix);});g.add(pools,bulbs);parent.add(g);
}
