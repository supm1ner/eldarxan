/** Conservative swept-circle checks against oriented vehicle footprints.
 * Only used by the arcade mobility rider. The cars retain their own solver.
 */
import type { CityPoint } from "./citymap.ts";
export type MobilityObstacle=Readonly<CityPoint&{yaw:number;halfWidth:number;halfLength:number}>;
function local(p:CityPoint,b:MobilityObstacle){
  const dx=p.x-b.x,dz=p.z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return {u:dx*c+dz*s,v:dx*s-dz*c};
}
export function mobilityAvoidsVehicle(from:CityPoint,to:CityPoint,radius:number,b:MobilityObstacle){
  if(![from.x,from.z,to.x,to.z,radius,b.x,b.z,b.yaw,b.halfWidth,b.halfLength].every(Number.isFinite)||radius<0)return false;
  const extent=Math.hypot(b.halfWidth,b.halfLength)+radius+.15;
  if(Math.min(from.x,to.x)>b.x+extent||Math.max(from.x,to.x)<b.x-extent||Math.min(from.z,to.z)>b.z+extent||Math.max(from.z,to.z)<b.z-extent)return true;
  const a=local(from,b),z=local(to,b),w=b.halfWidth+radius,l=b.halfLength+radius;
  const inside=(p:typeof a)=>Math.abs(p.u)<w&&Math.abs(p.v)<l;
  const depth=(p:typeof a)=>Math.min(w-Math.abs(p.u),l-Math.abs(p.v));
  // A moving NPC may briefly overlap the rider's existing safety envelope;
  // permit only outward retreat, not spawn or continued inward movement.
  if(inside(a))return !inside(z)||depth(z)<depth(a)-1e-7;
  let enter=0,exit=1;
  for(const [p,d,edge] of [[a.u,z.u-a.u,w],[a.v,z.v-a.v,l]]){
    if(Math.abs(d)<1e-9){if(Math.abs(p)>edge)return true;continue;}
    const r=(-edge-p)/d,s=(edge-p)/d;
    enter=Math.max(enter,Math.min(r,s));exit=Math.min(exit,Math.max(r,s));
    if(enter>exit)return true;
  }
  return enter>1||exit<0;
}

/** A pedestrian can mount a ride placed just within arm's reach. Never move a
 * rider to another lane, through a vehicle, or across a blocked footpath. */
export function findMobilityMountPoint(point:CityPoint, rideClear:(p:CityPoint)=>boolean,
  footClear:(from:CityPoint,to:CityPoint)=>boolean):CityPoint|undefined {
  if(rideClear(point))return {...point};
  for(const radius of [.20,.35,.50,.70,.90,1.1]){
    for(let i=0;i<16;i++){
      const angle=i*Math.PI/8,p={x:point.x+Math.cos(angle)*radius,z:point.z+Math.sin(angle)*radius};
      if(rideClear(p)&&footClear(point,p))return p;
    }
  }
  return undefined;
}
