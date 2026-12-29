// Pure shared render geometry and POI coordinates. No DOM or GPU required.
import { CITY_MAP, insideDrivable, sampleRoad, type CityPoint, type CityRoad, type Landmark } from "./citymap.ts";
import {districtMassing} from "./district-composition.ts";
export const CITY_CHUNK=208;
export type RoadSlice={road:CityRoad;a:CityPoint;b:CityPoint;s0:number;length:number;ux:number;uz:number;nx:number;nz:number};
/** Affine lane coordinates, with lane count constant on each road slice.
 * The shader derives the nonlinear distance to the edge after interpolation. */
export function surfaceLaneCoords(s:RoadSlice|undefined,p:CityPoint):[number,number,number,number]{
 if(!s)return [0,0,-1,-1];
 const dx=p.x-s.a.x,dz=p.z-s.a.z;
 const along=s.s0+dx*s.ux+dz*s.uz;
 return [((dx*s.nx+dz*s.nz)+s.road.width*.5)/(s.road.width/s.road.lanes),along,Math.min(along,s.road.length-along)-s.road.width*.5,s.road.lanes];
}
export type RiverSlice={a:CityPoint;b:CityPoint;nx:number;nz:number;length:number};
export type StreetLamp={x:number;z:number;tipX:number;tipZ:number;heading:number;radius:number};
export type CityBuilding={x:number;z:number;w:number;d:number;h:number;angle:number;style:number;roof:number;front:number;variant:number};
export type Crossing={point:CityPoint;axis:CityPoint;normal:CityPoint;half:number;sign:CityPoint;sidewalk?:CityPoint};
export type Chunk={key:string;cx:number;cz:number;roads:RoadSlice[];river:RiverSlice[];lamps:StreetLamp[];buildings:CityBuilding[];crossings:Crossing[]};
const key=(x:number,z:number)=>Math.floor(x/CITY_CHUNK)+":"+Math.floor(z/CITY_CHUNK);
const M=()=>new Map<string,Chunk>();
const dist=(a:CityPoint,b:CityPoint)=>Math.hypot(a.x-b.x,a.z-b.z);
const rnd=(seed:number)=>{let k=Math.imul(seed+97,1597334677);return((k^(k>>>16))>>>0)/4294967295;};
const projection=(a:CityPoint,b:CityPoint,p:CityPoint)=>{
 const dx=b.x-a.x,dz=b.z-a.z,t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
 return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
};
export function cityCafeAccess(poi:Landmark){
 const door=poi.building.door,axis=poi.parking.direction;
 const inward=(n:number):CityPoint=>({x:door.x+axis.x*n,z:door.z+axis.z*n});
 return {door,counter:inward(10.4),approach:inward(8.75),axis,halfWidth:12,depth:14,doorHalfWidth:1.45} as const;
}
let cityIndex:Map<string,Chunk>|undefined;
export function cityChunks(){
 if(cityIndex)return cityIndex;
 const groups=M();
 const at=(x:number,z:number)=>{
  const k=key(x,z);
  let c=groups.get(k);
  if(!c){c={key:k,cx:Math.floor(x/CITY_CHUNK),cz:Math.floor(z/CITY_CHUNK),roads:[],river:[],lamps:[],buildings:[],crossings:[]};groups.set(k,c);}
  return c;
 };
 // Every sampled edge is stored exactly once (the midpoint bucket).
 for(const road of CITY_MAP.roads){
  for(let i=1;i<road.points.length;i++){
   const a=road.points[i-1],b=road.points[i],len=dist(a,b),ux=(b.x-a.x)/len,uz=(b.z-a.z)/len;
   at((a.x+b.x)*.5,(a.z+b.z)*.5).roads.push({road,a,b,s0:road.cumulative[i-1],length:len,ux,uz,nx:-uz,nz:ux});
  }
  const step=road.kind==="mkad"?43:road.kind==="access"?29:34;
  for(let s=12;s<road.length-12;s+=step){
   const q=sampleRoad(road.id,s)!;
   for(const side of (road.width>18?[-1,1]:[(Math.round(s/step)%2===0?1:-1)])){
    const across={x:-q.tangent.z*side,z:q.tangent.x*side};
    const x=q.point.x+across.x*(road.width*.5+.65),z=q.point.z+across.z*(road.width*.5+.65);
    // Skip lamps that would protrude into another intersection or parking lane.
    if(insideDrivable({x,z},.05))continue;
    const arm=road.width>22?3.65:2.35;
    at(x,z).lamps.push({x,z,tipX:x-across.x*arm,tipZ:z-across.z*arm,heading:Math.atan2(across.x,across.z),radius:road.width>22?18:14});
   }
  }
 }
 // Real urban crossings belong to graph junction approaches, not the
 // grade-separated-inspired MKAD. Build them once with the chunk index.
 const nodeRoads=new Map<string,CityRoad[]>();
 for(const r of CITY_MAP.roads)for(const k of [r.from,r.to]){
   const list=nodeRoads.get(k)??[];list.push(r);nodeRoads.set(k,list);
 }
 for(const [id,roads] of nodeRoads){
   if(roads.length<3||roads.some(r=>r.kind==="mkad"||r.kind==="access"))continue;
   const setback=Math.max(...roads.map(r=>r.width/2))+6;
   for(const r of roads){
     const offset=r.from===id?setback:r.length-setback;
     if(offset<10||r.length-offset<10||r.bridges.some(b=>Math.abs(b.offset-offset)<b.length/2+7))continue;
     const q=sampleRoad(r.id,offset)!;
     const f=r.from===id?1:-1,axis={x:f*q.tangent.x,z:f*q.tangent.z},normal={x:-axis.z,z:axis.x},half=r.width/2;
     const sign={x:q.point.x+normal.x*(half+.8)+axis.x*2.4,z:q.point.z+normal.z*(half+.8)+axis.z*2.4};
     if(insideDrivable(sign,.05))continue;
     const sidewalk={x:sign.x+normal.x*.72+axis.x*8,z:sign.z+normal.z*.72+axis.z*8};
     at(q.point.x,q.point.z).crossings.push({point:q.point,axis,normal,half,sign,...(!insideDrivable(sidewalk,.2)?{sidewalk}: {})});
   }
 }
 const river=CITY_MAP.river.points;
 for(let i=1;i<river.length;i++){
  const a=river[i-1],b=river[i],length=dist(a,b);
  at((a.x+b.x)/2,(a.z+b.z)/2).river.push({a,b,length,nx:-(b.z-a.z)/length,nz:(b.x-a.x)/length});
 }
 // Building parcels are placed deterministically beside real road segments
 // and rejected if their conservative footprint overlaps roads, POIs or water.
 const occupied=new Map<string,CityBuilding[]>();
 function neighbors(x:number,z:number){
  const out:CityBuilding[]=[];
  for(let ix=-1;ix<=1;ix++)for(let iz=-1;iz<=1;iz++)out.push(...occupied.get((Math.floor(x/64)+ix)+":"+(Math.floor(z/64)+iz))??[]);
  return out;
 }
 const waters=(p:CityPoint,r:number)=>{
  for(let i=1;i<river.length;i++){
   if(Math.abs(river[i].x-p.x)>r+120||Math.abs(river[i].z-p.z)>r+120)continue;
   if(projection(river[i-1],river[i],p)<CITY_MAP.river.width*.5+r)return true;
  }return false;
 };
 let seed=7;
 for(const road of CITY_MAP.roads){
  if(road.kind==="access")continue;
  for(let offset=33;offset<road.length-30;offset+=road.kind==="mkad"?67:53){
   const loc=sampleRoad(road.id,offset)!;
   for(const side of [-1,1]){
    seed+=1;const hseed=rnd(seed*7),style=Math.floor(rnd(seed*11)*3);
    if(road.kind==="mkad"&&rnd(seed*17)<.13)continue;
    const w=20+rnd(seed*19)*15,d=13+rnd(seed*23)*10;
    const set=road.width*.5+9+d*.5+rnd(seed*29)*5;
    const loc0={x:loc.point.x-side*loc.tangent.z*set,z:loc.point.z+side*loc.tangent.x*set};
    const r=Math.hypot(w,d)*.5;
    if(CITY_MAP.landmarks.some(p=>dist(loc0,p.parking.center)<Math.max(p.parking.halfWidth,p.parking.halfLength)+r+27||
       dist(loc0,p.building.center)<r+Math.max(p.kind==="department-store"?28:13,14)+12))continue;
    const angle=Math.atan2(-loc.tangent.z,loc.tangent.x);
    const corners=[];
    for(const a of [-1,-.5,0,.5,1])for(const b of [-1,0,1])corners.push({
     x:loc0.x+a*w*.5*loc.tangent.x-b*d*.5*loc.tangent.z,
     z:loc0.z+a*w*.5*loc.tangent.z+b*d*.5*loc.tangent.x
    });
    if(corners.some(p=>insideDrivable(p))||waters(loc0,r))continue;
    if(neighbors(loc0.x,loc0.z).some(p=>dist(p,loc0)<.64*(r+Math.hypot(p.w,p.d)*.5)))continue;
    const inner=Math.hypot(loc0.x,loc0.z)<1600;
    const h=style===2?7+hseed*10:inner?20+hseed*42:12+hseed*26;
    const parcel=districtMassing({x:loc0.x,z:loc0.z,w,d,h,angle,style,roof:2+rnd(seed*31)*3,front:-side,variant:Math.floor(rnd(seed*71)*65536)},road,offset,side);
    at(parcel.x,parcel.z).buildings.push(parcel);
    const k=Math.floor(parcel.x/64)+":"+Math.floor(parcel.z/64),list=occupied.get(k)??[];list.push(parcel);occupied.set(k,list);
   }
  }
 }
 cityIndex=groups;return groups;
}
export function chunksNear(groups:Map<string,Chunk>,x:number,z:number,radius=480){
 const out:Chunk[]=[];
 const cx=Math.floor(x/CITY_CHUNK),cz=Math.floor(z/CITY_CHUNK),n=Math.ceil(radius/CITY_CHUNK)+1;
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
  const q=groups.get((cx+i)+":"+(cz+j));if(!q)continue;
  const dx=Math.max(q.cx*CITY_CHUNK-x,0,x-(q.cx+1)*CITY_CHUNK),dz=Math.max(q.cz*CITY_CHUNK-z,0,z-(q.cz+1)*CITY_CHUNK);
  if(dx*dx+dz*dz<=radius*radius)out.push(q);
 }
 return out.sort((a,b)=>Math.hypot((a.cx+.5)*CITY_CHUNK-x,(a.cz+.5)*CITY_CHUNK-z)-Math.hypot((b.cx+.5)*CITY_CHUNK-x,(b.cz+.5)*CITY_CHUNK-z));
}

/** Non-landmark exterior collision at the exact generated building footprints. */
export function walkableCityExterior(p:CityPoint,pad=.22){
 const chunks=cityChunks();
 for(const c of chunksNear(chunks,p.x,p.z,48))for(const b of c.buildings){
  const dx=p.x-b.x,dz=p.z-b.z,cs=Math.cos(b.angle),sn=Math.sin(b.angle);
  const u=dx*cs-dz*sn,v=dx*sn+dz*cs;
  if(Math.abs(u)<b.w*.5+pad&&Math.abs(v)<b.d*.5+pad)return false;
 }
 return true;
}
