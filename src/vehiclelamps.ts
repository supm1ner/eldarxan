import * as T from 'three';
type Finish=T.MeshStandardMaterial|T.MeshPhongMaterial;
// A running LED guide stays distinct from a stop lamp; approach beams retain
// their cool-white signature after filmic compression and atmospheric extinction.
// Shared by the authored NPC mesh materials and both runtime controllers.
export const TRAFFIC_LAMPS = Object.freeze({head:1.75,tail:.94,stop:3.5,turn:2.7});
// These amber segments are shaded directly on the original BMW lamp surfaces.
// No billboard, box, offset glowing plane, or effect outside the model.
export function bmwSignalSurface(mat:Finish,frame:T.Matrix4,lights:{value:T.Vector2},tail:boolean){
 const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.uniforms.lensFrame={value:frame};
   shader.uniforms.lensTurn=lights;
   shader.vertexShader='uniform mat4 lensFrame; varying vec3 lensPosition;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlensPosition=(lensFrame*vec4(transformed,1.)).xyz;');
   shader.fragmentShader='uniform vec2 lensTurn; varying vec3 lensPosition;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     float lensOn=lensPosition.x>0.?lensTurn.x:lensTurn.y;
     float lensMask=smoothstep(.53,.67,abs(lensPosition.x))*smoothstep(1.82,2.15,${tail?'-lensPosition.z':'lensPosition.z'});
     lensMask*=smoothstep(.45,.61,lensPosition.y)*(1.-smoothstep(.94,1.07,lensPosition.y))*lensOn;
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.98,.31,.012),lensMask);
   `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(1.6,.36,.004),lensMask);');
 };
 mat.customProgramCacheKey=()=>key+'/bmw-turn/'+(tail?'tail':'head');
 mat.needsUpdate=true;
}

// The original Civic has all amber lenses merged into one authored material.
// Use car-space left/right position to flash that exact surface, not new meshes.
export function civicSignalSurface(mat:Finish,frame:T.Matrix4,lights:{value:T.Vector2}){
  const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(shader,renderer){
    prior.call(this,shader,renderer);
    shader.uniforms.civicLensFrame={value:frame};
    shader.uniforms.civicLensTurn=lights;
    shader.vertexShader='uniform mat4 civicLensFrame; varying float civicLensX;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncivicLensX=(civicLensFrame*vec4(transformed,1.)).x;');
    shader.fragmentShader='uniform vec2 civicLensTurn; varying float civicLensX;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float civicSignal=civicLensX>0.?civicLensTurn.x:civicLensTurn.y;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.98,.31,.012),civicSignal);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.65,.35,.003)*civicSignal;');
  };
  mat.emissiveIntensity=0;
  mat.customProgramCacheKey=()=>key+'/civic-turn';
  mat.needsUpdate=true;
}

// Fluted moulding and a segmented reflector on the *existing* untextured
// lamp faces. At highway distances fwidth averages the optics to a solid
// warm/cool signature instead of blinking pixels. Never used on the BMW atlas.
const etched=new WeakSet<T.Material>();
export function lensOptics(mat:Finish){
 if(etched.has(mat)||! /^(Head|Tail|Indicator|SignalLeft|SignalRight|Lens)$/.test(mat.name))return;
 etched.add(mat);
 const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey();
 mat.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.vertexShader='varying vec3 opticPoint;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nopticPoint=position;');
   shader.fragmentShader='varying vec3 opticPoint;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     vec2 cell=vec2(opticPoint.x*73.+opticPoint.z*11.,opticPoint.y*88.);
     vec2 closeDetail=1.-smoothstep(vec2(.18),vec2(.72),fwidth(cell));
     float fluting=sin(cell.x*6.283)*closeDetail.x;
     float coil=cos((cell.y+.14*fluting)*6.283)*closeDetail.y;
     float opticLight=.83+.11*fluting+.06*coil;
     diffuseColor.rgb*=opticLight;
   `);
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=opticLight;');
 };
 mat.customProgramCacheKey=()=>key+'/moulded-optic';mat.needsUpdate=true;
}

// The original emission atlas covers both front and rear light guides. Their
// actual car-space positions determine whether a brake or headlight is active.
export function bmwLuminaire(mat:Finish,frame:T.Matrix4,channels:{value:T.Vector3}){
 const prior=mat.onBeforeCompile,key=mat.customProgramCacheKey(),name=mat.name,emitter=name==='bmwcar_emissive1',tail=name==='red_glass';
 mat.onBeforeCompile=function(shader,renderer){
   prior.call(this,shader,renderer);
   shader.uniforms.unitLampFrame={value:frame};shader.uniforms.lampChannels=channels;
   shader.vertexShader='uniform mat4 unitLampFrame; varying vec3 lampP;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlampP=(unitLampFrame*vec4(transformed,1.)).xyz;');
   shader.fragmentShader='varying vec3 lampP; uniform vec3 lampChannels;\n'+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       float isNose=step(0.,lampP.z);
       ${emitter?`
         float running=lampChannels.x*1.12+.065;
         float braking=lampChannels.y*2.5+lampChannels.x*1.15+.035;
         vec3 authored=diffuseColor.rgb;
         vec3 warmLight=vec3(1.,.90,.73)*max(authored.r,max(authored.g,authored.b));
         vec3 rearLight=mix(vec3(authored.r,authored.g*.33,authored.b*.25),vec3(max(authored.r,.17),authored.g*.11,authored.b*.075),lampChannels.y*.7);
         totalEmissiveRadiance=mix(rearLight*braking,warmLight*running,isNose);
       `:tail?`
         float stopGlow=lampChannels.y*.25+lampChannels.x*.115;
         totalEmissiveRadiance=vec3(.75,.018,.012)*stopGlow;
       `:`totalEmissiveRadiance=vec3(.075,.070,.056)*lampChannels.x*.075;`}
   `);
 };
 mat.customProgramCacheKey=()=>key+'/330i-lamp/'+name;mat.needsUpdate=true;
}
