import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

// A clipped second camera captures the actual scene below the contact plane.
export function pavement(map: T.Texture, parking = false, software = false) {
  const plane = new Reflector(
    new T.PlaneGeometry(parking ? 68 : 16, parking ? 74 : 320),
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
    void main(){
      projected=textureMatrix*vec4(position,1.);
      point=(modelMatrix*vec4(position,1.)).xyz;
      coord=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
        fragmentShader: `
    uniform sampler2D tDiffuse, surface;
    uniform vec4 car;
    uniform float offset,lot;
    varying vec4 projected;
    varying vec3 point;
    varying vec2 coord;
    void main(){
      vec2 uv=lot>.5 ? coord*vec2(4.,4.) : vec2(coord.x,coord.y*20.+offset/16.);
      vec3 base=texture2D(surface,uv).rgb;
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
      float gloss=clamp(.17+dist*.011+noise.r*1.5,.15,.57)*(1.-smoothstep(.15,.55,base.r));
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
  plane.position.z = parking ? -11 : -140;
  const u = (plane.material as T.ShaderMaterial).uniforms;
  u.surface = { value: map };
  u.car = { value: new T.Vector4() };
  u.offset = { value: 0 };
  u.lot = { value: Number(parking) };
  return {
    plane,
    update(x: number, z: number, yaw: number, offset: number, on: boolean) {
      u.car.value.set(x, z, yaw, Number(on));
      u.offset.value = offset % 48;
    },
  };
}
