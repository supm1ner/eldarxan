import * as T from "three";
import type { Race } from "./race";

/** Tread shoulders and broken angled siping repeat in real track metres. */
export function tyrePrint(){
  const w=48,h=32,data=new Uint8Array(w*h*4);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5)/w,v=(j+.5)/h,x=Math.abs(u-.5)*2;
    const edge=(i===0||i===w-1)?0:1-T.MathUtils.smoothstep(x,.75,1);
    const grooves=.45*Math.exp(-((x-.29)**2)/.003)+.31*Math.exp(-((x-.63)**2)/.004);
    const block=.64+.36*T.MathUtils.smoothstep(Math.cos(v*Math.PI*4+x*4.4),-.49,.22);
    const salt=.83+.17*Math.sin(i*58.3+j*43.2);
    const k=4*(j*w+i),p=.8+.2*Math.cos(v*6.28);
    data[k]=data[k+1]=data[k+2]=255;data[k+3]=Math.round(255*edge*(1-grooves)*block*salt*p);
  }
  const map=new T.DataTexture(data,w,h,T.RGBAFormat);
  map.needsUpdate=true;map.generateMipmaps=true;map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.wrapT=T.RepeatWrapping;return map;
}
export function skids(scene:T.Scene){
  const limit=480,g=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),entries=new Float32Array(limit*4);
  const stamps=new T.InstancedBufferAttribute(entries,4);stamps.setUsage(T.DynamicDrawUsage);g.setAttribute("treadInfo",stamps);
  const u=T.UniformsUtils.merge([T.UniformsLib.fog,{ink:{value:tyrePrint()},clock:{value:0}}]);
  const material=new T.ShaderMaterial({fog:true,uniforms:u,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
    attribute vec4 treadInfo;
    varying vec2 patchUV;varying vec4 stamp;
    #include <fog_pars_vertex>
    void main(){
      patchUV=uv;stamp=treadInfo;
      vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
    fragmentShader:`
    uniform sampler2D ink;uniform float clock;
    varying vec2 patchUV;varying vec4 stamp;
    #include <fog_pars_fragment>
    void main(){
      float mapA=texture2D(ink,vec2(patchUV.x,stamp.x+(1.-patchUV.y)*stamp.y/.32)).a;
      float c=stamp.z*mapA*(1.-smoothstep(5.,30.,max(clock-stamp.w,0.)));
      if(c<.015)discard;
      gl_FragColor=vec4(.009,.013,.019,c);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`});
  const mesh=new T.InstancedMesh(g,material,limit);mesh.name="weather/tyre-prints";mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);
  let index=0,area=false,havePrev=false;const start=performance.now();
  const previous=[new T.Vector3(),new T.Vector3()],current=[new T.Vector3(),new T.Vector3()],stamp=new T.Object3D(),phase=[0,0];
  return(r:Race,active:boolean)=>{
    if(!active||area!==r.parking){index=mesh.count=0;havePrev=false;area=r.parking;phase[0]=phase[1]=0;}
    mesh.position.z=r.parking?0:r.distance;u.clock.value=(performance.now()-start)*.001;
    if(!active||r.magnitude<2||(!r.handbrake&&Math.abs(r.slip)<.19)){havePrev=false;return;}
    const c=Math.cos(r.yaw),s=Math.sin(r.yaw);
    for(let i=0;i<2;i++){
      const side=i===0?-.79:.79;
      current[i].set(r.x+side*c-1.48*s,.019,-r.distance+side*s+1.48*c);
    }
    const dist=previous[0].distanceTo(current[0]);
    if(havePrev&&dist<.17)return;
    const load=T.MathUtils.clamp((r.handbrake?.30:.12)+Math.abs(r.slip)*.60,.15,.65);
    if(havePrev&&dist<4)for(let i=0;i<2;i++){
      const from=previous[i],to=current[i],length=from.distanceTo(to);stamp.position.lerpVectors(from,to,.5);
      stamp.rotation.y=Math.atan2(to.x-from.x,to.z-from.z);
      stamp.scale.set(.221+load*.033,1,length+.013);stamp.updateMatrix();
      mesh.setMatrixAt(index,stamp.matrix);stamps.setXYZW(index,phase[i],length,load,u.clock.value);
      phase[i]=(phase[i]+length/.32)%1;
      index=(index+1)%limit;mesh.count=Math.min(limit,mesh.count+1);
      mesh.instanceMatrix.needsUpdate=true;stamps.needsUpdate=true;
    }
    havePrev=true;previous[0].copy(current[0]);previous[1].copy(current[1]);
  };
}
