import * as T from "three";
import {mergeGeometries,mergeVertices} from "three/addons/utils/BufferGeometryUtils.js";
import type {StoreCar} from "./citystore-layout.ts";
type V=[number,number,number];
type GeometrySet={body:T.BufferGeometry;glass:T.BufferGeometry;tyre:T.BufferGeometry;rim:T.BufferGeometry;trim:T.BufferGeometry;head:T.BufferGeometry;tail:T.BufferGeometry};
/** Purpose-built static parking LOD. Curved silhouette, wheel arches and
 * integrated glass/optics, not high-poly copies of NPC traffic geometry. */
export function parkedCarGeometry(model:StoreCar["model"]):GeometrySet{
 const A:Record<"body"|"glass"|"trim"|"head"|"tail",number[]>={body:[],glass:[],trim:[],head:[],tail:[]};
 const q=(k:keyof typeof A,a:V,b:V,c:V,d:V)=>A[k].push(...a,...b,...c,...a,...c,...d);
 const van=model==="van",wagon=model==="wagon",W=van?.949:.916;
 const zs=[-2.29,-2.17,-1.95,-1.80,-1.69,-1.53,-1.39,-1.23,-1.08,-.78,-.31,.1,.60,.99,1.10,1.24,1.42,1.58,1.72,1.88,2.05,2.19,2.27];
 const axle=1.42,wh=.318;
 const profiles=zs.map(z=>{
  const tip=Math.abs(z)/2.30,ww=W*(1-.18*Math.pow(tip,8)),hood=z>0?.88:van?1.00:.94,h=hood-.24*Math.pow(tip,9);
  const a=Math.abs(Math.abs(z)-axle),sill=a<.37?.31+Math.sqrt(.37*.37-a*a):.33;
  return [[-ww*.76,.30,z],[-ww,sill,z],[-ww,h-.13,z],[-ww*.88,h,z],[-ww*.60,h+.037,z],[0,h+.062,z],[ww*.60,h+.037,z],[ww*.88,h,z],[ww,h-.13,z],[ww,sill,z],[ww*.76,.30,z]] as V[];
 });
 for(let i=1;i<profiles.length;i++)for(let j=1;j<profiles[i].length;j++)q("body",profiles[i-1][j-1],profiles[i-1][j],profiles[i][j],profiles[i][j-1]);
 for(const side of [-1,1]){
  const z=side<0?-2.295:2.275,ww=W*.80,h=side<0?.85:.78,top=side<0?.69:.64,k=side<0?"tail":"head";
  q("body",[-ww,.30,z],[ww,.30,z],[ww,h,z],[-ww,h,z]);
  for(const s of [-1,1])q(k,[s*.47,top-.10,z+side*.008],[s*.76,top-.13,z+side*.005],[s*.77,top+.015,z+side*.005],[s*.44,top+.025,z+side*.008]);
  q("trim",[-.30,.42,z+side*.010],[.30,.42,z+side*.010],[.30,.52,z+side*.010],[-.30,.52,z+side*.010]);
 }
 const ro=van?[[-1.95,.76,1.00,.68,1.64],[-1.73,.79,.99,.73,1.83],[.58,.77,.94,.71,1.78],[1.44,.75,.91,.63,1.04]]:
 wagon?[[-1.88,.75,.94,.63,1.15],[-1.57,.76,.95,.62,1.50],[.46,.74,.92,.59,1.51],[1.27,.72,.91,.52,1.01]]:
 [[-1.30,.73,.93,.59,1.04],[-.76,.73,.92,.61,1.43],[.40,.73,.91,.59,1.45],[1.22,.72,.90,.52,1.03]];
 for(let i=1;i<ro.length;i++){
   const [z0,b0,y0,t0,Y0]=ro[i-1],[z1,b1,y1,t1,Y1]=ro[i];
   q("body",[-t0,Y0,z0],[t0,Y0,z0],[t1,Y1,z1],[-t1,Y1,z1]);
   for(const s of [-1,1]){
     q("glass",[s*b0,y0+.02,z0],[s*b1,y1+.02,z1],[s*t1,Y1-.028,z1],[s*t0,Y0-.028,z0]);
     q("body",[s*(b0+.008),y0,z0],[s*(b0+.008),y0,z0+.087],[s*(t0+.008),Y0,z0+.087],[s*(t0+.008),Y0,z0]);
     if(i===2){const z=(z0+z1)*.5,wb=(b0+b1)*.5,wt=(t0+t1)*.5,lo=(y0+y1)*.5,hi=(Y0+Y1)*.5;q("body",[s*(wb+.009),lo,z-.055],[s*(wb+.009),lo,z+.055],[s*(wt+.009),hi,z+.055],[s*(wt+.009),hi,z-.055]);}
   }
   if(i===1||i===ro.length-1){
    const j=i===1?i-1:i,m=ro[j],n=ro[i===1?i:i-1],s=i===1?-1:1;
    q("glass",[-m[1],m[2]+.025,m[0]+s*.005],[m[1],m[2]+.025,m[0]+s*.005],[n[3],n[4]-.03,n[0]+s*.005],[-n[3],n[4]-.03,n[0]+s*.005]);
   }
 }
 const geo=(a:number[])=>{
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(a,3));const sm=mergeVertices(g,.00001);g.dispose();sm.computeVertexNormals();return sm;
 };
 const tyres:T.BufferGeometry[]=[],rims:T.BufferGeometry[]=[];
 for(const side of [-1,1])for(const z of [-axle,axle]){
   const x=side*(W-.07);
   tyres.push(new T.CylinderGeometry(wh,wh,.185,16,1).rotateZ(Math.PI/2).translate(x,wh,z));
   rims.push(new T.CylinderGeometry(.206,.206,.193,12,1).rotateZ(Math.PI/2).translate(x,wh,z));
 }
 const mesh=(gs:T.BufferGeometry[])=>{const g=mergeGeometries(gs,false)!;gs.forEach(k=>k.dispose());return g;};
 return {body:geo(A.body),glass:geo(A.glass),trim:geo(A.trim),head:geo(A.head),tail:geo(A.tail),tyre:mesh(tyres),rim:mesh(rims)};
}
