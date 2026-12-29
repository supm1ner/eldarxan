// Deterministic, metre-scale, purely visual flush surfaces. No colliders.
import type { RoadSlice } from "./citygeometry.ts";
export type RoadDetail={kind:8|9|10;station:number;offset:number;width:number;length:number};
function hash(a:number){a=Math.imul(a^(a>>>16),0x7feb352d);a=Math.imul(a^(a>>>15),0x846ca68b);return ((a^(a>>>16))>>>0)/4294967296;}
function idHash(id:string){let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return h;}
export function roadFixings(s:RoadSlice):RoadDetail[]{
 const {road:r}=s,items:RoadDetail[]=[];
 if(r.kind==="access")return items;
 const h=r.width/2,lane=r.width/r.lanes,seed=idHash(r.id);
 const end=Math.min(r.length*.28,Math.max(8,h+5));
 function iterate(step:number,salt:number,fn:(a:number,b:number)=>Omit<RoadDetail,"station">|undefined){
   const phase=step*(.05+.85*hash(seed+salt));
   for(let i=Math.ceil((s.s0-phase)/step);;i++){
     const station=phase+step*i;if(station>=s.s0+s.length-.000001)break;
     const q=fn(hash(seed+Math.imul(i,8011)+salt), hash(seed+Math.imul(i,17333)+salt+97));
     if(!q||station-q.length/2<end||station+q.length/2>r.length-end)continue;
     if(r.bridges.some(b=>Math.abs(b.offset-station)<(b.length+q.length)/2+1))continue;
     items.push({...q,station});
   }
 }
 iterate(33.7,17,a=>r.kind==="mkad"&&a<.45?undefined:{kind:9,offset:(h-.37)*(a<.5?-1:1),width:.39,length:.82});
 iterate(66.3,95,(a,b)=>r.kind==="mkad"?undefined:{kind:8,offset:(Math.floor(b*r.lanes)+.30+.25*a)*lane-h,width:.80,length:.80});
 iterate(77.9,103,(a,b)=>({kind:10,offset:(Math.floor(b*r.lanes)+.5)*lane-h,width:lane*(.52+.37*a),length:1.75+5.25*b}));
 return items;
}
