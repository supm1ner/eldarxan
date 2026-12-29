// City pedestrians use absolute map metres (X east, Z south). The game
// scrolls Z by race.distance; all collision math here stays in world space.
import {officeClear,officeLocal,type OfficeEntrance} from "./office-layout.ts";
export type FootPoint=Readonly<{x:number;z:number}>;
type Bounds=Readonly<{minX:number;maxX:number;minZ:number;maxZ:number}>;
type CityLandmarkLike=Readonly<{
  id:string;name:string;kind:string;
  parking:Readonly<{direction:FootPoint}>;
  building:Readonly<{door:FootPoint;corners:readonly FootPoint[]}>;
}>;
type CityMapLike<L extends CityLandmarkLike>=Readonly<{
  landmarks:readonly L[];bounds:Bounds;
  river?:Readonly<{width:number;points:readonly FootPoint[]}>;
}>;
export type CafeAccess=Readonly<{
  door:FootPoint;counter:FootPoint;approach:FootPoint;axis:FootPoint;
  halfWidth:number;depth:number;doorHalfWidth:number;
}>;
export type CityFootCafe=CafeAccess&Readonly<{id:string;name:string}>;
type OrientedSolid=Readonly<{door:FootPoint;axis:FootPoint;minAlong:number;maxAlong:number;minAcross:number;maxAcross:number}>;
type RiverSpan=Readonly<{a:FootPoint;b:FootPoint;bounds:Bounds}>;
type GroundCheck=(point:FootPoint,radius:number)=>boolean;
export type CityWalkContext=Readonly<{
  bounds:Bounds;cafes:readonly CityFootCafe[];solids:readonly OrientedSolid[];office?:OfficeEntrance;officeFloor?:number;
  river:readonly RiverSpan[];riverHalfWidth:number;
  groundClear?:GroundCheck;exteriorClear?:GroundCheck;
}>;
const size=.24;
const spatial=(p:FootPoint,b:Bounds,pad=0)=>p.x>=b.minX-pad&&p.x<=b.maxX+pad&&p.z>=b.minZ-pad&&p.z<=b.maxZ+pad;
const dot=(p:FootPoint,a:FootPoint)=>p.x*a.x+p.z*a.z;
const dist=(a:FootPoint,b:FootPoint)=>Math.hypot(a.x-b.x,a.z-b.z);
const valid=(p:FootPoint)=>Number.isFinite(p.x)&&Number.isFinite(p.z);
const unit=(a:FootPoint)=>{const n=Math.hypot(a.x,a.z);return n>1e-7?{x:a.x/n,z:a.z/n}:{x:0,z:1};};
export const toAbsolute=(x:number,z:number,sceneDistance:number):FootPoint=>({x,z:z-sceneDistance});
export const toScene=(point:FootPoint,sceneDistance:number):FootPoint=>({x:point.x,z:point.z+sceneDistance});
export function cafeCoordinates(point:FootPoint,cafe:Pick<CafeAccess,"door"|"axis">){
  const d={x:point.x-cafe.door.x,z:point.z-cafe.door.z};
  return {along:dot(d,cafe.axis),across:-d.x*cafe.axis.z+d.z*cafe.axis.x};
}
export function makeCityWalkContext<L extends CityLandmarkLike>(map:CityMapLike<L>,access:(poi:L)=>CafeAccess,
  groundClear?:GroundCheck,exteriorClear?:GroundCheck):CityWalkContext {
  const cafes:CityFootCafe[]=[],solids:OrientedSolid[]=[];let office:OfficeEntrance|undefined;
  for(const poi of map.landmarks){
    if(poi.kind==="office"){office={door:poi.building.door,axis:unit(poi.parking.direction)};continue;}
    if(poi.kind==="coffee"){const a=access(poi);cafes.push({...a,axis:unit(a.axis),id:poi.id,name:poi.name});continue;}
    const axis=unit(poi.parking.direction),door=poi.building.door;
    const coords=poi.building.corners.map(p=>cafeCoordinates(p,{axis,door}));
    if(coords.length)solids.push({axis,door,minAlong:Math.min(...coords.map(p=>p.along)),maxAlong:Math.max(...coords.map(p=>p.along)),
      minAcross:Math.min(...coords.map(p=>p.across)),maxAcross:Math.max(...coords.map(p=>p.across))});
  }
  const river:RiverSpan[]=[];
  const points=map.river?.points??[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    river.push({a,b,bounds:{minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z)}});
  }
  return {bounds:map.bounds,cafes,solids,office,river,riverHalfWidth:Math.max(0,(map.river?.width??0)/2),groundClear,exteriorClear};
}
/** Select nearby geometry once at exit/dismount, not full map per footstep. */
export function localCityWalkContext(ctx:CityWalkContext,point:FootPoint,radius=78):CityWalkContext{
  const reach=Math.max(0,radius);
  return {...ctx,office:ctx.office&&dist(point,ctx.office.door)<reach+24?ctx.office:undefined,cafes:ctx.cafes.filter(c=>dist(point,c.door)<=reach+c.depth+c.halfWidth+2),
    solids:ctx.solids.filter(s=>dist(point,s.door)<=reach+Math.max(Math.abs(s.minAlong),Math.abs(s.maxAlong))+Math.max(Math.abs(s.minAcross),Math.abs(s.maxAcross))+2),
    river:ctx.river.filter(s=>spatial(point,s.bounds,reach+ctx.riverHalfWidth+2))};
}
function inOpenCafe(p:FootPoint,cafe:CityFootCafe,pad=size){
  const {along,across}=cafeCoordinates(p,cafe);
  // Includes the open entrance slice as the pedestrian's capsule crosses the
  // facade, so the road/plaza predicate cannot reject a legitimate doorway.
  return along>=-pad&&along<cafe.depth-pad&&Math.abs(across)<cafe.halfWidth-pad&&
    (along>pad||Math.abs(across)<cafe.doorHalfWidth-pad);
}
export function currentCityCafe(p:FootPoint,ctx:CityWalkContext):CityFootCafe|undefined{
  return ctx.cafes.find(c=>inOpenCafe(p,c,.12));
}
export function nearestCityCafe(p:FootPoint,ctx:CityWalkContext,limit=40):CityFootCafe|undefined{
  let best:CityFootCafe|undefined,gap=limit;
  for(const c of ctx.cafes){const d=dist(p,c.door);if(d<gap){gap=d;best=c;}}
  return best;
}
export function cityCoffeeReach(p:FootPoint,cafe:CityFootCafe):boolean{
  return inOpenCafe(p,cafe)&&dist(p,cafe.approach)<=1.65;
}
function cafeWallClear(p:FootPoint,cafe:CityFootCafe,r:number){
  const {along,across}=cafeCoordinates(p,cafe),side=Math.abs(across);
  if(along < -r || along > cafe.depth+r || side>cafe.halfWidth+r)return true; // outside expanded footprint
  if(side>=cafe.halfWidth-r || along>=cafe.depth-r)return false;
  if(along<=r && side>=cafe.doorHalfWidth-r)return false;
  // The authored counter spans ±3.4m at inward 9.8..11.0. Side seating is
  // kept out of the aisle; no collision is added to the empty central floor.
  if(along>=9.735-r&&along<=11.065+r&&side<=3.475+r)return false;
  // Match citycafe.ts actual booths, tabletops, chairs and rear worktop,
  // not a blanket restriction on the whole seating area.
  for(const row of [3.2,7.2,11.2]){
    if(side>=8.775-r&&side<=11.125+r&&Math.abs(along-row)<=1.425+r)return false;
    if(side>=7.35-r&&side<=9.15+r&&Math.abs(along-row)<=.70+r)return false;
    if(side>=6.27-r&&side<=7.01+r&&Math.abs(Math.abs(along-row)-.68)<=.375+r)return false;
  }
  if(side<=4.50+r&&Math.abs(along-13.42)<=.45+r)return false;
  return true;
}
function segmentDistance(p:FootPoint,a:FootPoint,b:FootPoint){
  const x=b.x-a.x,z=b.z-a.z,den=x*x+z*z;
  const t=den>1e-9?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/den)):0;
  return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z);
}

/** True iff a pedestrian capsule can occupy the absolute point. */
export function cityFootClear(p:FootPoint,ctx:CityWalkContext,radius=size):boolean {
  const r=Math.max(.01,Math.min(.75,radius));
  if(!valid(p)||!spatial(p,ctx.bounds,-r))return false;
  if(ctx.office){const ok=officeClear(officeLocal(p,ctx.office),ctx.officeFloor??0,r);if(ok!==undefined)return ok;}
  for(const s of ctx.solids){
    const {along,across}=cafeCoordinates(p,s);
    if(along>=s.minAlong-r&&along<=s.maxAlong+r&&across>=s.minAcross-r&&across<=s.maxAcross+r)return false;
  }
  for(const c of ctx.cafes)if(!cafeWallClear(p,c,r))return false;
  const inside=ctx.cafes.some(c=>inOpenCafe(p,c,r));
  if(inside)return true;
  if(ctx.groundClear&&!ctx.groundClear(p,r))return false;
  if(ctx.exteriorClear&&!ctx.exteriorClear(p,r))return false;
  // Ground predicate supplied by the city simulation validates bridge decks.
  // Without it, don't allow unverified traversal over water.
  if(!ctx.groundClear)for(const s of ctx.river){
    const water=ctx.riverHalfWidth+r;
    if(spatial(p,s.bounds,water)&&segmentDistance(p,s.a,s.b)<water)return false;
  }
  return true;
}
/** Substeps prevent hopping through thin facade walls at low frame rates. */
export function cityFootStepClear(from:FootPoint,to:FootPoint,ctx:CityWalkContext,radius=size):boolean{
  if(!valid(from)||!valid(to))return false;
  const steps=Math.max(1,Math.ceil(dist(from,to)/.16));
  for(let i=1;i<=steps;i++){
    const t=i/steps;if(!cityFootClear({x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t},ctx,radius))return false;
  }
  return true;
}

/** An elevated camera need not stay on a pavement or bridge, but must never
 * swing through a rendered building facade. Reuse only spatial wall checks. */
export function cityCameraClear(from:FootPoint,to:FootPoint,ctx:CityWalkContext):boolean{
  return cityFootStepClear(from,to,{...ctx,groundClear:undefined,river:[]},.10);
}
