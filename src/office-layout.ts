// Local coordinates of the original Рассвет.blend (not a generic interior).
import {OFFICE_WALLS} from "./office-colliders.ts";
type Pt=Readonly<{x:number;z:number}>;
export type OfficeEntrance=Readonly<{door:Pt;axis:Pt}>;
export const FLOOR_NAMES=["Лобби","Студия","Технологии"] as const;
export function officeLocal(p:Pt,o:OfficeEntrance):Pt{
 const dx=p.x-o.door.x,dz=p.z-o.door.z;
 return{x:-o.axis.z*dx+o.axis.x*dz,z:10-dx*o.axis.x-dz*o.axis.z};
}
export function officeWorld(p:Pt,o:OfficeEntrance):Pt{
 return{x:o.door.x-o.axis.z*p.x+(10-p.z)*o.axis.x,z:o.door.z+o.axis.x*p.x+(10-p.z)*o.axis.z};
}
export const officeInside=(p:Pt)=>Math.abs(p.x)<11.99&&p.z>=-5&&p.z<9.96;
export const officeLift=(p:Pt)=>Math.abs(p.x-4.8)<1.16&&p.z< -2.46&&p.z> -4.65;
export function officeZone(p:Pt,f:number){
 if(officeLift(p))return "Лифт";
 if(f>0)return p.z>1.46?"Кабинет "+(f+1)+"0"+(1+Math.min(3,Math.max(0,Math.floor((p.x+12)/6)))):FLOOR_NAMES[f];
 return p.x< -3.76?(p.z<1.38?"Переговорная":"Гостиная"):p.x>6.15?"Столовая":p.z<2.1&&p.x<3.36?"Приёмная":"Лобби";
}
// Exact authored furnishings indexed once; only nearby rectangles queried per footstep.
const cell=2,indices=OFFICE_WALLS.map(a=>{const grid=new Map<string,number[]>();
 for(let i=0;i<a.length;i+=4)for(let x=Math.floor((a[i]/1000-.8)/cell);x<=Math.floor((a[i+1]/1000+.8)/cell);x++)
 for(let z=Math.floor((a[i+2]/1000-.8)/cell);z<=Math.floor((a[i+3]/1000+.8)/cell);z++){const key=x+","+z;const q=grid.get(key)??[];q.push(i);grid.set(key,q);}
 return grid;});
export function officeClear(p:Pt,f=0,r=.235):boolean|undefined {
 const {x,z}=p;
 if(Math.abs(x)>12+.25+r||z< -5.25-r||z>10.25+r)return f===0?undefined:false;
 const entry=f===0&&Math.abs(x)<1.15-r&&z>9.5;
 if(!entry&&(Math.abs(x)>12-r||z>10-r||z< -5+r))return false;
 if(!Number.isInteger(f)||!indices[f])return false;
 const a=OFFICE_WALLS[f],q=indices[f].get(Math.floor(x/cell)+","+Math.floor(z/cell))??[];
 for(const i of q)if(x>a[i]/1000-r&&x<a[i+1]/1000+r&&z>a[i+2]/1000-r&&z<a[i+3]/1000+r)return false;
 return true;
}
