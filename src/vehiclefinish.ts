// Surface work stays on the authored triangles. There are no normal-decal shells,
// reflection probes per car, extra lights, or render targets.
import * as T from 'three';
export type Finish=T.MeshStandardMaterial|T.MeshPhongMaterial;
export const isBodyPaint=(s:string)=>/body1|hood1|bodykit1|^Paint$/i.test(s);
const glass=(s:string)=>s==='bmwcar_glass1'||s==='Window';
const lens=(s:string)=>/^(glass_light|red_glass|Head|Tail|HeadRibs|SignalLeft|SignalRight|Indicator|Lens)$/.test(s);

// Copy baked GLTF normals/texcoord sets, occlusion and emissive maps in the authored
// model. Only hero bodywork gets a second GGX lobe; traffic stays standard PBR.
export function finishVehicleSurface(old:T.MeshStandardMaterial,cheap:boolean,hero=true):Finish {
  const name=old.name,paint=isBodyPaint(name),rubber=/Tyre/i.test(name),metal=/Alloy|Chrome|bmwRim/.test(name);
  if(cheap){
    const p=new T.MeshPhongMaterial({map:old.map,color:old.color,emissive:old.emissive,emissiveMap:old.emissiveMap,
      emissiveIntensity:old.emissiveIntensity,transparent:old.transparent,opacity:old.opacity,side:old.side,
      vertexColors:old.vertexColors,alphaTest:old.alphaTest,depthWrite:old.depthWrite,depthTest:old.depthTest,
      // Preserve the driver's upholstery and native tyre tread in the lightweight renderer.
      normalMap:hero&&(rubber||name==='bmwcar_interior1')?old.normalMap:null,
      normalScale:old.normalScale,shininess:paint?82:glass(name)?96:metal?44:lens(name)?67:rubber?11:14,
      specular:paint?0x8e9ba8:glass(name)?0xa6b8c2:metal?0xa9b4b8:lens(name)?0x939fa6:rubber?0x363a3c:0x353b3c});
    p.name=name;
    return p;
  }
  let m=old.clone();
  if(paint){
    if(hero&&!(m instanceof T.MeshPhysicalMaterial)){
      const p=new T.MeshPhysicalMaterial();T.MeshStandardMaterial.prototype.copy.call(p,old);m=p;
    }
    m.metalness=.46;m.roughness=hero?.31:.265;
    if(m instanceof T.MeshPhysicalMaterial){m.clearcoat=1;m.clearcoatRoughness=.135;m.ior=1.5;}
  }else if(glass(name)){
    m.metalness=.04;m.roughness=.105;
    // Keep baked tints and alpha, not costly recursive transmission on tiny vehicle panes.
    if(m instanceof T.MeshPhysicalMaterial){m.transmission=0;m.ior=1.51;m.specularIntensity=.9;}
  }else if(rubber){m.metalness=0;m.roughness=.84;}
  else if(name==='Alloy'){m.metalness=.8;m.roughness=.33;}
  else if(name==='Chrome'){m.metalness=.94;m.roughness=.19;}
  else if(name==='CivicSteering'||name==='Trim'){m.metalness=.025;m.roughness=.58;}
  else if(name==='CabinCloth'){m.metalness=0;m.roughness=.94;}
  else if(lens(name)){m.roughness=.17;if(m instanceof T.MeshPhysicalMaterial){m.transmission=0;m.clearcoat=.62;m.clearcoatRoughness=.12;}}
  return m;
}

// The original 330i GLB bakes an immutable '0' into its shared diffuse AND
// emissive interior atlas. Resample *only* its original numeric readout. The
// native map, bezels, units, fonts elsewhere, instruments and cockpit all stay.
// The texture is mirrored left/right in the author's UVs (not flipY WebGL).
let digits:T.CanvasTexture|undefined;
function numerals(){
  if(digits||typeof document==='undefined')return digits;
  const c=document.createElement('canvas');c.width=512;c.height=64;
  const p=c.getContext('2d');if(!p)return;
  p.fillStyle='#000';p.fillRect(0,0,c.width,c.height);p.fillStyle='#fff';
  p.textAlign='center';p.textBaseline='middle';p.font='400 55px Arial, sans-serif';
  for(let n=0;n<11;n++)p.fillText(n===10?'D':String(n),40*n+20,34,37);
  p.font='bold 22px Arial, sans-serif';p.fillText('READY',476,33,66);
  digits=new T.CanvasTexture(c);digits.minFilter=T.LinearFilter;digits.generateMipmaps=false;digits.flipY=false;
  return digits;
}
export function bmwCluster(mat:Finish,speed:{value:number},door:{value:number}){
  if(mat.name!=='bmwcar_interior1'||!mat.map)return;
  const tex=numerals();if(!tex)return;
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.nativeKmh=speed;shader.uniforms.doorOpen=door;shader.uniforms.nativeGlyphs={value:tex};
    shader.fragmentShader='uniform float nativeKmh,doorOpen; uniform sampler2D nativeGlyphs;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 px=fract(vMapUv)*1024.;
      float nativeInk=-1.;vec2 pickBg=vec2(0.);
      if(px.x>510.&&px.x<559.&&px.y>51.5&&px.y<75.2){
        float count=nativeKmh>=100.?3.:nativeKmh>=10.?2.:1.;
        float gx=(534.7-px.x)/13.9+count*.5,gy=(px.y-51.5)/23.7;
        float slot=floor(gx);
        nativeInk=0.;
        if(slot>=0.&&slot<count){
          float divisor=slot<count-2.?100.:slot<count-1.?10.:1.;
          float digit=mod(floor(nativeKmh/divisor),10.);
          nativeInk=texture2D(nativeGlyphs,vec2((digit+fract(gx))*40./512.,gy)).r;
        }
        bool bakedZero=abs(px.x-534.7)<7.8&&abs(px.y-64.)<10.6;
        if(!bakedZero&&nativeInk<.005)nativeInk=-1.;else pickBg=vec2(.020,0.);
      }else if(nativeKmh>.5&&px.x>529.8&&px.x<539.5&&px.y>93.4&&px.y<102.3){
        vec2 gp=vec2((539.5-px.x)/9.7,(px.y-93.4)/8.9);
        nativeInk=texture2D(nativeGlyphs,vec2((10.+gp.x)*40./512.,gp.y)).r;
        pickBg=vec2(.015,0.);
      }else if(doorOpen<.5&&px.x>452.9&&px.x<487.8&&px.y>95.8&&px.y<103.6){
        vec2 sp=vec2((487.8-px.x)/34.9,(px.y-95.8)/7.8);
        nativeInk=texture2D(nativeGlyphs,vec2((442.+sp.x*68.)/512.,.26+sp.y*.5)).r;
        pickBg=vec2(0.,-.0034);
      }
      if(nativeInk>=0.){
        // Recreate only covered pixels from adjacent native atlas material.
        // Leave the original gauge's gradient and topology around the digits.
        vec3 base=texture2D(map,vMapUv+pickBg).rgb;
        if(doorOpen<.5&&px.x<490.)base=vec3(.012,.024,.055);
        diffuseColor.rgb=mix(base,vec3(.52,.56,.58),nativeInk);
      }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(nativeInk>=0.){
        vec3 back=vec3(0.);
        #ifdef USE_EMISSIVEMAP
          back=emissive*texture2D(emissiveMap,vEmissiveMapUv+pickBg).rgb;
          if(doorOpen<.5&&px.x<490.)back=vec3(.005,.010,.025);
        #endif
        totalEmissiveRadiance=mix(back,vec3(.96,1.00,1.02),nativeInk);
      }`);
  };
  mat.customProgramCacheKey=()=>key+'/330i-native-digit';mat.needsUpdate=true;
}

let plates:T.CanvasTexture|undefined;
// A whole traffic pool uses one 512x256 atlas. No labels above cars or random
// strings generated each frame: each paint slot has its persistent plate.
function plateAtlas(){
  if(plates||typeof document==='undefined')return plates;
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const p=c.getContext('2d');if(!p)return;
  const letters='АВЕКМНОРСТУХ';
  for(let i=0;i<16;i++){
    const x=(i%2)*256,y=Math.floor(i/2)*32;
    p.fillStyle='#262928';p.fillRect(x,y,256,32);p.fillStyle='#d5dad6';p.fillRect(x+2,y+2,252,28);
    p.fillStyle='#202326';p.textBaseline='middle';p.textAlign='center';p.font='bold 27px monospace';
    p.fillText(letters[i%12]+(113+i*43)+letters[(i+2)%12]+letters[(i+6)%12],x+99,y+17,179);
    p.fillRect(x+192,y+2,2,28);p.font='bold 15px monospace';p.fillText(i%3?'77':'97',x+224,y+11);
    p.font='bold 8px monospace';p.fillText('RUS',x+215,y+24);
    for(const [j,color] of ['#fbfbf7','#3158a7','#b44d4e'].entries()){p.fillStyle=color;p.fillRect(x+229,y+20+j*2,13,2);}
  }
  plates=new T.CanvasTexture(c);plates.flipY=false;plates.colorSpace=T.SRGBColorSpace;
  plates.minFilter=T.LinearMipmapLinearFilter;plates.anisotropy=2;return plates;
}
export function roadPlate(mat:Finish,slot:number){
  const tex=plateAtlas();if(!tex)return;
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.registrationPlate={value:tex};shader.uniforms.plateCell={value:new T.Vector2(slot%2,Math.floor(slot%16/2))};
    shader.vertexShader='varying vec3 plateSurface;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nplateSurface=position;');
    shader.fragmentShader='varying vec3 plateSurface;uniform sampler2D registrationPlate;uniform vec2 plateCell;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 puv=clamp(vec2(.5-plateSurface.x/.477,.5-(plateSurface.y-.583)/.108),vec2(.003,.012),vec2(.997,.988));
      vec3 reg=texture2D(registrationPlate,(puv+plateCell)/vec2(2.,8.)).rgb;diffuseColor.rgb=reg;`);
  };mat.customProgramCacheKey=()=>key+'/road-registration';mat.needsUpdate=true;
}

// Only the untextured original EG needs this: subtle moulded dash grain and
// alternating cloth yarns anchored in model space, optically averaged at distance.
export function civicUpholstery(mat:Finish,cloth:boolean){
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,r){
    prior.call(this,shader,r);
    shader.vertexShader='varying vec3 trimSurface;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntrimSurface=position;');
    shader.fragmentShader='varying vec3 trimSurface;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 tp=vec2(trimSurface.x+trimSurface.z*.29,trimSurface.y+trimSurface.z*.68)*${cloth?'408.':'623.'};
      vec2 detailFade=1.-smoothstep(vec2(.15),vec2(.85),fwidth(tp));
      float warp=sin(tp.x*6.28),weft=sin(tp.y*6.28+warp*.56);
      diffuseColor.rgb*=1.+(${cloth?'.085':'.036'}*warp*detailFade.x+${cloth?'.085':'.027'}*weft*detailFade.y);`);
  };mat.customProgramCacheKey=()=>key+'/eg-upholstery'+(cloth?'w':'g');mat.needsUpdate=true;
}

// Secondary cars have no glass atlas. Frit edge and the heated rear screen
// are embedded in their original curved glass, not extra transparent passes.
export function roadWindow(mat:Finish,frame:T.Matrix4){
  const before=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,r){
    before.call(this,shader,r);
    shader.uniforms.paneSpace={value:frame};
    shader.vertexShader='uniform mat4 paneSpace; varying vec3 paneAt;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npaneAt=(paneSpace*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 paneAt;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float rearPane=(1.-smoothstep(-.82,-.67,paneAt.z))*(1.-smoothstep(.59,.76,abs(paneAt.x)))*smoothstep(.97,1.05,paneAt.y);
      // Filter the narrow conductive tracks out smoothly as their spacing
      // shrinks below a pixel. They are only visible close behind traffic.
      float lines=paneAt.y*20.,footprint=fwidth(lines);
      float wire=(1.-smoothstep(.009,.025+min(.19,footprint),abs(fract(lines+.5)-.5)))*
         (1.-smoothstep(.12,.58,footprint))*(.022/(.022+min(.19,footprint)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.125,.061),rearPane*wire*.63);
      float pillar=smoothstep(.58,.69,abs(paneAt.x))*(1.-smoothstep(.704,.79,abs(paneAt.x)));
      diffuseColor.rgb*=1.-rearPane*pillar*.27;`);
  };mat.customProgramCacheKey=()=>key+'/rear-heated-glass';mat.needsUpdate=true;
}
