// Winter maintenance, not an all-over noise layer. Compacted salt/snow
// along the pedestrian refuge remains passable; taller plough heaps only
// exist outside the proven vehicle and pedestrian collision envelope.
import * as T from "three";
import type {Landmark} from "./citymap.ts";
import {storePoint,storeSolidSafe} from "./citystore-layout.ts";
export type SnowBank={u:number;v:number;w:number;d:number;height:number;seed:number};
export function storeSnowPlan(p:Landmark){
 const W=p.parking.halfWidth,L=p.parking.halfLength,front=L+4;
 const spots:SnowBank[]=[
  {u:6.25,v:-10.1,w:1.55,d:6.5,height:.056,seed:10},
  {u:6.40,v:-6.2,w:1.88,d:1.95,height:.048,seed:81},
  {u:6.12,v:.25,w:1.14,d:5.7,height:.056,seed:71},
  {u:6.29,v:6.6,w:1.48,d:5.2,height:.056,seed:24},
  {u:6.72,v:13.0,w:1.95,d:4.7,height:.048,seed:35},
  {u:6.75,v:17.1,w:1.7,d:1.7,height:.068,seed:19},
  // The wings are more exposed; the narrow broken snow trace belongs to
  // the marked row end, not a row of toy obstacles in the circulation aisle.
  {u:-6.7,v:-4.6,w:1.85,d:4.8,height:.052,seed:52},
  {u:-8.5,v:-8.1,w:3.4,d:2.1,height:.045,seed:82},
  {u:-16.5,v:16.98,w:4.85,d:1.35,height:.062,seed:25},
  {u:15.5,v:17.22,w:2.8,d:1.0,height:.052,seed:17},
  {u:31.9,v:18.06,w:3.35,d:1.9,height:.070,seed:73},
  {u:-28.7,v:18.45,w:4.9,d:2.1,height:.068,seed:96}
 ];
 for(const s of [-1,1]){
  const add=(u:number,v:number,w:number,d:number,height:number,seed:number)=>{const a={u:u*s,v,w,d,height,seed:seed+(s===1?101:0)};if(storeSolidSafe(p,a,.15))spots.push(a);};
  add(W+12.3,-17,1.95,6.6,.47,53);add(W+12.7,-8,2.45,3.6,.32,24);
  add(W+12.6,7.3,1.8,5.1,.42,17);add(W+12.3,17.1,2.1,5.8,.53,44);
  add(25.3,front+12.1,2.8,3.5,.36,16);add(30.1,front+8.9,3.7,1.1,.27,12);
  add(10.3,-40,1.1,16.3,.39,63);add(10.3,-61,1.1,21.6,.43,77);
 }
 return spots;
}
const smooth=(a:number,b:number,x:number)=>T.MathUtils.smoothstep(x,a,b);
const snowLight=new T.Color(0xcdd4da),salt=new T.Color(0x87939e),grit=new T.Color(0x46525b);
export function createStoreSnow(p:Landmark) {
 const xyz:number[]=[],colors:number[]=[],index:number[]=[],c=new T.Color();
 for(const a of storeSnowPlan(p)){
  const nx=Math.max(9,Math.ceil(a.w*4)),nz=Math.max(9,Math.ceil(a.d*4)),off=xyz.length/3,heaped=a.height>.1;
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
   const x=2*i/nx-1,z=2*j/nz-1,theta=Math.atan2(z,x);
   const broken=1-.12*Math.sin(theta*5+a.seed)-.08*Math.sin(theta*9-a.seed*.7)-.07*Math.sin(theta*3+a.seed*1.6);
   const d=Math.hypot(x,z)/broken;
   const body=Math.max(0,1-d*d),veil=1-smooth(.70,1.01,d);
   const n=.5+.22*Math.sin(x*11.4+z*9.1+a.seed)+.18*Math.sin(x*28-z*19+a.seed*2)+.10*Math.sin(x*51+z*38-a.seed);
   const pos=storePoint(p,a.u+x*a.w/2,a.v+z*a.d/2);
   // Nominal asphalt 12mm. Thin slush mostly stays under the 3.5–5cm paint,
   // with only the old scraped ridge slightly raised, well below a tyre.
   const h=.023+a.height*Math.pow(body,heaped?1.12:1.8)*(.74+.26*n);
   xyz.push(pos.x,h,pos.z);
   c.copy(salt).lerp(snowLight,smooth(.15,.80,body)*(.64+.36*n));
   c.lerp(grit,(1-veil)*.63+(heaped?.10:.20)*(1-n));
   colors.push(c.r,c.g,c.b,veil*(heaped?1:.64+.29*n));
   if(i&&j){const k=off+j*(nx+1)+i;index.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);}
  }
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
 geo.setAttribute("color",new T.Float32BufferAttribute(colors,4));geo.setIndex(index);geo.computeVertexNormals();
 // Ambient matches the world and spot/headlights still illuminate the snow.
 const snow=new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,transparent:true,opacity:.93,depthWrite:false,side:T.DoubleSide,emissive:0x242c34,emissiveIntensity:.42,polygonOffset:true,polygonOffsetFactor:-1}));
 snow.name="Снег вдоль размеченных мест и после уборки";return snow;
}
/** Rectangular body shadow + four independently softened tyre contact pads. */
export function parkingContact(){
 const canvas=document.createElement("canvas");canvas.width=96;canvas.height=192;
 const ctx=canvas.getContext("2d")!,im=ctx.createImageData(96,192);
 for(let y=0;y<192;y++)for(let x=0;x<96;x++){
   const u=(x-47.5)/48*1.29,v=(y-95.5)/96*2.7;
   const du=Math.abs(u)-.71,dv=Math.abs(v)-1.96;
   const sd=Math.hypot(Math.max(0,du),Math.max(0,dv))+Math.min(Math.max(du,dv),0)-.16;
   let a=.72*(1-smooth(-.06,.40,sd));
   for(const s of [-1,1])for(const t of [-1,1]){
     const d=Math.hypot((u-s*.86)/.20,(v-t*1.42)/.26);
     a=Math.max(a,.95*(1-smooth(.32,1.80,d)));
   }
   const edge=(1-smooth(1.13,1.29,Math.abs(u)))*(1-smooth(2.40,2.68,Math.abs(v)));
   const i=(y*96+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=255;im.data[i+3]=255*a*edge;
 }
 ctx.putImageData(im,0,0);const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 return new T.MeshBasicMaterial({map,color:0x040608,transparent:true,opacity:.94,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
}
