import type {CityBuilding} from "./citygeometry.ts";

// Deliberate architectural punctuation in the *existing* plan. These are
// fictional district buildings, not new POIs, drivable geometry or replicas.
// Coordinate guard prevents a random reused variant elsewhere from silently
// receiving a landmark facade. Metres, on the immutable parcel centre.
const authored=[
 {variant:24519,x:290,z:-2822,kind:"clock-tower"},
 {variant:49291,x:155,z:-2830,kind:"rounded-corner"},
 {variant:63480,x:219,z:-2750,kind:"gallery"},
 {variant:20778,x:-1149,z:123,kind:"rounded-corner"},
] as const;
export type Accent=typeof authored[number]["kind"];
export function cityAccent(p:CityBuilding):Accent|undefined{
 return authored.find(q=>q.variant===p.variant&&Math.hypot(q.x-p.x,q.z-p.z)<2)?.kind;
}
type Stage={w:number;d:number;height:number};
export function accentStages(p:CityBuilding):Stage[]|undefined{
 switch(cityAccent(p)){
  case "clock-tower":return [
   {w:p.w,d:p.d,height:10.4},
   {w:p.w*.80,d:p.d*.88,height:14.5},
   {w:p.w*.54,d:p.d*.82,height:30.3},
   {w:p.w*.40,d:p.d*.65,height:44.2},
   {w:p.w*.34,d:p.d*.65,height:50.1},
   {w:p.w*.20,d:p.d*.38,height:54.8},
   {w:.42,d:.42,height:57.5}
  ];
  case "rounded-corner":return [
   {w:p.w,d:p.d,height:5.25},
   {w:p.w*.94,d:p.d*.92,height:p.h-3.1},
   {w:p.w*.74,d:p.d*.74,height:p.h+.15}
  ];
  case "gallery":return [
   {w:p.w,d:p.d,height:4.7},
   {w:p.w*.92,d:p.d*.84,height:9.9},
   {w:p.w*.82,d:p.d*.71,height:13.6}
  ];
 }
}
