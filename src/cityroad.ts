// Streamed road capsules use the same sampled centerline and widths as CityRace.
import * as T from "three";
import { roadFinishGLSL } from "./road-finish.ts";
import { roadFixings } from "./roadfixings.ts";
import { surfaceLaneCoords, type Chunk, type RoadSlice } from "./citygeometry.ts";
import { type CityPoint, type Landmark, CITY_MAP, insideDrivable } from "./citymap.ts";
import { repeatTexture, type UrbanAssets } from "./urbanassets.ts";

export type Surface=0|1|2|3|4|5|6|7|8|9|10; // asphalt, paint, pavers, water, curb, snow, entry plaza
export class SurfaceBuilder{
  readonly vertices:number[]=[];readonly kinds:number[]=[];readonly laneCoords:number[]=[];
  axis:RoadSlice|undefined;
  // lane.x is a signed continuous lateral coordinate in lane-width units.
  // lane.w is now the constant lane count, not the nonlinear distance to
  // an edge: interpolating that old value across a full-width strip painted
  // the ENTIRE road as shoulder, while round joins had a different centre.
  private uv(p:CityPoint){this.laneCoords.push(...surfaceLaneCoords(this.axis,p));}
  tri(a:CityPoint,b:CityPoint,c:CityPoint,y:number,kind:Surface){
    this.vertices.push(a.x,y,a.z,b.x,y,b.z,c.x,y,c.z);this.kinds.push(kind,kind,kind);this.uv(a);this.uv(b);this.uv(c);
  }
  slope(a:CityPoint,b:CityPoint,c:CityPoint,d:CityPoint,y0:number,y1:number,kind:Surface){
    const add=(p:CityPoint,y:number)=>{this.vertices.push(p.x,y,p.z);this.kinds.push(kind);this.uv(p)};
    add(a,y0);add(b,y0);add(c,y1);add(a,y0);add(c,y1);add(d,y1);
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
  // Metalwork / resurfacing use local UVs rather than lane coordinates.
  // Kept in the road chunk's single draw call; paint lies above both.
  detail(a:CityPoint,b:CityPoint,c:CityPoint,d:CityPoint,kind:8|9|10){
    const y=kind===10?.014:.020;
    const add=(p:CityPoint,u:number,v:number)=>{this.vertices.push(p.x,y,p.z);this.kinds.push(kind);this.laneCoords.push(u,v,-1,-1);};
    if(kind===8){
      // A tiny 12-sided disc is already round at gameplay distance and
      // avoids discard/late-depth testing on the entire full-screen road.
      const m={x:(a.x+c.x)/2,z:(a.z+c.z)/2};
      const P=(u:number,v:number)=>({x:m.x+(d.x-a.x)*u/2+(b.x-a.x)*v/2,z:m.z+(d.z-a.z)*u/2+(b.z-a.z)*v/2});
      for(let j=0;j<12;j++){const t=j*Math.PI/6,t1=(j+1)*Math.PI/6,u=Math.cos(t),v=Math.sin(t),u1=Math.cos(t1),v1=Math.sin(t1);add(m,0,0);add(P(u,v),u,v);add(P(u1,v1),u1,v1);}
    }else{add(a,-1,-1);add(b,-1,1);add(c,1,1);add(a,-1,-1);add(c,1,1);add(d,1,-1);}
  }
  geometry(){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(this.vertices,3));
    g.setAttribute("laneCoords",new T.Float32BufferAttribute(this.laneCoords,4));g.setAttribute("surfaceKind",new T.Float32BufferAttribute(this.kinds,1));g.computeBoundingSphere();return g;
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
        // A raised granite curb and paver surface, with a ploughed-snow
        // bank tapering toward terrain. Keep all geometry outside the graph.
        const P=(u:number,w:number)=>({x:s.a.x+s.ux*u+s.nx*w*side,z:s.a.z+s.uz*u+s.nz*w*side});
        const safe=[lo+.001,(lo+hi)*.5,hi-.001].every(u=> !insideDrivable(P(u,h+.29))&&!insideDrivable(P(u,h+2.95)));
        if(safe){
          const a0=P(lo,h+.08),b0=P(hi,h+.08),a1=P(lo,h+.30),b1=P(hi,h+.30),a2=P(lo,h+2.95),b2=P(hi,h+2.95);
          b.slope(a0,b0,b0,a0,.010,.123,5);b.quad(a0,b0,b1,a1,.123,5);b.quad(a1,b1,b2,a2,.122,3);
          const sw=.46+.23*Math.sin((s.s0+lo)*.023+side),f0=P(lo,h+3.06),g0=P(hi,h+3.06),f1=P(lo,h+3.06+sw),g1=P(hi,h+3.06+sw),f2=P(lo,h+3.79),g2=P(hi,h+3.79);
          if(!insideDrivable(f2)&&!insideDrivable(g2)){b.slope(a2,b2,g0,f0,.122,.205,6);b.slope(f0,g0,g1,f1,.205,.135,6);b.slope(f1,g1,g2,f2,.135,-.028,6);}
        }else section(s,lo,hi,b,1.45,side*(h+1.5),.019,3);
        section(s,lo,hi,b,.07,side*(h-.21),.027,1);
        if(r.kind==="mkad"){
          // Narrow shoulder reflector ticks outside the edge line, fully
          // within the existing asphalt surface, never raised obstacles.
          for(let d=Math.ceil((s.s0+lo)/2.8)*2.8;d<s.s0+hi;d+=2.8)
            section(s,Math.max(lo,d-s.s0),Math.min(hi,d+.11-s.s0),b,.055,side*(h-.082),.029,2);
        }
      }
    }
    if(r.kind==="access")continue;
    for(const q of roadFixings(s)){
      const P=(u:number,v:number)=>{const a=q.station-s.s0+u*q.length/2,w=q.offset+v*q.width/2;
        return {x:s.a.x+s.ux*a+s.nx*w,z:s.a.z+s.uz*a+s.nz*w};};
      b.detail(P(-1,-1),P(1,-1),P(1,1),P(-1,1),q.kind);
    }
    const lane=r.width/r.lanes;
    // Drive direction arrows; no invented turning restrictions.
    if(r.kind==="belt"||r.kind==="arterial"||r.kind==="street")for(const sign of [-1,1]){
      const station=sign>0?r.length-junction-20:junction+20,t=station-s.s0;
      if(t>=0&&t<s.length){
        const laneIndex=sign>0?Math.floor(r.lanes/2):Math.floor(r.lanes/2)-1,center=-h+(laneIndex+.5)*lane;
        const p=(u:number,v:number)=>({x:s.a.x+s.ux*(t+u*sign)+s.nx*(center+v),z:s.a.z+s.uz*(t+u*sign)+s.nz*(center+v)});
        b.quad(p(-1.49,-.10),p(.36,-.10),p(.36,.10),p(-1.49,.10),.047,1);
        b.tri(p(1.40,0),p(.26,.41),p(.26,-.41),.047,1);
      }
    }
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
  // Actual paved forecourts in the pre-existing setback, not blocking
  // objects or new colliders. Reject any approach that overlaps the road.
  for(const p of c.buildings){
    const cs=Math.cos(p.angle),sn=Math.sin(p.angle),fr=p.front,P=(u:number,n:number)=>({x:p.x+u*cs+fr*n*sn,z:p.z-u*sn+fr*n*cs});
    const edge=p.d*.5,limit=edge+6.9,w=p.w*.47;
    if([-w,0,w].some(u=>[edge+.2,edge+3.4,limit].some(n=>insideDrivable(P(u,n)))))continue;
    b.quad(P(-w,edge),P(w,edge),P(w,limit-.6),P(-w,limit-.6),.036,7);
    b.quad(P(-w,limit-.65),P(w,limit-.65),P(w,limit),P(-w,limit),.037,3);
    const center=limit-.62,pocket=w*.33;
    for(const side of [-1,1]){const a=side*.68*w-pocket*.5,z=side*.68*w+pocket*.5;b.quad(P(a,center-1.10),P(z,center-1.10),P(z,center-.15),P(a,center-.15),.041,6);}
  }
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
  // Real parking forecourt, no change to bays or routes.
  const detailAt=(x:number,z:number,w:number,l:number,kind:8|9|10)=>{
    b.detail(c(x-w/2,z-l/2),c(x-w/2,z+l/2),c(x+w/2,z+l/2),c(x+w/2,z-l/2),kind);};
  detailAt(P.halfWidth*.33,-P.halfLength*.29,2.65,4.35,10);
  detailAt(-P.halfWidth*.43,P.halfLength*.18,.80,.80,8);
  for(const side of [-1,1])detailAt(side*(P.halfWidth-.46),side*P.halfLength*.41,.40,.83,9);
  // Finite edge to car parks, no furniture in access lanes.
  for(const side of [-1,1]){
   const h=P.halfWidth,L=P.halfLength,edge=side*(h+.13),outer=side*(h+1.86);
   if([-L*.68,0,L*.68].every(t=>!insideDrivable(c(outer,t)))){
     b.slope(c(edge,-L*.68),c(edge,L*.68),c(edge,L*.68),c(edge,-L*.68),.009,.12,5);
     b.quad(c(edge,-L*.68),c(edge,L*.68),c(outer,L*.68),c(outer,-L*.68),.119,3);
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
  const lampTints=Array.from({length:12},()=>new T.Vector3(1.15,.74,.40));
  const mat=new T.ShaderMaterial({
   side:T.DoubleSide,
   uniforms:{
    road:{value:repeatTexture(assets.asphalt)},normalMap0:{value:repeatTexture(assets.normal,1,1,true)},
    conditionMap:{value:repeatTexture(assets.condition,1,1,true)},roughMap0:{value:repeatTexture(assets.rough,1,1,true)},tiles:{value:repeatTexture(assets.pavement)},
    lamps:{value:lamps},lampTints:{value:lampTints},driver:{value:new T.Vector4()},clock:{value:0}
   },
   vertexShader:`
    attribute float surfaceKind;attribute vec4 laneCoords;varying vec4 lane;varying float k;varying vec2 absolute;varying vec3 sceneP;
    void main(){lane=laneCoords;k=surfaceKind;absolute=position.xz;sceneP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
   `,
   fragmentShader:`
    uniform sampler2D road,normalMap0,roughMap0,tiles,conditionMap;uniform vec4 lamps[12],driver;uniform vec3 lampTints[12];uniform float clock;
    varying float k;varying vec2 absolute;varying vec4 lane;varying vec3 sceneP;
    ${roadFinishGLSL}
    void main(){
      vec2 uv=absolute*.5;
      vec3 sampleRoad=texture2D(road,uv).rgb;
      float gray=dot(sampleRoad,vec3(.21,.72,.07));
      vec3 base=mix(sampleRoad,vec3(gray)*vec3(.88,.97,1.08),.94)*.74;
      vec2 relief=texture2D(normalMap0,uv).xy-.5;
      base*=clamp(1.+dot(relief,vec2(1.7,-1.2)),.59,1.45);
      float rough=texture2D(roughMap0,uv).r;
      vec3 pavement=base;
      // The condition field covers 32 real metres, whereas the scanned
      // aggregate repeats at 2 m. The two domains keep distant asphalt
      // varied without inflating the authored textures or scene geometry.
      vec2 conditionUV=mat2(.7986,.6018,-.6018,.7986)*absolute*.03125;
      vec3 condition=texture2D(conditionMap,conditionUV).rgb;
      float chips=0.;
      if(k>.5&&k<2.5){
        float abrasion=texture2D(conditionMap,absolute*.153+vec2(.13,.41)).b;
        chips=smoothstep(.22,.62,abrasion*.67+gray*.7+rough*.13);
      }
      if(k>.5&&k<1.5)base=mix(pavement,vec3(.54,.54,.495),.52+.46*chips);
      if(k>1.5&&k<2.5)base=mix(pavement,vec3(.58,.39,.135),.55+.41*chips);
      if(k>2.5&&k<3.5) {
        vec2 paverUV=lane.w>0.?vec2(lane.y*.52,lane.x*1.98):absolute*.52;
        base=texture2D(tiles,paverUV).rgb*vec3(.80,.82,.83)*(.79+.37*condition.b);
      }
      if(k>3.5&&k<4.5){
        float wave=sin(absolute.x*.71+absolute.y*.34+clock*.14)*sin(absolute.y*.77-absolute.x*.15);
        base=vec3(.009,.027,.044)*(1.+wave*.11);
      }
      if(k>4.5&&k<5.5){
        float seam=1.-smoothstep(.017,.045,abs(fract(lane.y/.77)-.5));
        base=texture2D(tiles,absolute*.73).rgb*vec3(.70,.77,.85)*(1.-seam*.40)*(.81+.37*condition.b);
        if(sceneP.y<.03)base*=.49;
      }
      if(k>5.5&&k<6.5)base=mix(vec3(.12,.135,.15),vec3(.42,.48,.54),smoothstep(.15,.80,condition.b*.64+rough*.46))*(.82+texture2D(roughMap0,absolute*.37).r*.29);
      if(k>6.5&&k<7.5)base=texture2D(tiles,absolute/2.1).rgb*vec3(.57,.61,.65);
      vec3 viewDir=normalize(cameraPosition-sceneP);
      vec2 alongView=viewDir.xz/max(length(viewDir.xz),.001),acrossView=vec2(-alongView.y,alongView.x);
      float coarse=texture2D(roughMap0,absolute*.081).r;
      float broken=texture2D(normalMap0,absolute*vec2(.13,.41)).x;
      float damp=smoothstep(.28,.75,condition.r+.09*(coarse-.5));
      float wet=.22+.47*damp+.13*(1.-rough);
      float repair=condition.g;
      base*=mix(.87,1.11,clamp(gray*4.4+.25,0.,1.));
      vec3 gradedAsphalt=base*asphaltDiffuse(damp)*(.83+.34*coarse)*asphaltSeal(repair);
      if(k<.5){
        float track=abs(abs(fract(lane.x)-.5)-.225);
        float linearRun=smoothstep(7.,28.,lane.z);
        track+=.028*sin(lane.y*.087+floor(lane.x)*2.1);
        // Faint interrupted wheel bands, not the same dark stripe in all
        // lanes. Use the same condition field as the water and weathering.
        float tire=(1.-smoothstep(.028,.16,track))*(.36+.64*condition.b)*linearRun;
        wet=clamp(wet+.23*tire*(.3+.7*damp),0.,1.);
        base=gradedAsphalt*asphaltRut(tire);
        // Reconstruct edge distance after interpolation; lane.z keeps end
        // effects away from junction aprons. Approximated metres from a
        // typical 3.65m lane also scale naturally on different road widths.
        float edge=max(0.,min(lane.x,lane.w-lane.x))*3.65;
        float salt=(1.-smoothstep(.04,.66,edge))*smoothstep(.44,.67,broken)*linearRun*step(0.,lane.w);
        float shoulder=(1.-smoothstep(.28,1.05,edge))*linearRun*step(0.,lane.w);
        base=mix(base,vec3(.076,.093,.119)*(.81+.36*coarse),shoulder*.48);
        wet*=1.-shoulder*.39;
        if(lane.w>=0.)base=mix(base,vec3(.18,.22,.29)*(0.77+.22*rough),salt*.75);
        wet=mix(wet,.42,repair);
        // Dark runoff at the kerb, broken by tiny islands of salt.
        float gutter=(1.-smoothstep(.22,.55,edge))*linearRun*step(0.,lane.w);
        base*=1.-gutter*.15;wet+=gutter*.16*(1.-wet);
      }
      float metal=0.;
      if(k>7.5) {
        vec2 st=lane.xy;
        // Tread fades before it aliases. Hardware is never self-lit.
        float pixel=max(fwidth(st.x),fwidth(st.y)),detail=1.-smoothstep(.045,.15,pixel);
        if(k<8.5){
          float radius=length(st);
          float rim=1.-smoothstep(.025,.065,abs(radius-.84));
          vec2 crosshatch=mat2(.707,.707,-.707,.707)*st;
          vec2 lattice=abs(fract(crosshatch*7.0)-.5);
          float tread=smoothstep(.33,.46,max(lattice.x,lattice.y))*step(radius,.77);
          vec2 key=vec2(abs(st.x)-.59,st.y);
          float keyhole=1.-smoothstep(.025,.055,length(key));
          base=mix(vec3(.045,.052,.059),vec3(.125,.136,.145),(.20+.34*tread*detail+.33*rim)*(.80+.3*rough));
          base*=1.-.72*keyhole*detail;metal=.65;
        }else if(k<9.5){
          vec2 g=abs(st);
          float gap=(1.-smoothstep(.28,.44,abs(fract(st.y*5.5)-.5)))*(1.-smoothstep(.74,.87,g.x))*smoothstep(.06,.14,g.x)*step(g.y,.90);
          base=mix(vec3(.09,.10,.103),vec3(.015,.021,.027),mix(.42,gap,detail));
          base*=mix(1.,.51,smoothstep(.86,.95,max(g.x,g.y)));metal=.5;
        }else{
          // A real cut-out repair: same aggregate, small age difference,
          // narrow bitumen seam. At a distance blend back to normal asphalt.
          float edge=max(abs(st.x),abs(st.y))+.012*(condition.b-.5);
          float rim=smoothstep(.950,.986,edge);
          base=gradedAsphalt*asphaltPatch(condition.r,rim,length(cameraPosition-sceneP));
          wet=clamp(wet+.07,0.,1.);
        }
      }
      if(k>.5&&k<2.5)base*=.74+.26*clamp(gray*6.+coarse*.56,0.,1.);
      vec3 pool=vec3(0.),streak=vec3(0.);
      for(int i=0;i<12;i++){
        vec2 q=absolute-lamps[i].xy;
        float rad=lamps[i].z;
        float d=dot(q,q)/(rad*rad);
        float a=max(0.,1.-d*.25);pool+=lampTints[i]*lamps[i].w*a*a/(1.+d*1.75);
        // Lamp glints broaden across the viewing axis and stretch towards
        // the eye. No reflection render target or additional scene pass.
        float longitudinal=dot(q,alongView),crosswise=dot(q,acrossView)+relief.x*.24;
        float footprint=.35+max(longitudinal,0.)*.055;
        float crossTerm=max(0.,1.-abs(crosswise)/footprint);
        streak+=lampTints[i]*lamps[i].w*crossTerm*crossTerm*smoothstep(-1.7,2.4,longitudinal)/(1.+longitudinal*longitudinal*.0075);

      }
      pool=min(pool,vec3(1.42));
      vec2 p=absolute-driver.xy;
      vec2 forward=vec2(sin(driver.z),-cos(driver.z)),right=vec2(cos(driver.z),sin(driver.z));
      float ahead=dot(p,forward)-1.65,across=dot(p,right);
      float beam=(abs(across)-.56)/(1.+max(ahead,0.)*.16);
      float h=exp(-beam*beam)*smoothstep(.2,1.4,ahead)*(1.-smoothstep(25.,67.,ahead));
      h*=driver.w/(1.+max(ahead,0.)*.04);
      vec3 color=base*(vec3(.16,.20,.30)+pool);
      color+=h*(base*1.85+vec3(.022,.032,.044));
      if(k<.5||k>9.5){
        float fresnel=1.-abs(viewDir.y);
        color+=pool*fresnel*fresnel*wet*.032;
        float scintillation=.39+.61*smoothstep(.21,.76,broken+relief.y*.36);
        color+=streak*wet*(.48+.52*rough)*fresnel*fresnel*scintillation*.62;
      }
      if(metal>0.)color+=(.024*pool+.16*streak)*metal*(.33+.67*(1.-abs(viewDir.y)));
      if(k>.5&&k<2.5)color+=h*vec3(.09,.084,.064)*chips;
      if(k>3.5&&k<4.5)color+=vec3(.004,.008,.015)+pool*.022;
      float d=length(cameraPosition-sceneP),fog=1.-exp(-d*d*.0000355);
      gl_FragColor=vec4(mix(color,vec3(.010,.015,.025),fog),1.);
      #include <colorspace_fragment>
    }
    `
  });
  return {mat,lamps,lampTints};
}
