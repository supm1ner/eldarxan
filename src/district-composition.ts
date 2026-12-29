// Neighbourhood-scale rhythm instead of a different random height at each
// plot. The original ground plan and four authored accent locations are
// immutable; this module chooses storeys and roofline, not route geometry.
import type {CityBuilding} from "./citygeometry.ts";
import type {CityRoad} from "./citymap.ts";
const preserved=new Set([24519,49291,63480,20778,42268]);
const mix=(s:number)=>((Math.imul(s+91,1597334677)^Math.imul(s+7,374761393))>>>0)/4294967295;
export function districtMassing(p:CityBuilding,road:CityRoad,offset:number,side:number):CityBuilding{
 if(preserved.has(p.variant))return p;
 const radial=Math.hypot(p.x,p.z),angle=Math.atan2(p.z,p.x);
 const inner=radial<1450,outer=road.kind==="mkad";
 const roadWard=Math.round((angle+Math.PI)*6/Math.PI)%12;
 const index=Math.round((offset-33)/(outer?67:53));
 const lanePhase=side>0?2:0,run=index+lanePhase+roadWard*2;
 // Groups of 3-4 adjacent buildings make an actual street wall with a
 // mostly continuous eave. One taller corner marks the end of the run;
 // a single lower retail court creates breathing room before the next.
 const phase=((run%9)+9)%9,block=Math.floor(run/9);
 const age=(roadWard+Math.floor(block/2))%4;
 let style=p.style,levels=1,roof=p.roof;
 if(outer){
   const bands=[5,5,6,8,7,5,3,4,5];
   if(phase===6)style=2;
   else if(phase===3&&age!==0)style=1;
   else if(style===2&&phase!==7&&phase!==0&&phase!==6)style=0;
   levels=style===2?3+(phase===5?1:0):bands[phase]+(age===2?1:0);
 }else if(inner){
   const bands=[5,5,5,6,8,7,4,4,5];
   if(phase===6&&age!==2)style=2;
   else if(phase===4&&p.variant%3!==0)style=1;
   else if(style===2&&phase!==6&&phase!==7&&phase!==0)style=0;
   levels=style===2?3+(phase===7?1:0):bands[phase]+(style===1?1:0)+(age===2?1:0);
 }else{
   const bands=[5,5,6,7,6,4,3,4,5];
   if(phase===6||phase===7&&age===0)style=2;
   else if(style===2&&phase!==0&&phase!==5&&phase!==6)style=0;
   levels=style===2?3:bands[phase]+(style===1?1:0);
 }
 // Very small local variations keep the skyline organic, without
 // floor heights / cornices bouncing arbitrarily between neighbours.
 const pitch=style===1?3.72:style===2?3.08:inner?3.65:3.27;
 const podium=style===1?4.7:style===0?4.45:3.8;
 const place=.30*(mix(p.variant*11)-.5),height=podium+pitch*(levels-1)+place;
 roof=style===1?1.05+mix(p.variant)*.60:style===2?2.45+mix(p.variant)*1.25:1.55+mix(p.variant)*1.40;
 return {...p,h:Math.max(8.7,height),style,roof};
}
