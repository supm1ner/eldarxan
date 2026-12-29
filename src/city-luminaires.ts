// Shortlist actual emitter positions, never the roadside pole feet. Everything
// here is in stable, absolute city coordinates until the GPU upload.
import type {Landmark} from "./citymap.ts";
import type {StreetLamp} from "./citygeometry.ts";
import {planStoreDistrict,storePoint} from "./citystore-layout.ts";

export type Luminaire=StreetLamp&{height?:number;family?:"lot"};
export function storeLuminaires(p:Landmark):Luminaire[]{
 return planStoreDistrict(p).lamps.map(a=>{
   const base=storePoint(p,a.u,a.v),tip=storePoint(p,a.u+a.toward*1.39,a.v);
   return {x:base.x,z:base.z,tipX:tip.x,tipZ:tip.z,heading:p.building.yaw,radius:a.h*2.35,height:a.h-.18,family:"lot"};
 });
}
export function rankLuminaires(fixtures:readonly Luminaire[],x:number,z:number){
 return fixtures.map(l=>{
   const dx=l.tipX-x,dz=l.tipZ-z,h=l.height??8.32;
   return {l,score:(dx*dx+dz*dz+h*h*.45)/(l.radius*l.radius)};
 }).sort((a,b)=>a.score-b.score).slice(0,12).map(e=>e.l);
}
// Reassignment goes through zero intensity, so scene lights don't visibly
// jump between two car panels; always keep the same compiled light count.
export function practicalSlots(){
 const slots=[0,1].map(()=>({at:null as Luminaire|null,power:0}));
 let first=true;
 return function follow(visible:readonly Luminaire[],dt:number){
   const wanted=visible.slice(0,2),step=Math.min(.09,Math.max(0,dt))*7.5;
   for(const s of slots)if(s.at&&!wanted.includes(s.at)){
     s.power=Math.max(0,s.power-step);
     if(!s.power)s.at=null;
   }
   for(const s of slots){
     if(!s.at)s.at=wanted.find(l=>!slots.some(q=>q.at===l))??null;
     if(s.at&&wanted.includes(s.at))s.power=Math.min(1,s.power+step);
   }
   if(first){for(const s of slots)s.power=s.at?1:0;first=false;}
   return slots;
 };
}
