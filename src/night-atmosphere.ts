import * as T from "three";
import {type Chunk,type CityBuilding,type StreetLamp} from "./citygeometry.ts";

// Project the actual far city parcels into a tiny azimuth/elevation band. No
// new world geometry, scene pass, camera far distance or streamed chunks.
export const HORIZON_MIN=335,HORIZON_MAX=1690,HORIZON_ELEVATION=.19,HORIZON_BELOW=.015;
export type HorizonBlock={u:number;span:number;top:number;bottom:number;distance:number;variant:number};
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const smooth=(a:number,b:number,x:number)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const hash=(n:number)=>((Math.imul(n+137,1531727587)^(n>>>9))>>>0)/4294967295;

export function projectParcels(parcels:readonly CityBuilding[],x:number,z:number){
  const blocks:HorizonBlock[]=[];
  for(const p of parcels){
    const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz);
    if(d<HORIZON_MIN||d>HORIZON_MAX)continue;
    const cs=Math.cos(p.angle),sn=Math.sin(p.angle),nx=dz/d,nz=-dx/d;
    const width=Math.abs(nx*cs-nz*sn)*p.w+Math.abs(nx*sn+nz*cs)*p.d;
    // Keep the existing Moscow City parcels' stepped tower silhouettes.
    const extra=p.style===2&&Math.hypot(p.x+1075,p.z-65)<265?25+p.variant%23:Math.min(3.2,p.h*.11);
    const top=Math.atan2(p.h+extra,d),bottom=-Math.atan2(3.2,d);
    const u=((Math.atan2(dx,dz)/(2*Math.PI)+.5)%1+1)%1;
    const span=Math.atan2(width*.50,d)/Math.PI;
    blocks.push({u,span,top:clamp(top,0,HORIZON_ELEVATION),bottom,distance:d,variant:p.variant});
  }
  return blocks.sort((a,b)=>b.distance-a.distance);
}
export function cityHorizon(chunks:ReadonlyMap<string,Chunk>){
  const w=2048,h=112,c=document.createElement("canvas");c.width=w;c.height=h;
  const ctx=c.getContext("2d")!,texture=new T.CanvasTexture(c),towards=new T.Vector2(.72,-.37).normalize();
  texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.RepeatWrapping;
  texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  const parcels=[...chunks.values()].flatMap(q=>q.buildings);
  let prevX=Infinity,prevZ=Infinity;
  function update(x:number,z:number){
    if(Math.hypot(x-prevX,z-prevZ)<38)return false;
    prevX=x;prevZ=z;
    if(Math.hypot(x,z)>20)towards.set(-x,-z).normalize();
    const py=(e:number)=>h*(1-(e+HORIZON_BELOW)/(HORIZON_ELEVATION+HORIZON_BELOW));
    ctx.clearRect(0,0,w,h);
    for(const b of projectParcels(parcels,x,z)){
      const near=1-smooth(500,1690,b.distance),fade=smooth(335,420,b.distance)*(1-smooth(1450,1690,b.distance));
      if(fade<.018)continue;
      const col=[27+hash(b.variant)*4-8*near,36+hash(b.variant+7)*4-10*near,51+hash(b.variant+11)*4-12*near].map(Math.round);
      const width=Math.max(.6,w*b.span),top=py(b.top),base=py(b.bottom);
      for(const wrap of [-w,0,w]){
        const left=w*b.u-width*.5+wrap;
        if(left+width<0||left>=w)continue;
        ctx.globalAlpha=fade*(.49+.42*near);ctx.fillStyle="rgb("+col.join(",")+")";
        ctx.fillRect(left,top,width,base-top+.5);
        // Haze suppresses individual window glints as distance increases.
        const rowGap=clamp(3.3/b.distance/(HORIZON_ELEVATION+HORIZON_BELOW)*h,1.15,5.6);
        const colGap=clamp(3.5/b.distance/(2*Math.PI)*w,1,3.8);
        if(width>1.8&&rowGap>1.3){
          ctx.globalAlpha=fade*near*.47;ctx.fillStyle=b.variant%3===0?"#887a68":"#977a57";
          for(let row=1,yy=top+rowGap;yy<base-.8;yy+=rowGap,row++)for(let n=0,xx=left+colGap*.50;xx<left+width-.45;xx+=colGap,n++){
            if(hash(b.variant*173+row*41+n*89)>.79)ctx.fillRect(xx,yy,Math.min(.85,colGap*.38),Math.min(1.05,rowGap*.34));
          }
        }
      }
    }
    ctx.globalAlpha=1;texture.needsUpdate=true;return true;
  }
  return {texture,towards,update};
}

// Two consecutive actual fixture stations, assigned by parity. One light
// remains still when crossing a station; the distant one fades out before
// reappearing ahead, preventing a visible lighting teleport.
export function highwayStations(distance:number){
  const k=Math.floor(distance/24),slots=[0,1].map(i=>{
    const station=((k%2+2)%2===i?k:k+1)*24;
    return {station,fade:1-smooth(12,24,Math.abs(distance-station))};
  });
  return slots;
}

export type LampMood={hex:number;power:number;r:number;g:number;b:number};
// Stable fixture families rather than random colors per frame.
export function lampMood(l:Pick<StreetLamp,"tipX"|"tipZ"|"radius">):LampMood{
  const area=(Math.floor(l.tipX/176)*37+Math.floor(l.tipZ/176)*79)|0;
  const newer=hash(area*191+5)>.54;
  const power=.91+hash(Math.round(l.tipX*11+l.tipZ*17))*.22;
  return newer?{hex:0xd9e8fc,power,r:.86,g:.98,b:1.13}:{hex:0xffc48d,power,r:1.25,g:.83,b:.48};
}

// Six-source local irradiance for the existing baked-material city. Facade
// lighting lives at vertices on real wall panes; terrain responds per pixel.
export function practicalLight(software=false){
  const count=software?4:6;
  const lamps=Array.from({length:count},()=>new T.Vector4(10000,10000,1,0));
  const colors=Array.from({length:count},()=>new T.Vector3(1,1,1));
  function update(selected:readonly StreetLamp[],origin:number){
    for(let i=0;i<count;i++){
      const l=selected[i];if(!l){lamps[i].w=0;continue;}
      const m=lampMood(l);lamps[i].set(l.tipX,l.tipZ+origin,l.radius,m.power);
      colors[i].set(m.r,m.g,m.b);
    }
  }
  const header=`uniform vec4 practicalLamps[${count}];uniform vec3 practicalColors[${count}];
    vec3 streetWash(vec3 point){
      vec3 sum=vec3(0.);
      for(int i=0;i<${count};i++){
        vec2 delta=point.xz-practicalLamps[i].xy;
        float r=max(1.,practicalLamps[i].z),distance2=dot(delta,delta)/(r*r);
        float vertical=1./(1.+pow(abs(point.y-7.5)*.123,2.));
        float region=1.-smoothstep(.17,1.76,distance2);
        sum+=practicalLamps[i].w*practicalColors[i]*region*region*vertical/(1.+distance2*1.6);
      }
      return min(sum,vec3(1.32));
    }`;
  function install(material:T.MeshBasicMaterial,terrain=false){
    const old=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.onBeforeCompile=function(shader,renderer){
      old.call(this,shader,renderer);
      shader.uniforms.practicalLamps={value:lamps};shader.uniforms.practicalColors={value:colors};
      if(terrain){
        shader.vertexShader='varying vec3 practicalWorld;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\npracticalWorld=(modelMatrix*vec4(transformed,1.)).xyz;");
        shader.fragmentShader=header+'\nvarying vec3 practicalWorld;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
          vec3 practical=streetWash(practicalWorld);
          diffuseColor.rgb=diffuseColor.rgb*(vec3(.85)+practical*.66)+practical*vec3(.0070,.0080,.0095);`);
      }else{
        shader.vertexShader=header+'\nvarying vec3 practicalWash;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\npracticalWash=streetWash((modelMatrix*vec4(transformed,1.)).xyz);");
        shader.fragmentShader='varying vec3 practicalWash;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
          float wall=1.-smoothstep(.16,.42,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)));
          diffuseColor.rgb*=vec3(1.)+practicalWash*(.12+.76*wall);
          diffuseColor.rgb+=practicalWash*wall*vec3(.0045,.0055,.0067);`);
      }
    };
    material.customProgramCacheKey=()=>key+'/practical-street-v1/'+(terrain?'ground':'wall');
    material.needsUpdate=true;
  }
  return {lamps,colors,update,install};
}
