import * as T from "three";
import { roadRightAt, driveRightAt } from "./route.ts";
import { Reflector } from "three/addons/objects/Reflector.js";

// A clipped second camera captures the actual scene below the contact plane.
export function pavement(map: T.Texture, parking = false, software = false) {
  // Keep both horizons paved. Vertices are sampled at immutable 4 m stations
  // and reused as the origin moves; even a sudden reverse/photo turn is safe.
  const half = 360, step = 4;
  const geometry = new T.PlaneGeometry(parking ? 68 : 28, parking ? 74 : half*2, 1, parking ? 1 : half*2/step);
  const laneEdge = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count*2), 2);
  geometry.setAttribute("laneEdge", laneEdge);
  if (!parking) {
    laneEdge.setUsage(T.DynamicDrawUsage);
    (geometry.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
    geometry.boundingSphere = new T.Sphere(new T.Vector3(6,0,0), half+2);
  }
  const plane = new Reflector(
    geometry,
    {
      textureWidth: software ? 224 : 640,
      textureHeight: software ? 126 : 360,
      multisample: 0,
      clipBias: 0.0001,
      shader: {
        uniforms: {
          tDiffuse: { value: null },
          textureMatrix: { value: null },
          color: { value: null },
        },
        vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 projected;
    varying vec3 point;
    varying vec2 coord;
    varying vec2 section;
    attribute vec2 laneEdge;
    void main(){
      projected=textureMatrix*vec4(position,1.);
      point=(modelMatrix*vec4(position,1.)).xyz;
      coord=uv;
      section=laneEdge;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
        fragmentShader: `
    uniform sampler2D tDiffuse, surface;
    uniform vec4 car;
    uniform float offset,lot;
    varying vec4 projected;
    varying vec3 point;
    varying vec2 coord;
    varying vec2 section;
    void main(){
      vec2 uv=lot>.5 ? coord*vec2(4.,4.) : vec2((point.x+8.)/4.,(offset-point.z)/16.);
      vec3 base=texture2D(surface,uv).rgb;
      float slush=0.;
      if(lot<.5) {
        float x=point.x, fade=max(.025,fwidth(x)*.8);
        float division=abs(mod(x+2.,4.)-2.);
        float cycle=mod(offset-point.z,12.);
        float dash=smoothstep(0.,.32,cycle)*(1.-smoothstep(4.,4.32,cycle));
        float stripe=(1.-smoothstep(.055,.055+fade,division))*dash;
        stripe*=smoothstep(-7.7,-7.3,x)*(1.-smoothstep(section.x-.62,section.x-.2,x));
        float left=1.-smoothstep(.065,.065+fade,abs(x+7.82));
        float edge=1.-smoothstep(.065,.065+fade,abs(x-(section.x-.18)));
        float apron=smoothstep(.15,.7,section.y-section.x);
        float outer=1.-smoothstep(.075,.075+fade,abs(x-(section.y-.1)));
        float nearShoulder=min(x+8.,section.y-x);
        float crust=(1.-smoothstep(.08,1.10,nearShoulder))*smoothstep(.02,.08,nearShoulder);
        float packed=texture2D(surface,vec2((point.x+point.z*.108)*.31,(offset-point.z)*.095)).g;
        slush=max(crust*.88,smoothstep(.027,.061,packed)*crust*.32);
        slush=max(slush,smoothstep(section.x,section.x+.32,x)*.25);
        base=mix(base,vec3(.19,.23,.29)*(.82+.36*packed),slush*.91);
        base=mix(base,vec3(.095,.108,.132),smoothstep(section.x-.05,section.x+.15,x)*.18);
        base=mix(base,vec3(.66,.69,.64),max(stripe,edge*mix(1.,dash,apron))*.86);
        base=mix(base,vec3(.92,.62,.29),max(left,outer*apron)*.82);
      }
      vec2 noise=vec2(texture2D(surface,uv*vec2(.21,1.4)).r,texture2D(surface,uv.yx*vec2(.33,1.7)).b);
      vec2 screen=projected.xy/projected.w;
      screen+=clamp(noise-vec2(.03,.065),-.06,.06)*vec2(.052,.15);
      vec3 mirror=texture2D(tDiffuse,screen).rgb*.4;
      for(int i=1;i<=3;i++){
        vec2 delta=vec2(.0009,.0038)*float(i);
        mirror+=.1*(texture2D(tDiffuse,screen+delta).rgb+texture2D(tDiffuse,screen-delta).rgb);
      }
      vec2 p=point.xz;
      vec2 d=p-car.xy;
      float ahead=dot(d,vec2(sin(car.z),-cos(car.z)))-1.9;
      float side=dot(d,vec2(cos(car.z),sin(car.z)));
      float beam=exp(-pow(abs(side)/(1.+max(0.,ahead)*.225),2.))*smoothstep(0.,2.,ahead)*(1.-smoothstep(9.,37.,ahead));
      float pole=mod(p.y-offset+12.,24.)-12.;
      float pool=exp(-pole*pole*.024);
      vec3 lit=base*(vec3(.39,.55,.81)+pool*vec3(1.,.51,.19));
      lit+=beam*car.w*(vec3(.065,.098,.16)+base*1.6);
      float dist=length(cameraPosition-point);
      float gloss=clamp(.12+dist*.008+noise.r*.8,.11,.39)*(1.-smoothstep(.10,.42,base.r))*(1.-slush*.79);
      vec3 result=lit+mirror*gloss;
      gl_FragColor=vec4(mix(result,vec3(.021,.039,.096),1.-exp(-dist*dist*.000105)),1.);
      #include <colorspace_fragment>
    }`,
      },
    },
  );
  if (software) {
    const refresh = plane.onBeforeRender;
    let pass = 0;
    plane.onBeforeRender = function (...args) {
      if (pass++ % 3 === 0) refresh.apply(plane, args);
    };
  }
  plane.rotation.x = -Math.PI / 2;
  plane.position.z = parking ? -11 : 0;
  const u = (plane.material as T.ShaderMaterial).uniforms;
  u.surface = { value: map };
  u.car = { value: new T.Vector4() };
  u.offset = { value: 0 };
  u.lot = { value: Number(parking) };
  let station = Infinity;
  return {
    plane,
    update(x: number, z: number, yaw: number, offset: number, on: boolean) {
      if (!parking) {
        const base = Math.floor(offset / step) * step;
        plane.position.z = offset - base;
        if (base !== station) {
          station=base;
          const pos=geometry.attributes.position;
          for (let row=0; row<=half*2/step; row++) {
            const at=base+half-row*step, right=roadRightAt(at), shoulder=driveRightAt(at);
            pos.setX(row*2,-8); pos.setX(row*2+1,shoulder);
            laneEdge.setXY(row*2,right,shoulder); laneEdge.setXY(row*2+1,right,shoulder);
          }
          pos.needsUpdate=laneEdge.needsUpdate=true;
        }
      }
      u.car.value.set(x, z, yaw, Number(on));
      u.offset.value = offset % 48;
    },
  };
}
