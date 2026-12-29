import * as T from "three";
import type { Race } from "./race";

/** One repeatable, feather-edged tyre contact patch; its channels contain two
 * offset shoulder ribs, interrupted by fine tread blocks. No square track ends. */
export function tyrePrint(){
  const w=48,h=32,data=new Uint8Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5)/w,v=(j+.5)/h,x=Math.abs(u-.5)*2;
    const edge=(i===0||i===w-1)?0:1-T.MathUtils.smoothstep(x,.77,1);
    const rib=1-.33*Math.exp(-((x-.48)**2)/.003);
    const siping=.77+.23*T.MathUtils.smoothstep(Math.cos(v*Math.PI*4+x*3.4),-.38,.34);
    const salt=.91+.09*Math.sin(i*58.3+j*43.2);
    const k=4*(j*w+i);
    data[k]=data[k+1]=data[k+2]=255;data[k+3]=Math.round(255*edge*rib*siping*salt);
  }
  const map=new T.DataTexture(data,w,h,T.RGBAFormat);
  map.needsUpdate=true;map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;return map;
}
export function skids(scene:T.Scene){
  const limit=480;
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x10141b,map:tyrePrint(),transparent:true,opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),limit);
  mesh.name="weather/tyre-prints";mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);
  let index=0,area=false,havePrev=false;
  const previous=[new T.Vector3(),new T.Vector3()],current=[new T.Vector3(),new T.Vector3()],stamp=new T.Object3D();
  return(r:Race,active:boolean)=>{
    if(!active||area!==r.parking){index=mesh.count=0;havePrev=false;area=r.parking;}
    mesh.position.z=r.parking?0:r.distance;
    if(!active||r.magnitude<2||(!r.handbrake&&Math.abs(r.slip)<.19)){havePrev=false;return;}
    const c=Math.cos(r.yaw),s=Math.sin(r.yaw);
    for(let i=0;i<2;i++){
      const side=i===0?-.79:.79;
      current[i].set(r.x+side*c-1.48*s,.012,-r.distance+side*s+1.48*c);
    }
    const dist=previous[0].distanceTo(current[0]);
    if(havePrev && dist<.14)return; // Don't spend half the ring on one tyre patch at low speed.
    if(havePrev && dist<4)for(let i=0;i<2;i++){
      const from=previous[i],to=current[i];stamp.position.lerpVectors(from,to,.5);
      stamp.rotation.y=Math.atan2(to.x-from.x,to.z-from.z);
      stamp.scale.set(.215,1,from.distanceTo(to)+.02);stamp.updateMatrix();
      mesh.setMatrixAt(index,stamp.matrix);index=(index+1)%limit;mesh.count=Math.min(limit,mesh.count+1);
      mesh.instanceMatrix.needsUpdate=true;
    }
    havePrev=true;previous[0].copy(current[0]);previous[1].copy(current[1]);
  };
}
