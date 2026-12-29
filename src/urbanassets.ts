// All these file imports are explicitly inlined by Vite. The offline HTML
// needs no fetches to Poly Haven (or any other external asset server).
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import asphalt from "./assets/polyhaven/asphalt_03.webp?inline";
import condition from "./assets/road_condition.webp?inline";
import normal from "./assets/polyhaven/asphalt_03_normal.webp?inline";
import rough from "./assets/polyhaven/asphalt_03_rough.webp?inline";
import pavement from "./assets/polyhaven/concrete_pavement_02.webp?inline";
import facade from "./assets/polyhaven/concrete_tile_facade.webp?inline";
import brick from "./assets/polyhaven/brick_wall_08.webp?inline";
import utility from "./assets/polyhaven/utility_box_01.glb?url&inline";
import bench from "./assets/polyhaven/painted_wooden_bench.glb?url&inline";

export type UrbanAssets={
  condition:HTMLImageElement;asphalt:HTMLImageElement;normal:HTMLImageElement;rough:HTMLImageElement;
  pavement:HTMLImageElement;facade:HTMLImageElement;brick:HTMLImageElement;
  utility:T.Group;bench:T.Group;
};
let once:Promise<UrbanAssets>|undefined;
function image(uri:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);img.onerror=()=>reject(new Error("Unable to decode bundled Poly Haven texture"));
    img.src=uri;
  });
}
async function model(uri:string){
  // Decode only our embedded data URI: parsing from bytes is robust even in a
  // standalone file:// HTML where ordinary URL requests aren't available.
  const j=uri.indexOf(",");
  if(!uri.startsWith("data:")||j<0)throw new Error("Urban asset was not bundled inline");
  const b=Uint8Array.from(atob(uri.slice(j+1)),c=>c.charCodeAt(0));
  return (await new GLTFLoader().parseAsync(b.buffer,"")).scene;
}
export function loadUrbanAssets(){
  return once??=(async()=>{
    const [a,n,r,p,f,b,u,s,c]=await Promise.all([
      image(asphalt),image(normal),image(rough),image(pavement),image(facade),image(brick),model(utility),model(bench),image(condition),
    ]);
    return {condition:c,asphalt:a,normal:n,rough:r,pavement:p,facade:f,brick:b,utility:u,bench:s};
  })();
}
export function repeatTexture(img:HTMLImageElement,scaleX=1,scaleY=1,data=false){
  const t=new T.Texture(img);t.wrapS=t.wrapT=T.RepeatWrapping;
  t.colorSpace=data?T.NoColorSpace:T.SRGBColorSpace;t.repeat.set(scaleX,scaleY);t.anisotropy=4;t.needsUpdate=true;
  return t;
}
// Keep the true mesh, UVs and materials; normalize only the group placement.
export function urbanProp(source:T.Group, x:number,z:number, angle:number, maxSize?:number, floor=.03, brightness=1) {
  const group=new T.Group(), prop=source.clone(true);
  group.add(prop);prop.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(prop);
  if(!box.isEmpty()){
    const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
    const scale=maxSize?maxSize/Math.max(size.x,size.y,size.z):1;
    prop.scale.multiplyScalar(scale);
    prop.position.add(new T.Vector3(-center.x*scale,-box.min.y*scale,-center.z*scale));
  }
  prop.traverse(o=>{
    if(o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial){
      const m=o.material;
      o.material=new T.MeshPhongMaterial({color:m.color.clone().multiplyScalar(brightness),map:m.map,
        shininess:23,specular:0x26313a,
        side:m.side,transparent:m.transparent,opacity:m.opacity,depthWrite:m.depthWrite});
    }
  });
  group.position.set(x,floor,z);group.rotation.y=angle;
  return group;
}
