// Camera response, static lighting probes, headlamp optics and display budget.
// No screen-space filters, realtime probe render, network request or new frame pass.
import * as T from 'three';
import { RenderBudget, qualityKey, readQuality, type Quality } from './graphics-quality.ts';

export function setupDisplay(renderer:T.WebGLRenderer){
  // Three r180's custom tone mapper is the public CustomToneMapping hook.
  // Leave the entire night toe alone. Only highlights roll off, preserving
  // signs, plate whites and the red channel of tail lamps instead of clipping.
  const key='vec3 CustomToneMapping( vec3 color ) { return color; }';
  if(T.ShaderChunk.tonemapping_pars_fragment.includes(key)){
    T.ShaderChunk.tonemapping_pars_fragment=T.ShaderChunk.tonemapping_pars_fragment.replace(key,`
      vec3 CustomToneMapping(vec3 color){
        color=max(vec3(0.),color*toneMappingExposure);
        float peak=max(color.r,max(color.g,color.b));
        if(peak<=.66)return color;
        float knee=1.-.34*.34/(peak-.32);
        return mix(color*(knee/peak),vec3(knee),.13*(1.-1./(1.+peak-knee)));
      }`);
  }
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.CustomToneMapping;renderer.toneMappingExposure=1.06;
}
export function cameraResponse(root:T.Object3D){
  // Standard/Phong materials already run the final output chunks. Authored
  // shaders need exactly one shoulder as well, including road/sky/backplate.
  root.traverse(o=>{
    if(!(o instanceof T.Mesh||o instanceof T.Points))return;
    const materials=Array.isArray(o.material)?o.material:[o.material];
    for(const m of materials)if(m instanceof T.ShaderMaterial && m.toneMapped &&
      m.fragmentShader.includes('#include <colorspace_fragment>')&&!m.fragmentShader.includes('#include <tonemapping_fragment>')){
      m.fragmentShader=m.fragmentShader.replace('#include <colorspace_fragment>',
        '#include <tonemapping_fragment>\n#include <colorspace_fragment>');
      m.needsUpdate=true;
    }
  });
}

const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const band=(x:number,lo:number,hi:number,feather:number)=>clamp((x-lo)/feather)*clamp((hi-x)/feather);
// Directional colour, generated once in sRGB bytes from linear radiance. Six
// tiny power-of-two faces. A painted surface catches a recognisable break in
// a roof strip / a row of amber road lights when you orbit it, not white noise.
function makeProbe(indoors:boolean){
  const n=128,faces:HTMLCanvasElement[]=[];
  const toByte=(a:number)=>255*T.ColorManagement.fromWorkingColorSpace(_color.setRGB(clamp(a),0,0),T.SRGBColorSpace).r;
  const _color=new T.Color();
  // Exact sRGB transfer, tabled to avoid hundreds of thousands of pow calls.
  const lut=Array.from({length:1025},(_,i)=>Math.round(toByte(i/1024)));
  const enc=(a:number)=>lut[Math.round(clamp(a)*1024)];
  for(let f=0;f<6;f++){
    const c=document.createElement('canvas');c.width=c.height=n;const cx=c.getContext('2d')!,im=cx.createImageData(n,n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const u=(i+.5)*2/n-1,v=(j+.5)*2/n-1;
      const X=f===0?1:f===1?-1:f===2||f===3?u:f===4?u:-u;
      const Y=f===2?1:f===3?-1:-v;
      const Z=f===0?-u:f===1?u:f===2?v:f===3?-v:f===4?1:-1;
      const k=1/Math.hypot(X,Y,Z),y=Y*k,az=Math.atan2(X,Z),side=Math.sin(az*.5+.4);
      let r:number,g:number,b:number;
      if(indoors){
        const roof=clamp(y*.8+.23);
        const box=band(y,.28,.62,.035)*band(Math.cos(az-.24),.03,.96,.045);
        const sideStrip=band(y,.11,.235,.026)*Math.pow(Math.max(0,Math.cos(az-2.42)),4);
        const strip=band(y,-.015,.057,.024)*clamp((Math.cos(az*6+.15)+.85)*8);
        const warm=band(y,.07,.29,.05)*clamp((Math.cos(az+2.0)-.51)*4);
        r=.014+roof*.074+box*.80+strip*.60+warm*.53+sideStrip*.58;
        g=.018+roof*.085+box*.88+strip*.73+warm*.34+sideStrip*.74;
        b=.026+roof*.108+box*.94+strip*.80+warm*.18+sideStrip*.83;
      }else{
        const skyline=.045+.037*Math.sin(az*13)+.021*Math.sin(az*29);
        const sky=clamp((y-skyline)*12);
        const haze=Math.exp(-Math.abs(y-.03)*6);
        const lights=band(y,-.025,.075,.025)*Math.pow(Math.max(0,Math.cos(az*15+side)),18);
        const overhead=band(y,.22,.285,.032)*Math.pow(Math.max(0,Math.cos(az*6-1)),9);
        const moon=clamp((X*.19*k+Y*.49*k-Z*.85*k-.80)*5);
        r=.008+sky*(.027+haze*.042)+lights*.80+overhead*.58+moon*.08;
        g=.012+sky*(.045+haze*.05)+lights*.43+overhead*.49+moon*.12;
        b=.021+sky*(.095+haze*.046)+lights*.20+overhead*.38+moon*.18;
      }
      const p=4*(j*n+i);im.data[p]=enc(r);im.data[p+1]=enc(g);im.data[p+2]=enc(b);im.data[p+3]=255;
    }
    cx.putImageData(im,0,0);faces.push(c);
  }
  const tex=new T.CubeTexture(faces);tex.name=indoors?'Studio stripboxes':'Winter city lights';
  tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;return tex;
}

export function paintProbes(scene:T.Scene,software:boolean){
  const studio=makeProbe(true),street=makeProbe(false);
  let current=studio;
  const finishes=new Set<T.MeshPhongMaterial>();
  function collect(root:T.Object3D){
    if(!software)return;
    root.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const m=o.material;
      if(!(m instanceof T.MeshPhongMaterial)||finishes.has(m))return;
      const glass=/bmwcar_glass1|^Window$/i.test(m.name);
      const paint=/body1|hood1|bodykit1|^Paint$/i.test(m.name);
      const optical=m.name==='OpticalMirror'||m.name==='OpticalRearMirror'||m.userData.opticalMask===true;
      if(!glass&&!paint&&!optical)return;
      finishes.add(m);
      m.envMap=current;m.combine=optical?T.MixOperation:T.AddOperation;m.reflectivity=optical?.9:glass?.42:.42;
      // Preserve authored snow, wear and turn signals. Specular strength is
      // already reduced on snow; grazing angle adds coat at the shoulder.
      if(optical){m.needsUpdate=true;return;}
      const prev=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.onBeforeCompile=function(s,r){prev.call(this,s,r);
        s.fragmentShader=s.fragmentShader.replace('#include <envmap_fragment>',`
          specularStrength*=.19+.81*pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
          #include <envmap_fragment>`);
      };
      m.customProgramCacheKey=()=>key+'/finish-probe-v1';m.needsUpdate=true;
    });
  }
  function select(indoors:boolean){
    current=indoors?studio:street;
    if(!software)scene.environment=current;
    for(const m of finishes)if(m.envMap!==current)m.envMap=current;
  }
  select(true);return {collect,select};
}
export function headlampOptics(){
  const rig=new T.Group();
  // The headlamp's cutoff is an intensity mask, not a billboard. Surfaces
  // outside its wedge stay dark; no white "fog blobs" in front of the bumper.
  const n=32,b=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)*2/n-1,y=(j+.5)*2/n-1;
    const cutoff=.11+.115*clamp((x+.10)*3.1);
    const below=clamp((cutoff-y)*14+.5);
    const hotspot=Math.exp(-4.2*(x+.10)*(x+.10)-17*(y+.17)*(y+.17));
    const a=clamp((.36+.64*hotspot)*below*(1.-.42*x*x)+.018);
    const p=(j*n+i)*4;b[p]=b[p+1]=b[p+2]=Math.round(255*a);b[p+3]=255;
  }
  const cookie=new T.DataTexture(b,n,n,T.RGBAFormat);
  cookie.name='Dipped beam cutoff';cookie.magFilter=cookie.minFilter=T.LinearFilter;cookie.needsUpdate=true;
  for(const s of [-1,1]){
    const lamp=new T.SpotLight(0xfff4e4,420,53,.43,.48,1.5);
    lamp.position.set(s*.65,.69,2.1);lamp.target.position.set(s*1.25,.04,21);
    lamp.map=cookie;lamp.castShadow=false;rig.add(lamp,lamp.target);
  }
  return rig;
}
export function makeBudget(software:boolean){
  let mode:Quality='auto';try{mode=readQuality(localStorage.getItem(qualityKey));}catch{/* private mode */}
  return new RenderBudget(mode,software);
}
export function mountBudget(budget:RenderBudget,onChange:()=>void){
  const p=document.getElementById('road-panel');if(!p)return;
  const field=document.createElement('fieldset');field.id='graphics-quality';
  const legend=document.createElement('legend');legend.textContent='Качество графики';
  const row=document.createElement('div');row.style.cssText='display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px';
  const labels=[['auto','Авто','Подстраивать разрешение под частоту кадров'],['eco','Эконом','Низкое разрешение для слабого компьютера'],['clear','Чётко','Больше деталей, выше нагрузка']] as const;
  const sync=()=>row.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.quality===budget.mode)));
  for(const [id,title,hint] of labels){
    const b=document.createElement('button');b.type='button';b.dataset.quality=id;b.textContent=title;b.title=hint;
    b.onclick=()=>{budget.select(id);try{localStorage.setItem(qualityKey,id);}catch{/* optional */}sync();onChange();};row.append(b);
  }
  field.append(legend,row);p.append(field);sync();
}

// The screens/dash diffusely bounce a little light into the lower cabin. Use
// the authored driver's interior materials, not ambient lights leaking
// outside the roof. Captures/paused cockpit use the same exposure as driving.
export function cabinExposure(car:T.Object3D){
  const amount={value:0},materials=new Set<T.Material>();
  car.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(materials.has(m)||!(m instanceof T.MeshStandardMaterial||m instanceof T.MeshPhongMaterial))continue;
      let fallback=false,p:T.Object3D|null=o;
      while(p&&p!==car){if(p.name==='Driver cockpit')fallback=true;p=p.parent;}
      if(!fallback&&!/^(bmwcar_interior1|CabinCloth|Trim|CivicSteering)$/.test(m.name))continue;
      materials.add(m);
      const prior=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.onBeforeCompile=function(s,r){
        prior.call(this,s,r);
        s.uniforms.cabinBounce=amount;s.fragmentShader='uniform float cabinBounce;\n'+s.fragmentShader;
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
          // A small neutral reflected instrument-panel source. Apply it only
          // close to the eye; the main windscreen's road exposure never lifts.
          if(cabinBounce>.001){
            float d=dot(vViewPosition,vViewPosition);
            float fade=(1.-smoothstep(.8,2.4,d))/(1.+d*.9);
            float l=.30+.70*max(0.,dot(normal,normalize(vec3(-.25,.78,.42))));
            outgoingLight+=cabinBounce*fade*l*(diffuseColor.rgb*vec3(.37,.44,.53)+vec3(.004,.005,.006));
          }
          #include <opaque_fragment>`);
      };
      m.customProgramCacheKey=()=>key+'/cabin-bounce-v2';m.needsUpdate=true;
    }
  });
  return {set(inside:boolean){amount.value=inside?1:0;}};
}
