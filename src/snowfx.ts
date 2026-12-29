import * as T from "three";
type Finish=T.MeshStandardMaterial|T.MeshPhongMaterial;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));

// Cold parked surfaces fill steadily; slipstream strips exposed powder but
// leaves settled snow. Continuous in dt and never resets during camera changes.
export function snowStep(level:number,dt:number,speed:number,exposed:boolean){
  const wind=clamp(Math.abs(speed)/52),target=exposed?1-.57*wind:0;
  const rate=exposed?.026+.018*wind:.029;
  return clamp(target+(level-target)*Math.exp(-Math.max(0,dt)*rate));
}

// Three-channel periodic texture: coherent drifts, tiny grains and crystalline
// cell boundaries. A single tiny shared GPU resource, no per-car canvas upload.
const size=192;
function hash(x:number,y:number){
  let n=(Math.imul(x,1597334677)^Math.imul(y,3812015801))|0;
  n=Math.imul(n^(n>>>16),2246822519);return ((n^(n>>>13))>>>0)/4294967295;
}
const wrap=(v:number,m:number)=>(v%m+m)%m;
function noise(x:number,y:number,m:number) {
  const a=Math.floor(x), b=Math.floor(y), i=x-a,j=y-b, u=i*i*(3-2*i),v=j*j*(3-2*j);
  const r=(dx:number,dy:number)=>hash(wrap(a+dx,m),wrap(b+dy,m));
  return (r(0,0)*(1-u)+r(1,0)*u)*(1-v)+(r(0,1)*(1-u)+r(1,1)*u)*v;
}
let cached:T.DataTexture|undefined;
export function frostNoise() {
  if(cached)return cached;
  const bytes=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,xx=u*22,yy=v*22,a=Math.floor(xx),b=Math.floor(yy);
    let first=Infinity,second=Infinity;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const gx=a+dx,gy=b+dy,hx=wrap(gx,22),hy=wrap(gy,22);
      const dist=Math.hypot(gx+.15+.7*hash(hx,hy)-xx,gy+.15+.7*hash(hy+61,hx+33)-yy);
      if(dist<first){second=first;first=dist;}else if(dist<second)second=dist;
    }
    const r=noise(u*7,v*7,7)*.69+noise(u*16,v*16,16)*.31;
    const grain=noise(u*61,v*61,61);
    const facets=clamp(1-(second-first)*5)*(.36+.64*noise(u*44,v*44,44));
    const z=(y*size+x)*4;bytes[z]=r*255;bytes[z+1]=grain*255;bytes[z+2]=facets*255;bytes[z+3]=255;
  }
  const tex=new T.DataTexture(bytes,size,size);tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;
  tex.needsUpdate=true;cached=tex;return tex;
}

const shaderHeader=`
varying vec3 fxObjectP,fxUpNormal;
uniform float fxSnow,fxWarm;
uniform sampler2D fxIce;
`;
export function coat(mat:Finish,frame:T.Matrix4,uniform:{value:number},glass:boolean,warm={value:0}) {
  const normal=new T.Matrix3().getNormalMatrix(frame);
  const cheap=mat instanceof T.MeshPhongMaterial;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fxSnow=uniform;shader.uniforms.fxWarm=warm;shader.uniforms.fxFrame={value:frame};shader.uniforms.fxNormal={value:normal};
    shader.uniforms.fxIce={value:frostNoise()};
    shader.vertexShader='uniform mat4 fxFrame; uniform mat3 fxNormal; varying vec3 fxObjectP,fxUpNormal;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      fxObjectP=(fxFrame*vec4(transformed,1.)).xyz;fxUpNormal=normalize(fxNormal*normal);`);
    shader.fragmentShader=shaderHeader+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float snowMask=0.; float snowDepthField=0.;float meltWater=0.;float roadFilm=0.;
      if(fxSnow>.002){
        vec2 topUV=fxObjectP.xz*vec2(.43,.31);
        vec3 grains=texture2D(fxIce,topUV).rgb;
        float edgeNoise=.72*grains.r+.28*grains.g;
        ${glass?`
          // Prefer frozen seals and bottom corners, not a fogged central windshield.
          vec3 ice=texture2D(fxIce,vec2(fxObjectP.x+fxObjectP.z*.6,fxObjectP.y)*2.1).rgb;
          float side=abs(normalize(fxUpNormal).x);
          float seal=max(smoothstep(.62,.92,abs(fxObjectP.x))*(1.-side),(1.-smoothstep(.77,.92,fxObjectP.y)));
          seal=max(seal,smoothstep(1.30,1.50,fxObjectP.y)*.94);
          seal=max(seal,side*max(smoothstep(1.0,1.65,abs(fxObjectP.z))*.9,smoothstep(1.30,1.5,fxObjectP.y)));
          // A curved, overlapping clearing on the front glass, not a rectangular UI vignette.
          float forwardGlass=smoothstep(.25,.78,fxObjectP.z)*(1.-smoothstep(.60,.9,side));
          vec2 pane=vec2(fxObjectP.x,(fxObjectP.y-.85)*1.24);
          float arcA=length((pane-vec2(.31,-.13))*vec2(.93,1.14));
          float arcB=length((pane-vec2(-.42,-.15))*vec2(.94,1.12));
          float swept=(1.-smoothstep(.65,.72,min(arcA,arcB)))*forwardGlass;
          float q=fxSnow*(.18+.82*seal)+ice.r*.24;
          q-=swept*(.13+.22*fxWarm);
          // Condensed beads at the boundary of the cleared strip; never grey the centre.
          float lip=forwardGlass*(1.-smoothstep(.006,.026,abs(min(arcA,arcB)-.716)))*fxSnow;
          q+=lip*.095;
          snowMask=smoothstep(.38,.64,q)*(ice.b*.35+.65)*smoothstep(.03,.26,fxSnow);
          snowMask*=mix(.18,1.,smoothstep(.20,.75,seal));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.71,.81)*(.85+.15*ice.g),snowMask*.78);
          diffuseColor.a=mix(diffuseColor.a,.94,snowMask*.88);
        `:`
          // Snow bridges contiguous, upward-facing panels and is thin on
          // rolling/sloped edges. Upper paint whitens into a matte coating.
          // Smoothed vertex normals round off a vertical bumper; that alone
          // isn't a load-bearing shelf. Use the actual car-space triangle's
          // slope AND its interpolated normal. Never blanket the rear fascia.
          vec3 slope=cross(dFdx(fxObjectP),dFdy(fxObjectP));
          vec3 smoothN=normalize(fxUpNormal);
          float surfaceUp=smoothN.y;
          if(dot(slope,slope)>1e-14)
            surfaceUp=min(surfaceUp,(normalize(slope)*sign(dot(slope,smoothN))).y);
          float up=smoothstep(.42,.86,surfaceUp);
          float high=max(smoothstep(.70,.94,fxObjectP.y),.37*
            smoothstep(.49,.70,fxObjectP.y)*smoothstep(.46,.79,grains.r));
          // Shelter banks powder along the cowl; airflow combs it into long,
          // interrupted ridges. A running engine thins the middle of the bonnet.
          vec3 packed=texture2D(fxIce,fxObjectP.xz*vec2(1.75,.28)+vec2(.33,.51)).rgb;
          float cowl=exp(-abs(fxObjectP.z-.93)*9.)*.13;
          float thaw=smoothstep(.78,1.51,fxObjectP.z)*(1.-smoothstep(.35,.76,abs(fxObjectP.x)))*fxWarm;
          float q=fxSnow*up*high*(.90+cowl-.52*thaw)+edgeNoise*.32+packed.r*.16;

          // Longitudinal drainage ribbons leave isolated islands behind a
          // warm bonnet, while the sheltered deck / roof stays deeper. Reuse
          // the existing three noise channels; no extra texture reads.
          float channel=pow(1.-abs(2.*packed.r-1.),3.)*(.60+.40*grains.g);
          q-=thaw*.14*channel;
          snowMask=smoothstep(.46,.625,q)*smoothstep(.002,.15,fxSnow)*up*high;
          float margin=1.-smoothstep(.025,.115,abs(q-.51));
          meltWater=smoothstep(.12,.48,fxSnow)*up*high*(1.-snowMask)*
            clamp(.27*margin+thaw*(.24+.68*channel),0.,1.);
          float lowerPanel=smoothstep(.15,.37,fxObjectP.y)*(1.-smoothstep(.51,.69,fxObjectP.y));
          float sides=smoothstep(.31,.78,abs(fxUpNormal.x));
          float slop=lowerPanel*sides*(1.-smoothstep(.20,1.15,abs(abs(fxObjectP.z)-1.38)));
          // Side spray is driven by the wheel; rear film uses rear-facing
          // world-sized UVs instead of copying one stripe across the bumper.
          float rear=smoothstep(.34,.83,-smoothN.z)*(1.-smoothstep(.66,.93,fxObjectP.y));
          vec2 gritUv=vec2(mix(fxObjectP.z,fxObjectP.x,smoothstep(.2,.8,abs(smoothN.z)))*1.95,fxObjectP.y*4.4);
          vec3 grit=texture2D(fxIce,gritUv).rgb;
          float splash=exp(-pow((abs(fxObjectP.z)-1.12-.43*fxObjectP.y)/.32,2.))*sides;
          float specks=smoothstep(.48,.68,grit.r*.75+grit.g*.25);
          float salt=smoothstep(.28,.92,fxSnow*(edgeNoise*.74+.66*specks)*1.52)*
            max(max(slop*.21,splash*(1.-smoothstep(.42,.82,fxObjectP.y))*.29),rear*specks*.18);
          // A thin dark film of wet road dust, increasing towards wheel height,
          // breaks grazing highlights without painting a silver bumper stripe.
          roadFilm=max(rear*.78,slop*.55)*(.42+.58*grit.r)*smoothstep(.004,.25,fxSnow);
          roadFilm*=1.-snowMask;
          // Blue-grey thin ice is visible between denser, warmer white ridges.
          float depth=smoothstep(.50,.91,q);
          vec3 powder=mix(vec3(.13,.19,.23),vec3(.86,.91,.94),depth)*(.86+.14*packed.g);
          powder+=vec3(.05,.052,.045)*smoothstep(.67,.84,packed.g)*depth;
          diffuseColor.rgb*=1.-.18*meltWater;
          diffuseColor.rgb=mix(diffuseColor.rgb,powder,snowMask);
          diffuseColor.rgb*=1.-roadFilm*.11;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.145,.132),salt);
          snowDepthField=snowMask*(.0028*packed.g+.0017*grains.g+.0011*packed.r);
          snowMask=max(snowMask,salt);
        `}
      }`);
    if(!glass){
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        // Real geometric lighting response of fine settled snow. View-space
        // derivative of the metre-height field, no detached white decal.
        if(fxSnow>.015){
          vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
          vec3 r1=cross(dy,normal),r2=cross(normal,dx);
          float det=dot(dx,r1);
          vec2 dh=vec2(dFdx(snowDepthField),dFdy(snowDepthField));
          vec3 bump=sign(det)*(dh.x*r1+dh.y*r2);
          if(abs(det)>1e-10)normal=normalize(abs(det)*normal-bump*.57);
        }
      `);
      if(cheap)shader.fragmentShader=shader.fragmentShader.replace('#include <specularmap_fragment>',`#include <specularmap_fragment>
        specularStrength*=(1.+.38*meltWater)*mix(1.,.11,snowMask)*(1.-roadFilm*.83);`);
      else{
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(mix(mix(roughnessFactor,max(.085,roughnessFactor*.55),meltWater),.61,roadFilm),.86,snowMask);`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
          metalnessFactor*=1.-snowMask;`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat*=1.-snowMask;
            material.clearcoatRoughness=mix(mix(material.clearcoatRoughness,.085,meltWater),.40,roadFilm);
          #endif
        `);
      }
    }
  };
  mat.customProgramCacheKey=()=>`carfx/${glass?'seal-ice4':'powder7'}${cheap?'/phong':''}`;
  mat.needsUpdate=true;
}

export function windshieldFrost(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{level:{value:0},iceTex:{value:frostNoise()}},
    vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 coord;uniform float level;uniform sampler2D iceTex;
      void main(){
        vec2 u=coord;
        vec3 ice=texture2D(iceTex,u*vec2(1.1,.7)).rgb;
        vec3 fine=texture2D(iceTex,u*vec2(2.3,1.6)).rgb;
        vec2 e=min(u,1.-u);

        // Jagged, thin crystalline gasket along the side and bottom. The centre
        // (and useful driving view) never becomes a grey translucent overlay.
        float width=.006+level*(.055+.062*ice.r+.030*fine.g);
        float sides=(1.-smoothstep(width*.25,width,e.x))*(1.-smoothstep(.60,.91,u.y));
        float sill=(1.-smoothstep(width*.28,width*.86,u.y));
        float cover=max(sides,sill);
        // No floating top edge on a first-person camera that sits underneath
        // the roof, where the windscreen seal is normally out of sight.
        float crystals=smoothstep(.23,.71,ice.b+.4*fine.b);
        float opacity=cover*level*(.16+.45*crystals+.32*ice.g);
        gl_FragColor=vec4(mix(vec3(.48,.65,.79),vec3(.84,.92,.98),crystals),opacity);
        #include <colorspace_fragment>
      }`
  });
}
