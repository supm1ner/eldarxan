// Treat buildings as part of the street, not isolated boxes sitting in an
// endless snow field. Paved forecourts reach the proven sidewalk envelope;
// they do not create a new driving, walking, or collision corridor.
import {drivableClearance,type CityPoint} from "./citymap.ts";
import {walkableCityExterior,type CityBuilding} from "./citygeometry.ts";
import type {SurfaceBuilder} from "./cityroad.ts";
type Band={u0:number;u1:number;v0:number;v1:number;kind:3|7};
const cache=new WeakMap<CityBuilding,Band[]>();
export function courtPoint(p:CityBuilding,u:number,frontDepth:number):CityPoint{
 const y=p.front*(p.d*.5+frontDepth),c=Math.cos(p.angle),s=Math.sin(p.angle);
 return {x:p.x+c*u+s*y,z:p.z-s*u+c*y};
}
/** A signed-distance guard with sub-metre sample spacing is conservative:
 * even between samples the apron remains beyond the real road/shoulder. */
export function buildingForecourt(p:CityBuilding){
 const prior=cache.get(p);if(prior)return prior;
 const out:Band[]=[];
 const width=p.w*(p.style===2?.86:p.style===1?.92:.91),left=-width*.5,right=width*.5;
 const near=.27,step=.84,N=Math.max(2,Math.ceil(width/1.35));
 let far=-1;
 for(let v=near;v<=15.6;v+=step){
  let good=true;
  for(let i=0;i<=N;i++){
   const q=courtPoint(p,left+(right-left)*i/N,v);
   // No cut through an adjacent building, another road at a junction,
   // or a driveway to an actual POI.
   if(drivableClearance(q)>-3.45||!walkableCityExterior(q,.14)){good=false;break;}
  }
  if(!good)break;
  far=v;
 }
 const clip=(u0:number,u1:number,v0:number,v1:number,kind:3|7)=>{
  u0=Math.max(left,u0);u1=Math.min(right,u1);v0=Math.max(near,v0);v1=Math.min(far,v1);
  if(u1-u0>.08&&v1-v0>.08)out.push({u0,u1,v0,v1,kind});
 };
 if(far-near>=1.8){
  // Dark threshold stone follows the real glazed façade; larger exterior
  // paving breaks only at a living tree's small snow-covered root bed.
  clip(left,right,near,near+.75,7);
  const tree=p.variant%3!==0&&p.style!==2;
  const tu=(p.variant%2-.5)*p.w*.73,bed=1.05,from=3.45-bed,to=3.45+bed;
  if(tree&&far>to+.4&&tu-bed>left&&tu+bed<right){
   clip(left,right,near+.75,from,3);
   clip(left,tu-bed,from,to,3);clip(tu+bed,right,from,to,3);
   clip(left,right,to,far,3);
   clip(tu-bed-.135,tu-bed,from,to,7);clip(tu+bed,tu+bed+.135,from,to,7);
   clip(tu-bed,tu+bed,from-.135,from,7);clip(tu-bed,tu+bed,to,to+.135,7);
  }else clip(left,right,near+.75,far,3);
  if(p.style===1&&far-near>4.5)clip(left,right,far-.40,far,7);
 }
 cache.set(p,out);return out;
}
export function addBuildingForecourts(b:SurfaceBuilder,buildings:readonly CityBuilding[]){
 b.axis=undefined;
 for(const p of buildings)for(const r of buildingForecourt(p)){
  const a=courtPoint(p,r.u0,r.v0),c=courtPoint(p,r.u1,r.v0),d=courtPoint(p,r.u1,r.v1),e=courtPoint(p,r.u0,r.v1);
  // Same baked road/surface draw; a few mm depth difference between stone
  // border and field prevents z-fighting.
  b.quad(a,c,d,e,r.kind===7?.049:.044,r.kind);
 }
}
