import * as T from "three";

/** A shared, world-locked volume rather than an overlay on the windscreen. */
export function lightSnow(parent:T.Object3D, software:boolean, seed:number, highway:boolean) {
  const count=software?1350:3250, values=new Float32Array(count*3);
  for(let i=0;i<values.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;values[i]=seed/4294967296;
  }
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.BufferAttribute(values,3));
  const shelterSize=new T.Vector3(14,12.15,4.25);
  const shelter=new T.Vector4(10000,10000,0,1);
  const streetLamps=Array.from({length:4},()=>new T.Vector4(10000,10000,1,0));
  const u={streetLamps:{value:streetLamps},clock:{value:0},origin:{value:0},px:{value:1},height:{value:600},
    motion:{value:1},speed:{value:0},shelter:{value:shelter},shelterSize:{value:shelterSize}};
  const mat=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
    defines: highway?{HIGHWAY_WEATHER:1}:{},
    vertexShader:`
    uniform float clock,origin,px,height,motion,speed;
    uniform vec4 shelter,streetLamps[4];uniform vec3 shelterSize;
    varying float alpha,core,warm;varying vec2 blur;
    void main() {
      float r=fract(position.x*437.), s=fract(position.y*571.);
      // Separate submillimetre far grains and sparse near clumps. Smoothly
      // advected gusts (no high-frequency noise or camera-space white static).
      float fall=.43+.53*r+.23*s, phase=position.z*6.28;
      float drift=.23*sin(clock*.47+phase)+.12*sin(clock*.19+position.y*14.);
      vec3 p=vec3(position.x*48.+clock*(.21+.18*r)+drift,
         mod(position.y*13.-clock*fall,13.),
         position.z*92.+origin+.19*sin(clock*.41+phase));
      p.x=cameraPosition.x+mod(p.x-cameraPosition.x+24.,48.)-24.;
      p.z=cameraPosition.z+mod(p.z-cameraPosition.z+46.,92.)-46.;
      vec2 q=vec2(p.x,p.z-origin)-shelter.xy;
      #ifdef HIGHWAY_WEATHER
        bool inside=(p.x>21.92&&p.x<30.1&&abs(p.z-shelter.y)<4.24&&p.y<3.84);
      #else
        float l=dot(q,shelter.zw), w=dot(q,vec2(-shelter.w,shelter.z));
        bool inside=(l>0.&&l<shelterSize.x&&abs(w)<shelterSize.y&&p.y<shelterSize.z);
      #endif
      vec4 mv=viewMatrix*vec4(p,1.);float depth=-mv.z;
      alpha=0.;warm=0.;core=.1;blur=vec2(0.);
      if(inside||cameraPosition.y<-.065||depth<1.6||depth>72.){
        gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
      }
      gl_Position=projectionMatrix*mv;
      float focal=height*.5*projectionMatrix[1][1];
      float cluster=step(.876,s);
      float raw=(.009+.016*r*r+cluster*.017)*focal/depth;
      float diameter=clamp(raw,.72*px,2.65*px);
      vec3 v=(viewMatrix*vec4(.28,-fall,speed,0.)).xyz;
      vec2 t=focal*(v.xy*depth+mv.xy*v.z)/(depth*depth)*.0085*motion;
      t*=min(1.,1.6*px/max(length(t),.01));
      gl_PointSize=clamp(diameter+length(t)+.55*px,1.,4.7*px);
      blur=vec2(t.x,-t.y)*.5/gl_PointSize;
      core=diameter*.50/gl_PointSize;
      float fade=smoothstep(1.6,3.8,depth)*(1.-smoothstep(29.,70.,depth));
      float near=1.-smoothstep(2.4,6.8,depth);
      float lamp=0.;
      #ifdef HIGHWAY_WEATHER
        float phaseLamp=(mod(p.z-origin+12.,24.)-12.)/5.5;
        float edgeLamp=(abs(p.x-.4)-5.8)/6.2;
        lamp=exp(-phaseLamp*phaseLamp-edgeLamp*edgeLamp);
      #else
        for(int i=0;i<4;i++){
          vec2 offset=p.xz-streetLamps[i].xy;
          float d=dot(offset,offset)/max(streetLamps[i].z*streetLamps[i].z,1.);
          lamp+=streetLamps[i].w*exp(-d*2.7);
        }
        lamp=min(lamp,1.);
      #endif
      warm=lamp*.29;
      alpha=(.25+.42*r*r)*fade*clamp(raw/(.70*px),.30,1.)*(.65+.35*lamp)*(1.-near*.38);
      core*=1.+near*.08;
    }`,
    fragmentShader:`
    varying float alpha,core,warm;varying vec2 blur;
    void main() {
      vec2 p=gl_PointCoord-.5;
      float d=length(p-blur*clamp(dot(p,blur)/max(dot(blur,blur),.0001),-1.,1.));
      float a=alpha*(1.-smoothstep(core*.20,max(core,.09),d));
      if(a<.009)discard;
      gl_FragColor=vec4(mix(vec3(.71,.81,.94),vec3(.99,.88,.68),warm),a);
    }`});
  const flakes=new T.Points(geo,mat);flakes.name="weather/light-snow";
  flakes.frustumCulled=false;flakes.renderOrder=10;parent.add(flakes);
  const media=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):undefined;
  return {shelter,shelterSize,setLamps(list:readonly T.Vector4[]){streetLamps.forEach((l,i)=>{if(list[i])l.copy(list[i]);else l.w=0;});}, update(dt:number,origin:number,speed:number){
    const reduced=!!media?.matches;
    geo.setDrawRange(0,reduced?Math.ceil(count*.26):count);
    u.clock.value+=Math.min(.10,Math.max(0,dt))*(reduced?.35:1);u.motion.value=reduced?0:1;
    u.origin.value=origin;u.speed.value=Math.abs(speed);
    u.px.value=Math.min(typeof devicePixelRatio==="number"?devicePixelRatio:1,software?1:1.55);
    u.height.value=(typeof innerHeight==="number"?innerHeight:600)*u.px.value;
  }};
}
