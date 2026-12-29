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

// A finite luminaire is not a pinprick. Approximate the solid angle of the
// existing scene's lamps in the clear outer lacquer. Reflection directions are
// camera-dependent, light colors/positions come from Three and all intensities
// fall to zero with the lamp. No fake light pinned to the camera or new light.
export function enamelOptics(mat:Finish,pane:boolean){
  const before=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  // Only the native windshield had its transmissive material replaced with
  // a nearly opaque .85 tint. Keep its reversible cockpit opacity state, and
  // angle-correct the exterior without putting glass over the actual dash.
  const nativeTint=pane&&mat.name==='bmwcar_glass1';
  const nativeRearLacquer=mat instanceof T.MeshPhongMaterial&&
    /^(bmwcar_body1|bmwcar_bodykit1)$/.test(mat.name);
  mat.onBeforeCompile=function(sh,r){
    before.call(this,sh,r);
    if(nativeRearLacquer)sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      // Authored rear plate recess / lower painted fascia, not chrome. The
      // fallback's single Phong lobe has too much face-on white direct
      // specular here (the native GLB uses a .382 dielectric specular factor).
      // At grazing angles retain the lacquer highlight. Leave diffuse paint,
      // environment probe, metal trim, native maps and lamps alone.
      float rearRecess=smoothstep(2.07,2.155,-fxObjectP.z)*smoothstep(.48,.57,fxObjectP.y)*
        (1.-smoothstep(.875,.945,fxObjectP.y))*smoothstep(.35,.80,-normalize(fxUpNormal).z);
      float grazing=smoothstep(.18,.70,1.-abs(dot(normal,normalize(vViewPosition))));
      reflectedLight.directSpecular*=1.-rearRecess*(1.-grazing)*.72;
    `);
    sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeRay=normalize(vViewPosition);
      float mu=saturate(abs(dot(eyeRay,normal)));
      float coatEdge=1.-mu;coatEdge*=coatEdge;
      ${nativeTint?'diffuseColor.a*=mix(mix(.43,.88,coatEdge),1.,snowMask);':''}
      #if NUM_POINT_LIGHTS > 0
        // Model a short horizontally mounted luminous strip; find its closest
        // point to the reflected sightline, not a dot on the bodywork. GPU
        // constant loop count; leave distant, transparent or snow-covered pixels cheap.
        if(snowMask<.96&&length(vViewPosition)<49.){
          vec3 beam=reflect(-eyeRay,normal);
          vec3 axis=normalize(mat3(viewMatrix)*vec3(.89,0.,.455));
          vec3 crossAxis=axis-beam*dot(axis,beam);
          float axLen=max(.02,dot(crossAxis,crossAxis));
          for(int k=0;k<NUM_POINT_LIGHTS;k++){
            vec3 toLamp=pointLights[k].position+vViewPosition;
            float depth=dot(toLamp,beam);
            vec3 rayGap=toLamp-beam*depth;
            float t=clamp(-dot(rayGap,crossAxis)/axLen,-.48,.48);
            rayGap+=t*crossAxis;
            float dist2=max(3.,dot(toLamp,toLamp));
            float width=.11+.024*sqrt(dist2);
            float lobe=width*width/(width*width+dot(rayGap,rayGap));
            lobe*=lobe;
            float range=pointLights[k].distance>0.?1.-smoothstep(.72,1.,sqrt(dist2)/pointLights[k].distance):1.;
            float facing=saturate(dot(normal,toLamp)*inversesqrt(dist2));
            float weight=smoothstep(.03,1.,depth)*range*facing*(.034+.18*coatEdge);
            outgoingLight+=pointLights[k].color*(weight*lobe*(1.-snowMask)/dist2)*(1.-roadFilm*.82);
          }
        }
      #endif
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=>key+'/fixture-optics-v2'+(nativeTint?'g':nativeRearLacquer?'r':'p');mat.needsUpdate=true;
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

// Authored mirror faces are already present, sharing atlas/trim geometry.
// Mask their measured car-local surfaces; keep mesh identity and native UVs.
export type MirrorKind='bmw-side'|'bmw-rear'|'civic-side'|'civic-rear';
export const MIRROR_BOUNDS:Record<MirrorKind,readonly [number,number,number,number,number,number]>={
  'bmw-side':[.822,1.039,.992,1.116,.462,.640],
  'bmw-rear':[0,.126,1.197,1.264,.388,.427],
  'civic-side':[.845,.991,.945,1.021,.503,.543],
  'civic-rear':[0,.120,1.142,1.216,.016,.064]
};
export function nativeMirrorKind(name:string,bmw:boolean):MirrorKind|undefined{
  if(bmw)return name==='CarP_2'?'bmw-side':name==='bmwcar_interior1'?'bmw-rear':undefined;
  return name==='Chrome'?'civic-side':name==='Trim'?'civic-rear':undefined;
}
export function mirrorOptics(mat:Finish,frame:T.Matrix4,kind:MirrorKind){
  const [x0,x1,y0,y1,z0,z1]=MIRROR_BOUNDS[kind],rear=kind.endsWith('-rear'),whole=kind==='bmw-side';
  if(whole)mat.name='OpticalMirror';
  mat.userData.opticalMask=true;
  if(rear)mat.userData.opticalRear={kind,center:[0,(y0+y1)/2,(z0+z1)/2],extent:[2*x1,y1-y0]};
  if(whole){
    mat.color.set(0xb9c2c5);mat.map=null;
    if(mat instanceof T.MeshStandardMaterial){mat.metalnessMap=mat.roughnessMap=null;mat.metalness=1;mat.roughness=.08;}
    else{mat.shininess=120;mat.specular.set(0xa6b8bf);}
  }
  const old=mat.onBeforeCompile,key=mat.customProgramCacheKey(),normal=new T.Matrix3().getNormalMatrix(frame);
  mat.onBeforeCompile=function(shader,r){
    old.call(this,shader,r);
    shader.uniforms.opticsFrame={value:frame};shader.uniforms.opticsNormal={value:normal};
    shader.vertexShader='uniform mat4 opticsFrame; uniform mat3 opticsNormal; varying vec3 opticsLocal,opticsN;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nopticsLocal=(opticsFrame*vec4(transformed,1.)).xyz;opticsN=normalize(opticsNormal*normal);');
    shader.fragmentShader='varying vec3 opticsLocal,opticsN;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float opticMirrorMask=${whole?'1.':`step(${(x0-.001).toFixed(4)},abs(opticsLocal.x))*step(abs(opticsLocal.x),${(x1+.001).toFixed(4)})*
        step(${(y0-.001).toFixed(4)},opticsLocal.y)*step(opticsLocal.y,${(y1+.001).toFixed(4)})*
        step(${(z0-.001).toFixed(4)},opticsLocal.z)*step(opticsLocal.z,${(z1+.001).toFixed(4)})*
        smoothstep(.60,.82,-normalize(opticsN).z)`};
      ${rear?'float opticRearMask=opticMirrorMask;':'float opticRearMask=0.;'}
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.67,.70),opticMirrorMask); `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.065,opticMirrorMask);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,1.,opticMirrorMask);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_fragment>','specularStrength*=opticMirrorMask;\n#include <envmap_fragment>');
  };mat.customProgramCacheKey=()=>key+'/mirror/'+kind;mat.needsUpdate=true;
}

// Tread, narrow moulded sidewall rims and snow packed in existing grooves.
export function moldedTyre(mat:Finish,center:T.Vector3,radius:number,halfWidth:number,snow:{value:number},packed=false){
  const old=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,r){
    old.call(this,shader,r);
    shader.uniforms.tyreOrigin={value:center};shader.uniforms.tyreSize={value:new T.Vector2(radius,halfWidth)};shader.uniforms.tyreSnow=snow;
    shader.vertexShader='varying vec3 tyreP,tyreN;uniform vec3 tyreOrigin;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>\ntyreP=position${packed?'':'-tyreOrigin'};tyreN=normal;`);
    shader.fragmentShader='varying vec3 tyreP,tyreN;uniform vec3 tyreOrigin;uniform vec2 tyreSize;uniform float tyreSnow;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 localTread=${packed?'tyreP-vec3(sign(tyreP.x)*tyreOrigin.x,tyreSize.x,sign(tyreP.z)*1.45)':'tyreP'};
      float tr=length(localTread.yz)/max(.001,tyreSize.x);
      float sideAx=abs(localTread.x)/max(.001,tyreSize.y);
      float theta=atan(localTread.y,localTread.z);
      float turn=theta*16.87042397+fract(sideAx)*.38;
      float treadFilter=1.-smoothstep(.2,.8,fwidth(turn));
      float blocks=1.-smoothstep(.035,.12,abs(fract(turn+.5)-.5));
      float bands=1.-smoothstep(.027,.071,abs(fract(sideAx*2.7+.35)-.5));
      float shoulder=smoothstep(.86,.95,tr)*(1.-smoothstep(.81,1.06,sideAx))*smoothstep(.48,.82,1.-abs(normalize(tyreN).x));
      float ribs=(1.-smoothstep(.009,.019,abs(tr-.82))+.55*(1.-smoothstep(.007,.019,abs(tr-.90))))*smoothstep(.82,.99,sideAx);
      float cuts=clamp(.65*blocks+.78*bands,0.,1.)*shoulder*treadFilter;
      diffuseColor.rgb*=1.-.52*cuts;
      diffuseColor.rgb+=vec3(.006,.006,.005)*ribs;
      float packedSnow=tyreSnow*(.21+.53*cuts)*(1.-smoothstep(.87,.99,sideAx));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.21,.24,.25),clamp(packedSnow,0.,.52));`);
  };mat.customProgramCacheKey=()=>key+'/moulded-tyre/'+(packed?'packed':'hub');mat.needsUpdate=true;
}

// Fine material grain on authored BMW black leather; the display atlas, UVs,
// original normal maps and cabin geometry remain untouched.
export function nativeInteriorFinish(mat:Finish,frame:T.Matrix4){
 if(mat.name!=='bmwcar_interior1')return;
 const prev=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(shader,r){
   prev.call(this,shader,r);
   shader.uniforms.leatherFrame={value:frame};
   shader.vertexShader='uniform mat4 leatherFrame; varying vec3 leatherP;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nleatherP=(leatherFrame*vec4(transformed,1.)).xyz;');
   shader.fragmentShader='varying vec3 leatherP;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 atlasColor=diffuseColor.rgb;
      float blackLeather=(1.-smoothstep(.035,.14,max(atlasColor.r,max(atlasColor.g,atlasColor.b))))*
           (1.-smoothstep(.023,.055,max(abs(atlasColor.r-atlasColor.g),abs(atlasColor.g-atlasColor.b))));
      float nativeDevice=0.;
      #ifdef USE_MAP
      nativeDevice=1.-step(.145,fract(vMapUv).y);
      #endif
      vec2 yarn=vec2(leatherP.x+leatherP.z*.7,leatherP.y-leatherP.z*.4)*428.;
      vec2 gFilter=1.-smoothstep(vec2(.12),vec2(.6),fwidth(yarn));
      float seed=sin(yarn.x*6.283+sin(yarn.y*3.14)*.45)*gFilter.x;
      float pressed=sin(yarn.y*6.283+sin(yarn.x*3.14)*.25)*gFilter.y;
      float grainMask=blackLeather*(1.-nativeDevice);
      diffuseColor.rgb*=1.+grainMask*(.043*seed+.039*pressed);
   `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,max(.53,roughnessFactor),grainMask);');
 };
 mat.customProgramCacheKey=()=>key+'/soft-leather';mat.needsUpdate=true;
}
