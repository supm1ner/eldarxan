// Plan uses the exact original department-store parking and existing graph.
// Solid decorative assets strictly beyond the player road/walking envelope.
import {drivableClearance,insideCityWalkable,type CityPoint,type Landmark} from "./citymap.ts";
import {walkableCityExterior,type CityBuilding} from "./citygeometry.ts";
export type LocalRect={u:number;v:number;w:number;d:number;turn?:number};
export type StoreCar=LocalRect&{model:"sedan"|"wagon"|"van";paint:number};
export function storePoint(p:Landmark,u:number,v:number):CityPoint {
 const a=p.parking;return {x:a.center.x-a.direction.z*u+a.direction.x*v,z:a.center.z+a.direction.x*u+a.direction.z*v};
}
export function localStoreRect(p:Landmark,r:LocalRect,padding=0,steps=2){
 const q:CityPoint[]=[];const a=r.turn??0,cs=Math.cos(a),sn=Math.sin(a),w=r.w*.5+padding,d=r.d*.5+padding;
 for(let i=0;i<=steps;i++)for(let j=0;j<=steps;j++){const x=-w+i*2*w/steps,z=-d+j*2*d/steps;q.push(storePoint(p,r.u+x*cs-z*sn,r.v+x*sn+z*cs));}
 return q;
}
export function storeSolidSafe(p:Landmark,r:LocalRect,padding=.12){
 const steps=Math.max(2,Math.ceil(Math.max(r.w,r.d)/2.5));
 return localStoreRect(p,r,padding,steps).every(x=>drivableClearance(x)<-3.45&&!insideCityWalkable(x)&&walkableCityExterior(x,.2));
}
const planCache=new WeakMap<Landmark,ReturnType<typeof buildStoreDistrict>>();
export function planStoreDistrict(p:Landmark){
 const old=planCache.get(p);if(old)return old;
 const plan=buildStoreDistrict(p);planCache.set(p,plan);return plan;
}
function buildStoreDistrict(p:Landmark){
 const W=p.parking.halfWidth,L=p.parking.halfLength,front=L+4;
 const cars:StoreCar[]=[],trees:{u:number;v:number;size:number;variant:number}[]=[],lamps:{u:number;v:number;toward:number;h:number}[]=[],benches:LocalRect[]=[],buildings:CityBuilding[]=[];
 for(const side of [-1,1]){
   for(let i=0;i<5;i++){
    if(i===1||i===4&&side===1)continue;
    const c:StoreCar={u:side*(26.8+i*3.35),v:front+4.6,w:2.08,d:4.85,turn:i%2?Math.PI:0,
      model:i===3?"wagon":i===4?"van":"sedan",paint:[0x939fa7,0x324760,0x544d4d,0x243b51,0x9a9d8b][(i+(side>0?2:0))%5]};
    if(storeSolidSafe(p,c,.25))cars.push(c);
   }
   for(let i=0;i<4;i++){
    if(i===2&&side>0)continue;
    const c:StoreCar={u:side*(W+7.6),v:-18+i*11,w:2.08,d:4.85,turn:side*Math.PI/2,
      model:i===0?"wagon":i===3?"van":"sedan",paint:[0xb2b9bc,0x4c6069,0x493a36,0x293848][(i+(side===1?1:0))%4]};
    if(storeSolidSafe(p,c,.30))cars.push(c);
   }
   for(const v of [-20,2,23,48]){
    const lamp={u:side*(v===48?29.2:W+4.15),v,toward:-side,h:6.25};
    if(storeSolidSafe(p,{...lamp,w:.45,d:.45}))lamps.push(lamp);
   }
   const facadeLamp={u:side*25.8,v:front+12,toward:side,h:5.7};
   if(storeSolidSafe(p,{...facadeLamp,w:.45,d:.45}))lamps.push(facadeLamp);
   for(const v of [-83,-57,-35]){
    const lamp={u:side*9.5,v,toward:-side,h:6.7};
    if(storeSolidSafe(p,{...lamp,w:.45,d:.45}))lamps.push(lamp);
   }
   for(const [u,v,size,variant] of [[W+12,-22,1.14,0],[W+12,-2,.96,1],[W+12,21,1.09,2],[W+16,40,.86,0],[W+19,65,.99,1],[29,46,.92,2],[29,57,1.13,0],[12,77,1.23,1]]) {
    const t={u:u*side,v,size,variant};
    if(storeSolidSafe(p,{...t,w:1.05,d:1.05},.25))trees.push(t);
   }
   for(const [u,v] of [[29.7,43],[28.8,60],[24.8,45]]){
    const t={u:u*side,v,w:2.35,d:1,turn:0};
    if(storeSolidSafe(p,t,.25))benches.push(t);
   }
 }
 // The square is framed by two different neighbourhoods: on the west,
 // smaller, low historic shops with a taller backdrop; on the east, a
 // continuous mid-rise street rises to offices behind. Nothing competes with
 // the original store's sign in the front plane of the square.
 const parcels=[[-50,43,23,14,13.4,2,11128], [49,46,24,16,15.2,0,7144],
   [-55,65,25,21,18.3,0,19523], [49,70,25,19,22.0,0,22321],
   [-32,91,22,16,25.9,0,23195], [-5,112,25,21,34.2,1,27423],
   [32,108,27,20,29.3,1,28577],[-70,103,23,19,26.8,0,41424],
   [79,83,22,18,18.8,2,17304], [68,113,25,19,35.9,1,31426]];
 for(const [u,v,w,d,h,style,variant] of parcels){
   if(!storeSolidSafe(p,{u,v,w,d},.8))continue;
   const C=storePoint(p,u,v),c=p.building.center;
   if(Math.hypot(C.x-c.x,C.z-c.z)<Math.hypot(w*.5,d*.5)+25)continue;
   const roof=style===2?3.8:style===0?2.65:1.35;
   if(buildings.some(b=>{const P=storePoint(p,u,v),dx=P.x-b.x,dz=P.z-b.z,pa=p.parking.direction;
      return Math.abs(-dx*pa.z+dz*pa.x)<(w+b.w)/2+1.6&&Math.abs(dx*pa.x+dz*pa.z)<(d+b.d)/2+1.6;}))continue;
   buildings.push({x:C.x,z:C.z,w,d,h,style,variant,angle:p.building.yaw,front:1,roof});
 }
 const a=p.parking;
 const intersects=(u:number,v:number,pad:number)=>buildings.some(b=>{
   const dx=b.x-a.center.x,dz=b.z-a.center.z,bu=-dx*a.direction.z+dz*a.direction.x,bv=dx*a.direction.x+dz*a.direction.z;
   return Math.abs(bu-u)<b.w*.5+pad&&Math.abs(bv-v)<b.d*.5+pad;
 });
 return {cars:cars.filter(c=>!intersects(c.u,c.v,2.4)),trees:trees.filter(t=>!intersects(t.u,t.v,.58)),
   lamps:lamps.filter(l=>!intersects(l.u,l.v,.3)),benches:benches.filter(b=>!intersects(b.u,b.v,1.2)),buildings};
}
