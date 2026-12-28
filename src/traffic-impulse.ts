// Planar impulse mechanics for traffic contacts. Coordinates: X road-right,
// Z forward, positive yaw rotates the forward axis toward +X.
import { clamp } from "./vehicle.ts";

export type ContactBody={vx:number;vz:number;rate:number;mass:number;inertia:number;rx:number;rz:number};
export type ContactVelocity=Readonly<{vx:number;vz:number;rate:number}>;
export const vehicleMass=(id:string):number=>({bmw:1660,civic:1085,sedan:1430,wagon:1640,van:2260} as Record<string,number>)[id]??1660;
export const bodyInertia=(mass:number,halfWidth:number,halfLength:number)=>mass*(halfWidth**2+halfLength**2)/3;
const cross=(b:ContactBody,x:number,z:number)=>b.rz*x-b.rx*z;
const velocity=(b:ContactBody)=>({x:b.vx+b.rz*b.rate,z:b.vz-b.rx*b.rate});
const immovable=(m:number)=>Number.isFinite(m)&&m>0?1/m:0;
/** Single inelastic normal impulse followed by bounded Coulomb slide friction.
 * In a centered, freely moving collision the equal-and-opposite impulse
 * conserves horizontal momentum and removes, rather than invents, energy.
 * Off-centre contact rotates both bodies, depending on their moment arms.
 */
export function contactImpulse(a:ContactBody,b:ContactBody,nx:number,nz:number) {
  const l=Math.hypot(nx,nz);if(!(l>.001))return null;
  nx/=l;nz/=l;
  const mA=immovable(a.mass),mB=immovable(b.mass),iA=immovable(a.inertia),iB=immovable(b.inertia);
  const ra=cross(a,nx,nz),rb=cross(b,nx,nz);
  const av=velocity(a),bv=velocity(b),closing=(av.x-bv.x)*nx+(av.z-bv.z)*nz;
  const normalDen=mA+mB+ra*ra*iA+rb*rb*iB;
  if(!(closing>.002)||!(normalDen>0))return null;
  // High-energy sheet metal crushes rather than bouncing like billiard balls.
  const restitution=.045+.10*Math.exp(-closing/8);
  const j=(1+restitution)*closing/normalDen;
  const a1={...a,vx:a.vx-j*nx*mA,vz:a.vz-j*nz*mA,rate:a.rate-j*ra*iA};
  const b1={...b,vx:b.vx+j*nx*mB,vz:b.vz+j*nz*mB,rate:b.rate+j*rb*iB};
  const tx=nz,tz=-nx,ta=cross(a,tx,tz),tb=cross(b,tx,tz);
  const denom=mA+mB+ta*ta*iA+tb*tb*iB;
  const va=velocity(a1),vb=velocity(b1),sliding=(va.x-vb.x)*tx+(va.z-vb.z)*tz;
  const jt=denom>0?clamp(sliding/denom,-.26*j,.26*j):0;
  return {
    a:{vx:a1.vx-jt*tx*mA,vz:a1.vz-jt*tz*mA,rate:a1.rate-jt*ta*iA},
    b:{vx:b1.vx+jt*tx*mB,vz:b1.vz+jt*tz*mB,rate:b1.rate+jt*tb*iB},
    closing,impulse:j,
    energy:.5*closing*closing/normalDen,
    severityClosing:closing*Math.sqrt(1/(normalDen*900)),
  };
}
