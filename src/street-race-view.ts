import * as T from "three";
import {cityRoad} from "./citymap.ts";
import {roadVehicle} from "./roadcar.ts";
import {sample,local,nearestStart,canStage,StreetRace,type Pose,type Course} from "./street-races.ts";
import "./street-races.css";

const meter=(m:number)=>m>=1000?(m/1000).toFixed(1)+" км":Math.max(0,Math.round(m))+" м";
const clock=(t:number)=>Math.floor(t/60)+":"+Math.floor(t%60).toString().padStart(2,"0")+"."+Math.floor(t*10%10);
function gate(label:string,accent:string){
 const group=new T.Group(),tube=new T.BoxGeometry(1,1,1),ink=new T.MeshBasicMaterial({color:0x242a32}),color=new T.MeshBasicMaterial({color:accent});
 const part=(mat:T.Material,x:number,y:number,w:number,h:number,d:number,z=0)=>{const a=new T.Mesh(tube,mat);a.position.set(x,y,z);a.scale.set(w,h,d);group.add(a);return a};
 const stands=[-1,1].map(side=>[part(ink,side,2.65,.24,5.3,.28),part(color,side,3.65,.29,1.45,.32)]);
 const bar=part(ink,0,5.35,1,.23,.23),line=part(color,0,.042,1,.02,.22);
 const c=document.createElement("canvas");c.width=512;c.height=96;const g=c.getContext("2d")!;
 const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
 const banner=new T.Mesh(new T.PlaneGeometry(7.4,1.39),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
 banner.position.set(0,5.46,.2);group.add(banner);
 let old="";function write(s:string){
  if(s===old)return;old=s;g.fillStyle="#141c26";g.fillRect(0,0,512,96);g.fillStyle=accent;g.fillRect(0,90,512,6);
  for(let x=0;x<4;x++)for(let y=0;y<4;y++)if((x+y)%2===0)g.fillRect(14+x*9,29+y*9,9,9);
  g.font="bold 36px sans-serif";g.fillStyle="#f8fcff";g.textBaseline="middle";g.fillText(s,64,46,431);texture.needsUpdate=true;
 }
 write(label);return {group,update(c:Course,dist:number,zOrigin:number,name:string){
  const o=sample(c,dist,c.road?c.width/4:0);group.position.set(o.x,0,o.z+zOrigin);group.rotation.y=-o.yaw;
  const w=c.road?c.width/2:Math.min(c.width,15);for(let i=0;i<2;i++)for(const p of stands[i])p.position.x=(i?1:-1)*(w/2+.25);
  bar.scale.x=w+1;line.scale.x=w;write(name);
 }};
}
export function mountRoadEvents(scene:T.Scene,logic:StreetRace,action:()=>void,end:()=>void){
 const root=new T.Group();root.name="Roadside race equipment";root.visible=false;scene.add(root);
 const a=gate("СТАРТ","#c8ff68"),b=gate("РУБЕЖ","#69e9e4");root.add(a.group,b.group);
 const rivals=[0x2495aa,0xc65a25].map((colour,i)=>{
   const v=roadVehicle(i?"wagon":"sedan",false).model;
   v.traverse((m)=>{if(m instanceof T.Mesh&&m.material instanceof T.MeshStandardMaterial&&m.material.name==="Paint"){
    const mat=m.material.clone();mat.color.setHex(colour);v.userData.paint=mat;m.material=mat;
   }});root.add(v);return v;
 });
 const el=document.createElement("aside");el.id="street-event";el.hidden=true;el.setAttribute("aria-label","Гонки на трассе");
 el.innerHTML='<div class="sr-strap"><i aria-hidden="true"></i><span class="sr-kind"></span></div><b class="sr-name"></b><div class="sr-info"></div><div class="sr-pips" aria-hidden="true"><i></i><i></i><i></i><i></i></div><button type="button" id="sr-start">Старт <kbd>T</kbd></button><button type="button" id="sr-end" aria-label="Выйти из заезда">Отмена</button>';
 document.body.append(el);
 const kind=el.querySelector<HTMLElement>(".sr-kind")!,title=el.querySelector<HTMLElement>(".sr-name")!,info=el.querySelector<HTMLElement>(".sr-info")!;
 const key=el.querySelector<HTMLButtonElement>("#sr-start")!,exit=el.querySelector<HTMLButtonElement>("#sr-end")!,pips=Array.from(el.querySelectorAll<HTMLElement>(".sr-pips i"));
 key.onclick=()=>{action();key.blur()};exit.onclick=()=>{end();exit.blur()};
 const readout=document.createElement("div");readout.className="sr-count";readout.hidden=true;document.body.append(readout);
 const put=(e:HTMLElement,s:string)=>{if(e.textContent!==s)e.textContent=s};
 let nextDraw=0,lastPhase="";
 return {sync(p:Pose,city:boolean,sceneOffset:number,visible:boolean,drive:boolean){
   root.visible=visible;
   if(!visible){el.hidden=readout.hidden=true;return;}
   const phase=logic.phase,c=logic.course??nearestStart(p,city),o=sample(c,0),v=local(p,o),d=Math.hypot(o.x-p.x,o.z-p.z),raceOn=phase!=="idle";
   a.group.visible=d<265;if(a.group.visible)a.update(c,0,sceneOffset,"СТАРТ  /  "+c.name.toUpperCase());
   b.group.visible=phase==="racing"&&Math.abs(c.marks[logic.next]-logic.progress)<295;
   if(b.group.visible)b.update(c,c.marks[logic.next],sceneOffset,logic.next===3?"ФИНИШ":"РУБЕЖ   0"+(logic.next+1)+" / 04");
   for(let i=0;i<rivals.length;i++){const r=logic.rivals[i],m=rivals[i];m.visible=!!r&&(phase==="countdown"||phase==="racing");
    if(m.visible){const runout=Number.isFinite(r.finish)?Math.max(0,logic.time-r.finish)*r.speed:0;
     const room=c.road?Math.min(55,cityRoad(c.road)!.length-c.at-c.length-3):55;
     if(runout>room){m.visible=false;continue;}
     const q=sample(c,r.distance+runout,r.lane);m.visible=Math.hypot(p.x-q.x,p.z-q.z)<250;
     m.position.set(q.x,.012,q.z+sceneOffset);m.rotation.y=Math.PI-q.yaw;}}
   el.hidden=!drive||(!raceOn&&(v.s>12||d>150));
   readout.hidden=!drive||!(phase==="countdown"||phase==="racing"&&logic.time<.8);
   if(!readout.hidden)put(readout,phase==="countdown"?String(Math.max(1,Math.ceil(logic.count))):"ПОЕХАЛИ");
   if(el.hidden)return;
   // HUD is deliberately low-frequency; position, timing and gate tests remain simulation-rate.
   const t=performance.now();if(t<nextDraw&&phase===lastPhase)return;nextDraw=t+80;lastPhase=phase;
   el.dataset.phase=phase;el.dataset.course=c.id;el.dataset.gate=String(logic.next);el.dataset.rank=String(logic.rank);
   put(title,c.name);key.hidden=phase!=="idle"||!canStage(p,c);exit.hidden=phase==="idle";put(exit,phase==="result"?"Закрыть":"Отмена");pips.forEach((e,i)=>e.classList.toggle("done",i<logic.next));
   if(phase==="idle"){put(kind,"ЗАЕЗД НА ТРАССЕ");put(info,key.hidden?(d<42&&Math.abs(p.speed)>10?"Снизь скорость до 36 км/ч":d<37&&Math.cos(p.yaw-o.yaw)<.48?"Развернись к створу":"До старта "+meter(d)):c.sector+" · "+meter(c.length)+" · 2 соперника");}
   if(phase==="countdown"){put(kind,"СТАРТОВАЯ РЕШЁТКА");put(info,"Держи газ к старту");}
   if(phase==="racing"){put(kind,logic.rank+" / 3  ·  "+clock(logic.time));put(info,(logic.next===3?"До финиша":"Рубеж "+(logic.next+1)+"/4")+" · "+meter(c.marks[logic.next]-logic.progress));}
   if(phase==="result"){put(kind,logic.timeout?"ВРЕМЯ ВЫШЛО":"ФИНИШ  ·  "+logic.rank+" / 3");put(info,logic.timeout?"Попробуй снова у стартовых ворот":clock(logic.time)+" · +"+logic.reward+" очков");}
 }};
}
