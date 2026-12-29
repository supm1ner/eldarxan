// Streamed road capsules use the same sampled centerline and widths as CityRace.
import * as T from "three";
import { type Chunk, type RoadSlice } from "./citygeometry.ts";
import { type CityPoint, type Landmark, CITY_MAP } from "./citymap.ts";
import { repeatTexture, type UrbanAssets } from "./urbanassets.ts";

export type Surface=0|1|2|3|4; // asphalt, white, yellow, pavers, frozen water
export class SurfaceBuilder{
  readonly vertices:number[]=[];readonly kinds:number[]=[];readonly laneCoords:number[]=[];
  axis:RoadSlice|undefined;
  private uv(p:CityPoint){
    const s=this.axis;if(!s){this.laneCoords.push(0,0,-1);return}
    const dx=p.x-s.a.x,dz=p.z-s.a.z;
    const along=s.s0+dx*s.ux+dz*s.uz;
    this.laneCoords.push(((dx*s.nx+dz*s.nz)+s.road.width*.5)/(s.road.width/s.road.lanes),along,Math.min(along,s.road.length-along)-s.road.width*.5);
  }
  tri(a:CityPoint,b:CityPoint,c:CityPoint,y:number,kind:Surface){
    this.vertices.push(a.x,y,a.z,b.x,y,b.z,c.x,y,c.z);this.kinds.push(kind,kind,kind);this.uv(a);this.uv(b);this.uv(c);
  }
  quad(a:CityPoint,b:CityPoint,c:CityPoint,d:CityPoint,y:number,kind:Surface){this.tri(a,b,c,y,kind);this.tri(a,c,d,y,kind);}
  disk(center:CityPoint,r:number,y:number,kind:Surface,n=20){
    for(let j=0;j<n;j++){
      const a=j*Math.PI*2/n,b=(j+1)*Math.PI*2/n;
      this.tri(center,{x:center.x+Math.cos(a)*r,z:center.z+Math.sin(a)*r},{x:center.x+Math.cos(b)*r,z:center.z+Math.sin(b)*r},y,kind);
    }
  }
  strip(a:CityPoint,b:CityPoint,nx:number,nz:number,half:number,y:number,kind:Surface,offset=0){
    const p=(v:CityPoint,f:number)=>({x:v.x+nx*(offset+f*half),z:v.z+nz*(offset+f*half)});
    this.quad(p(a,-1),p(b,-1),p(b,1),p(a,1),y,kind);
  }
  geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(this.vertices,3));
    g.setAttribute("laneCoords",new T.Float32BufferAttribute(this.laneCoords,3));g.setAttribute("surfaceKind",new T.Float32BufferAttribute(this.kinds,1));g.computeBoundingSphere();return g;
  }
}
function section(s:RoadSlice,t0:number,t1:number,b:SurfaceBuilder,half:number,offset:number,y:number,k:Surface){
  if(t1-t0<=1e-6)return;
  const p=(t:number)=>({x:s.a.x+s.ux*t,z:s.a.z+s.uz*t});
  b.strip(p(t0),p(t1),s.nx,s.nz,half,y,k,offset);
}
export function roadsInChunk(c:Chunk){
  const b=new SurfaceBuilder();
  for(const s of c.river){
    b.strip(s.a,s.b,s.nx,s.nz,CITY_MAP.river.width/2,-.018,4);b.disk(s.a,CITY_MAP.river.width/2,-.018,4,12);
  }
  for(const s of c.roads){
    b.axis=s;const r=s.road,h=r.width*.5;
    // A strip plus round joins matches the union of finite-width segment
    // capsules used by insideDrivable, even on turns/intersections.
    b.strip(s.a,s.b,s.nx,s.nz,h,.008,0);
    b.disk(s.a,h,.006,0,12);
    if(s.s0+s.length>=r.length-1e-5)b.disk(s.b,h,.006,0,12);
    const junction=Math.min(r.length*.28,Math.max(8,h+5));
    const lo=Math.max(0,junction-s.s0),hi=Math.min(s.length,r.length-junction-s.s0);
    if(hi<=lo)continue;
    const bridge=r.bridges.some(q=>Math.abs(s.s0+s.length*.5-q.offset)<q.length*.5);
    if(!bridge&&r.kind!=="access"){
      for(const side of [-1,1]){
        section(s,lo,hi,b,1.45,side*(h+1.5),.019,3);
        section(s,lo,hi,b,.07,side*(h-.21),.027,1);
      }
    }
    if(r.kind==="access")continue;
    const lane=r.width/r.lanes;
    for(let n=1;n<r.lanes;n++){
      const lateral=-h+n*lane,mid=n===r.lanes/2;
      if(mid){
        section(s,lo,hi,b,.066,lateral-.15,.03,1);
        section(s,lo,hi,b,.066,lateral+.15,.03,1);
      }else{
        for(let d=Math.floor((s.s0+lo)/12)*12;d<s.s0+hi;d+=12){
          const from=Math.max(lo,d-s.s0),to=Math.min(hi,d+4.35-s.s0);
          section(s,from,to,b,.07,lateral,.031,1);
        }
      }
    }
  }
  b.axis=undefined;
  for(const q of c.crossings){
    const P=(along:number,across:number)=>({x:q.point.x+q.axis.x*along+q.normal.x*across,z:q.point.z+q.axis.z*along+q.normal.z*across});
    // Raised only above the road paint; a full 3.4m zebra across the actual
    // carriageway. Separate stop line just before the inbound approach.
    for(let w=-q.half+.65;w<q.half-.8;w+=.88)
      b.quad(P(-1.7,w),P(1.7,w),P(1.7,w+.49),P(-1.7,w+.49),.045,1);
    b.quad(P(2.9,.13),P(3.2,.13),P(3.2,q.half-.4),P(2.9,q.half-.4),.038,1);
  }
  return b;
}
export function parkingSurface(p:Landmark){
  const b=new SurfaceBuilder(),P=p.parking,axis=P.direction,n={x:-axis.z,z:axis.x};
  const c=(across:number,along:number)=>({x:P.center.x+n.x*across+axis.x*along,z:P.center.z+n.z*across+axis.z*along});
  b.quad(P.corners[0],P.corners[1],P.corners[2],P.corners[3],.012,0);
  for(let offset=-P.halfWidth+3;offset<P.halfWidth-2;offset+=3.15){
   if(Math.abs(offset)<3.4)continue; // clear central approach route
   for(const side of [-1,1]){
    const near=side*(P.halfLength-7),far=side*(P.halfLength-.9);
    b.strip(c(offset,near),c(offset,far),n.x,n.z,.065,.035,1);
   }
  }
  // Pedestrian link from exact parking lip to exact building entrance.
  const A=P.halfLength,B=A+4.05;
  b.quad(c(-3.2,A),c(3.2,A),c(3.2,B),c(-3.2,B),.044,3);
  for(let i=-3;i<=3;i++)b.quad(c(i*.9-.18,A-.95),c(i*.9+.18,A-.95),c(i*.9+.18,A-.1),c(i*.9-.18,A-.1),.036,1);
  return b;
}

export function citySurfaceMaterial(assets:UrbanAssets){
  const lamps=Array.from({length:12},()=>new T.Vector4(0,0,1,0));
  const mat=new T.ShaderMaterial({
   side:T.DoubleSide,
   uniforms:{
    road:{value:repeatTexture(assets.asphalt)},normalMap0:{value:repeatTexture(assets.normal,1,1,true)},
    roughMap0:{value:repeatTexture(assets.rough,1,1,true)},tiles:{value:repeatTexture(assets.pavement)},
    lamps:{value:lamps},driver:{value:new T.Vector4()},clock:{value:0}
   },
   vertexShader:`
    attribute float surfaceKind;attribute vec3 laneCoords;varying vec3 lane;varying float k;varying vec2 absolute;varying vec3 sceneP;
    void main(){lane=laneCoords;k=surfaceKind;absolute=position.xz;sceneP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
   `,
   fragmentShader:`
    uniform sampler2D road,normalMap0,roughMap0,tiles;uniform vec4 lamps[12],driver;uniform float clock;
    varying float k;varying vec2 absolute;varying vec3 lane;varying vec3 sceneP;
    void main(){
      vec2 uv=absolute*.5;
      vec3 sampleRoad=texture2D(road,uv).rgb;
      float gray=dot(sampleRoad,vec3(.21,.72,.07));
      vec3 base=mix(sampleRoad,vec3(gray)*vec3(.88,.97,1.08),.94)*.74;
      vec2 relief=texture2D(normalMap0,uv).xy-.5;
      base*=clamp(1.+dot(relief,vec2(1.7,-1.2)),.59,1.45);
      float rough=texture2D(roughMap0,uv).r;
      if(k>.5&&k<1.5)base=vec3(.57,.56,.52);
      if(k>1.5&&k<2.5)base=vec3(.56,.40,.14);
      if(k>2.5&&k<3.5)base=texture2D(tiles,absolute/1.8).rgb*.8;
      if(k>3.5){
        float wave=sin(absolute.x*.71+absolute.y*.34+clock*.14)*sin(absolute.y*.77-absolute.x*.15);
        base=vec3(.009,.027,.044)*(1.+wave*.11);
      }
      vec3 viewDir=normalize(cameraPosition-sceneP);
      vec2 alongView=viewDir.xz/max(length(viewDir.xz),.001),acrossView=vec2(-alongView.y,alongView.x);
      float coarse=texture2D(roughMap0,absolute*.081).r,mottle=texture2D(road,absolute*.059).g;
      float wet=clamp((1.-rough)*.46+coarse*.61+mottle*1.6-.22,.08,.91);
      if(k<.5){
        float track=abs(abs(fract(lane.x)-.5)-.225);
        float linearRun=smoothstep(7.,28.,lane.z);
        float tire=(1.-smoothstep(.038,.175,track))*(.29+.71*coarse)*linearRun;
        wet=clamp(wet+.18*tire,0.,1.);base*=1.-.14*tire;
        float tar=1.-smoothstep(.015,.056,abs(fract(lane.y/61.+.043*sin(absolute.x*.48))-.5));
        base*=1.-tar*.12*linearRun;
      }
      if(k>.5&&k<2.5)base*=.74+.26*clamp(gray*6.+coarse*.56,0.,1.);
      float pool=0.,streak=0.;
      for(int i=0;i<12;i++){
        vec2 q=absolute-lamps[i].xy;
        float rad=lamps[i].z;
        float d=dot(q,q)/(rad*rad);
        float a=max(0.,1.-d*.25);pool+=lamps[i].w*a*a/(1.+d*1.75);
        // Lamp glints broaden across the viewing axis and stretch towards
        // the eye. No reflection render target or additional scene pass.
        float longitudinal=dot(q,alongView),crosswise=dot(q,acrossView)+relief.x*.24;
        float footprint=.52+max(longitudinal,0.)*.061;
        float crossTerm=max(0.,1.-abs(crosswise)/footprint);
        streak+=lamps[i].w*crossTerm*crossTerm*smoothstep(-1.7,2.4,longitudinal)/(1.+longitudinal*longitudinal*.0075);

      }
      pool=min(pool,1.35);
      vec2 p=absolute-driver.xy;
      vec2 forward=vec2(sin(driver.z),-cos(driver.z)),right=vec2(cos(driver.z),sin(driver.z));
      float ahead=dot(p,forward)-1.65,across=dot(p,right);
      float h=exp(-pow((abs(across)-.56)/(1.+max(ahead,0.)*.16),2.))*smoothstep(.2,1.4,ahead)*(1.-smoothstep(25.,67.,ahead));
      h*=driver.w/(1.+max(ahead,0.)*.04);
      vec3 color=base*(vec3(.16,.20,.30)+pool*vec3(1.15,.74,.4));
      color+=h*(base*1.85+vec3(.022,.032,.044));
      if(k<.5){
        float fresnel=1.-abs(viewDir.y);
        color+=pool*fresnel*fresnel*wet*vec3(.034,.025,.018);
        color+=streak*wet*(.50+.50*rough)*fresnel*fresnel*vec3(.48,.32,.18);
      }
      if(k>3.5)color+=vec3(.004,.008,.015)+pool*.022;
      float d=length(cameraPosition-sceneP),fog=1.-exp(-d*d*.000061);
      gl_FragColor=vec4(mix(color,vec3(.0065,.011,.022),fog),1.);
      #include <colorspace_fragment>
    }
    `
  });
  return {mat,lamps};
}
