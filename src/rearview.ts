// The optical centre mirror receives an actual streamed-world view in Clear
// mode. Auto/Eco use the same static finish probes with no extra render.
// A single small cached rear camera omits car/contact decals and does not
// recurse into existing highway planar reflection(s).
import * as T from 'three';
type MirrorMeta={center:readonly number[];extent:readonly number[]};
type ReflectivePlane=T.Object3D&{isReflector?:boolean};
export function rearView(scene:T.Scene,car:T.Object3D){
  const target=new T.WebGLRenderTarget(288,104,{depthBuffer:true,stencilBuffer:false});
  target.texture.name='Optical rearview';
  target.texture.generateMipmaps=false;target.texture.minFilter=T.LinearFilter;
  const camera=new T.PerspectiveCamera(42,288/104,.16,220);
  const position=new T.Vector3(),forward=new T.Vector3(),aim=new T.Vector3();
  const active={value:0},texture={value:target.texture};
  let receivers=0,last=-Infinity,previous=false,refreshes=0,failed=false;
  const mirrors=new Set<ReflectivePlane>();
  function collect(root:T.Object3D){
    const materials=new Set<T.Material>();
    root.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(materials.has(m))continue;materials.add(m);
        const data=m.userData.opticalRear as MirrorMeta|undefined;
        if(!data||data.center.length<2||data.extent.length<2||data.extent[0]<=0||data.extent[1]<=0)continue;
        const center=new T.Vector2(data.center[0],data.center[1]),extent=new T.Vector2(data.extent[0],data.extent[1]);
        const before=m.onBeforeCompile,key=m.customProgramCacheKey();receivers++;
        m.onBeforeCompile=function(s:T.WebGLProgramParametersWithUniforms,r:T.WebGLRenderer){
          before.call(this,s,r);
          if(!s.fragmentShader.includes("opticRearMask")||!s.vertexShader.includes("opticsLocal"))return;
          s.uniforms.rearViewTexture=texture;s.uniforms.rearViewActive=active;
          s.uniforms.rearViewCenter={value:center};s.uniforms.rearViewExtent={value:extent};
          s.fragmentShader=`uniform sampler2D rearViewTexture;
            uniform float rearViewActive;
            uniform vec2 rearViewCenter,rearViewExtent;
          `+s.fragmentShader;
          // The source material's authored opticsLocal & opticRearMask
          // restrict this portal to the glass, preserving its bezel and shell.
          s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
            if(rearViewActive>.5 && opticRearMask>.001){
              vec2 rearUV=clamp((opticsLocal.xy-rearViewCenter)/rearViewExtent+.5,vec2(.004),vec2(.996));
              vec3 image=texture2D(rearViewTexture,rearUV).rgb;
              outgoingLight=mix(outgoingLight,image*.80+vec3(.001,.002,.003),opticRearMask*.93);
            }
            #include <opaque_fragment>`);
        };
        m.customProgramCacheKey=()=>key+'/rearview-glass-v1';m.needsUpdate=true;
      }
    });
  }
  function world(root:T.Object3D){
    root.traverse(o=>{if((o as ReflectivePlane).isReflector)mirrors.add(o as ReflectivePlane)});
  }
  function update(renderer:T.WebGLRenderer,show:boolean,now:number,van=false){
    show=show&&receivers>0&&!failed;
    if(!show){active.value=0;previous=false;return;}
    if(previous&&now-last<250)return;
    const dest=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const yaw=car.rotation.y;
    forward.set(-Math.sin(yaw),0,-Math.cos(yaw));
    // Keep scene origin rebasing intact; put the auxiliary camera just
    // outside the rear glass. Its local digital image is horizontally
    // mapped onto the real mirror geometry, not an overlay in HUD space.
    position.copy(car.position).addScaledVector(forward,van?2.4:2.05);position.y=van?1.82:1.45;
    camera.position.copy(position);aim.copy(position).addScaledVector(forward,35);aim.y-=.50;
    camera.lookAt(aim);
    const oldVisibility=car.visible;
    const callbacks=[...mirrors].map(m=>({m,callback:m.onBeforeRender}));
    try{
      active.value=0;car.visible=false;
      for(const {m} of callbacks)m.onBeforeRender=()=>{};
      renderer.setRenderTarget(target);renderer.render(scene,camera);
      active.value=1;last=now;previous=true;refreshes++;
    }catch(error){active.value=0;previous=false;failed=true;console.warn("Rearview reflection unavailable",error);}
    finally {
      renderer.setRenderTarget(dest,face,mip);car.visible=oldVisibility;
      for(const {m,callback} of callbacks)m.onBeforeRender=callback;
    }
  }
  return {collect,world,update,get count(){return receivers;},get frames(){return refreshes;}};
}
