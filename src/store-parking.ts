// Occupied *marked* stalls share the exact same poses between physics and
// rendering. Coordinates in metres relative to the original store lot.
import type {CityPoint,Landmark} from "./citymap.ts";
export const occupiedStoreStalls=[
 {u:-24.825,v:21.1,turn:0,model:"wagon",paint:0xc2bdb2},
 {u:-15.375,v:20.9,turn:Math.PI,model:"sedan",paint:0x98675c},
 {u:12.975,v:21.2,turn:0,model:"sedan",paint:0xc1c4bf},
 {u:19.275,v:20.8,turn:Math.PI,model:"wagon",paint:0x497079},
 {u:28.725,v:21.2,turn:Math.PI,model:"van",paint:0xa6a39c},
 {u:-21.675,v:-21.1,turn:Math.PI,model:"sedan",paint:0x5f7186},
 {u:16.125,v:-21.0,turn:0,model:"wagon",paint:0x646e60}
] as const;
type Slot=typeof occupiedStoreStalls[number];
// Exact max bounds of parkedCarGeometry: rim full width, two bumper tips.
// local car +Z points toward decreasing lot v when parked at turn=0.
function halfW(s:Slot){return (s.model==="van"?.949:.916)-.07+.193*.5;}
const halfD=(2.305+2.285)*.5;
function centerV(s:Slot){return s.v+(s.turn===0?.01:-.01);}
function local(p:CityPoint,store:Landmark){
 const a=store.parking,dx=p.x-a.center.x,dz=p.z-a.center.z;
 return {u:-dx*a.direction.z+dz*a.direction.x,v:dx*a.direction.x+dz*a.direction.z};
}
export function parkingCarClearance(p:CityPoint,store:Landmark):number{
 if(Math.abs(p.x-store.parking.center.x)>56||Math.abs(p.z-store.parking.center.z)>56)return Infinity;
 const c=local(p,store);let smallest=Infinity;
 for(const s of occupiedStoreStalls){
  const u=Math.abs(c.u-s.u)-halfW(s),v=Math.abs(c.v-centerV(s))-halfD;
  smallest=Math.min(smallest,u<=0&&v<=0?Math.max(u,v):Math.hypot(Math.max(0,u),Math.max(0,v)));
 }
 return smallest;
}
/** Separating axes for convex vehicle hull vs. an occupied stall's body OBB.
 * Asphalt coverage remains a separate property: a parked car is not a curb. */
export function parkingHullClear(points:readonly CityPoint[],store:Landmark,margin:number):boolean{
 if(Math.abs(points[0].x-store.parking.center.x)>62||Math.abs(points[0].z-store.parking.center.z)>62)return true;
 const hull=points.map(p=>local(p,store));
 let ulo=Infinity,uhi=-Infinity,vlo=Infinity,vhi=-Infinity;
 for(const p of hull){ulo=Math.min(ulo,p.u);uhi=Math.max(uhi,p.u);vlo=Math.min(vlo,p.v);vhi=Math.max(vhi,p.v);}
 for(const s of occupiedStoreStalls){
  const hw=halfW(s)+margin,hd=halfD+margin,cu=s.u,cv=centerV(s);
  if(uhi<=cu-hw||ulo>=cu+hw||vhi<=cv-hd||vlo>=cv+hd)continue;
  let gap=false;
  for(let i=0;i<hull.length&&!gap;i++){
   const a=hull[i],b=hull[(i+1)%hull.length],nx=a.v-b.v,nz=b.u-a.u;
   if(nx*nx+nz*nz<1e-14)continue;
   const C=cu*nx+cv*nz,R=hw*Math.abs(nx)+hd*Math.abs(nz);
   let min=Infinity,max=-Infinity;for(const p of hull){const v=p.u*nx+p.v*nz;min=Math.min(min,v);max=Math.max(max,v);}
   if(max<=C-R||min>=C+R)gap=true;
  }
  if(!gap)return false;
 }
 return true;
}
