import * as T from "three";
import {roadFinishGLSL} from "./road-finish.ts";
import { roadRightAt, driveRightAt } from "./route.ts";
import { Reflector } from "three/addons/objects/Reflector.js";

// A clipped second camera captures the actual scene below the contact plane.
export function pavement(map:T.Texture,parking=false,software=false, detail?:{normal:T.Texture;rough:T.Texture;condition:T.Texture}) {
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
    uniform sampler2D tDiffuse,surface,groundNormal,groundRough,conditionMap;
    uniform vec4 car;
    uniform float offset,lot,photo,conditionOffset;
    varying vec4 projected;
    varying vec3 point;
    varying vec2 coord;
    varying vec2 section;
    ${roadFinishGLSL}
    void main(){
      vec2 uv=photo>.5?vec2(point.x*.5,(offset-point.z)*.5):
        (lot>.5?coord*vec2(4.,4.):vec2((point.x+8.)/4.,(offset-point.z)/16.));
      vec3 base=texture2D(surface,uv).rgb;
      vec3 condition=photo>.5?texture2D(conditionMap,vec2(point.x,conditionOffset-point.z)*.03125).rgb:vec3(.5,0.,.5);
      float damp=smoothstep(.28,.75,condition.r);
      if(photo>.5){
        // The scan's original warm outdoor color is graded toward dark wet
        // neutral tarmac at night; preserve aggregate and genuine roughness.
        float luminance=dot(base,vec3(.2126,.7152,.0722));
        float coarse=dot(texture2D(surface,uv*.61).rgb,vec3(.2126,.7152,.0722));
        vec2 relief=texture2D(groundNormal,uv*.77).xy-.5;
        float detailLight=clamp(.92+(coarse-luminance)*4.6+dot(relief,vec2(.42,.36)),.56,1.36);
        base=mix(base,vec3(luminance)*vec3(.91,1.0,1.08),.95)*detailLight*.72*asphaltDiffuse(damp)*asphaltSeal(condition.g);
      }
      float slush=0.,paint=0.;
      float chips=photo>.5?.54+.46*smoothstep(.15,.77,condition.b+base.r*.80):1.;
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
        float rut=abs(abs(mod(x+8.,4.)-2.)-.78);
        float powder=(1.-smoothstep(.03,.32,abs(mod(x+8.,4.)-2.)))*.31;
        float compacted=powder*(.5+.5*texture2D(surface,uv*.2).r);
        base=mix(base,vec3(.12,.134,.153),max(compacted,clamp(.13-rut,0.,.13))*.63);
        paint=max(stripe,edge*mix(1.,dash,apron));
        base=mix(base,vec3(.56,.56,.51),paint*.87*chips);
        base=mix(base,vec3(.72,.45,.15),max(left,outer*apron)*.82*chips);
        paint=max(paint,max(left,outer*apron));
      }else if(photo>.5){
        // Clear parking rows, drawn at real bay scale on the scanned asphalt.
        float bay=abs(mod(point.x+1.35,2.7)-1.35);
        float marking=(1.-smoothstep(.045,.09,bay))*max(
          smoothstep(-38.,-37.8,point.z)*(1.-smoothstep(-31.2,-31.,point.z)),
          smoothstep(12.,12.2,point.z)*(1.-smoothstep(20.,20.2,point.z)));
        base=mix(base,vec3(.48,.51,.51),marking*.8*chips);paint=marking;
      }
      vec2 noise=vec2(texture2D(surface,uv*vec2(.21,1.4)).r,texture2D(surface,uv.yx*vec2(.33,1.7)).b);
      vec2 screen=projected.xy/projected.w;
      vec2 norm=texture2D(groundNormal,uv).xy-.5;
      if(photo>.5)screen+=norm*vec2(.006,.017);
      else screen+=clamp(noise-vec2(.03,.065),-.06,.06)*vec2(.052,.15);
      vec3 mirror=texture2D(tDiffuse,screen).rgb*.4;
      for(int i=1;i<=3;i++){
        vec2 delta=vec2(.0009,.0038)*float(i);
        mirror+=.1*(texture2D(tDiffuse,screen+delta).rgb+texture2D(tDiffuse,screen-delta).rgb);
      }
      vec2 p=point.xz;
      vec2 d=p-car.xy;
      float ahead=dot(d,vec2(sin(car.z),-cos(car.z)))-1.9;
      float side=dot(d,vec2(cos(car.z),sin(car.z)));
      // Two overlapped headlamp cones and a realistic low-light horizon.
      float reach=smoothstep(.15,2.0,ahead)*(1.-smoothstep(24.,65.,ahead));
      float beam=exp(-pow((abs(side)-.59)/(1.+max(0.,ahead)*.19),2.))*reach;
      beam*=1./(1.+max(ahead,0.)*.035);
      float pole=mod(p.y-offset+12.,24.)-12.;
      float transverse=lot>.5?abs(abs(p.x)-28.):abs(abs(p.x)-6.1);
      float pool=exp(-pole*pole*.025-transverse*transverse*.034);
      float centerPool=exp(-pole*pole*.022-transverse*transverse*.027)*.16;
      vec3 ambient=lot>.5?vec3(.26,.33,.43):vec3(.123,.176,.263);
      // Opposite physical lamps mix old warm sodium and neutral LED.
      vec3 lightColor=mix(vec3(1.34,.83,.45),vec3(.88,1.03,1.18),smoothstep(-2.,8.,p.x));
      vec3 lit=base*(ambient+(pool+centerPool)*lightColor);
      lit+=beam*car.w*(vec3(.028,.037,.049)+base*1.85+paint*vec3(.045,.052,.062));
      float dist=length(cameraPosition-point);
      float roughness=photo>.5?texture2D(groundRough,uv).r:.76;
      float broken=clamp(.30+.92*roughness+noise.y*.7,.30,.96);
      float grazing=1.-abs(normalize(cameraPosition-point).y);
      float gloss=(.028+.285*pow(grazing,3.))*(1.-slush*.83)*(1.-smoothstep(.14,.48,base.r))*broken;
      // Retroreflective paint stays matte away from light; close tire tracks
      // catch the real car/gantry reflection more strongly than salt and snow.
      gloss*=(1.-paint*.46)*mix(.70,1.25,damp);
            // Small ribbons of reflected fixtures stretch toward the eye in the
      // wetter tracks; keep the rest of the aggregate matte.
      vec2 groundView=normalize(cameraPosition.xz-point.xz+vec2(.00003,.00001));
      float grazingStreak=pow(max(0.,grazing),3.);
      float roughWet=clamp((1.-roughness)*.70+noise.y*.95,.10,.95)*(1.-slush*.80);
      float localGlint=pool*grazingStreak*roughWet*(.63+.8*damp)*(.035+.034*abs(groundView.y));
      vec3 result=lit+mirror*gloss*1.04+lightColor*localGlint;
      gl_FragColor=vec4(mix(result,vec3(.010,.015,.025),1.-exp(-dist*dist*.0000355)),1.);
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
  u.groundNormal={value:detail?.normal??map};u.groundRough={value:detail?.rough??map};u.photo={value:Number(!!detail)};
  u.conditionMap={value:detail?.condition??map};u.conditionOffset={value:0};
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
      u.conditionOffset.value = offset % 32;
    },
  };
}
