// Roadside art follows the sampled road graph. All ground objects live
// outside drivable AND pedestrian corridors. Only elevated gantries span it.
import * as T from "three";
import {insideDrivable,insideCityWalkable,CITY_MAP,type CityPoint} from "./citymap.ts";
import {type Chunk,type RoadSlice,walkableCityExterior} from "./citygeometry.ts";
type Site={point:CityPoint;yaw:number;road:RoadSlice;side:number};
type Rail=Site&{length:number};
type Fixture=Site&{kind:"shelter"|"kiosk"|"trees";variant:number};
type Gantry=Site&{width:number};
export type AvenuePlan={rails:Rail[];fixtures:Fixture[];gantries:Gantry[]};
const along=(s:RoadSlice,t:number,lateral=0):CityPoint=>({x:s.a.x+s.ux*t+s.nx*lateral,z:s.a.z+s.uz*t+s.nz*lateral});
const rnd=(n:number)=>((Math.imul(Math.floor(n)+197,1664525)>>>0)%997)/997;
export function avenueFootprint(p:CityPoint,yaw:number,w:number,d:number){
  const co=Math.cos(yaw),si=Math.sin(yaw),out:CityPoint[]=[];
  for(let x=0;x<=Math.ceil(w/1.5);x++)for(let z=0;z<=Math.ceil(d/1.5);z++){
    const u=w*(x/Math.max(1,Math.ceil(w/1.5))-.5),v=d*(z/Math.max(1,Math.ceil(d/1.5))-.5);
    out.push({x:p.x+u*co+v*si,z:p.z-u*si+v*co});
  }
  out.push(p);return out;
}
function clear(p:CityPoint,yaw:number,w:number,d:number){
  const margin=Math.hypot(w,d)*.5;
  if(CITY_MAP.landmarks.some(k=>Math.hypot(p.x-k.parking.center.x,p.z-k.parking.center.z)<Math.hypot(k.parking.halfWidth,k.parking.halfLength)+margin+9||
     Math.hypot(p.x-k.building.center.x,p.z-k.building.center.z)<Math.max(...k.building.corners.map(c=>Math.hypot(c.x-k.building.center.x,c.z-k.building.center.z)))+margin+7))return false;
  return avenueFootprint(p,yaw,w,d).every(q=>!insideDrivable(q)&&!insideCityWalkable(q,.22)&&walkableCityExterior(q,.30));
}
function station(s:RoadSlice,initial:number,period:number){
  const offset=initial+Math.ceil((s.s0-initial)/period)*period;
  return offset>=initial&&offset<s.s0+s.length-1e-5?offset-s.s0:null;
}
export function avenuePlan(c:Chunk):AvenuePlan{
  const result:AvenuePlan={rails:[],fixtures:[],gantries:[]};
  for(const s of c.roads){
    const r=s.road;if(r.kind!=="mkad"&&r.kind!=="belt"&&r.kind!=="arterial")continue;
    const h=r.width*.5,yaw=Math.atan2(s.ux,s.uz),isRing=r.kind==="mkad";
    const exclusion=Math.max(h+24,42),lo=Math.max(0,exclusion-s.s0),hi=Math.min(s.length,r.length-exclusion-s.s0);
    if(hi-lo<.25)continue;
    if(r.bridges.some(b=>Math.abs(s.s0+(lo+hi)*.5-b.offset)<b.length*.5+s.length+7))continue;
    for(const side of [-1,1]){
      const lateral=side*(h+3.52),p=along(s,(lo+hi)*.5,lateral);
      if(isRing&&hi-lo>1.3&&clear(p,yaw,.30,hi-lo+.08))
        result.rails.push({point:p,yaw,road:s,side,length:hi-lo+.02});
      const period=isRing?31:45,offset=station(s,side>0?47:63,period);
      if(offset!==null&&offset>=lo&&offset<=hi){
        const t=offset,seed=(s.s0+t)*.77+side*13+r.id.charCodeAt(r.id.length-1)*31;
        let kind:Fixture["kind"]="trees";
        const sequence=Math.floor((s.s0+t)/period)%7;
        if(sequence===3)kind="shelter";
        if(sequence===5||sequence===0&&isRing)kind="kiosk";
        const normalYaw=Math.atan2(-s.nx*side,-s.nz*side);
        const width=kind==="trees"?5.0:kind==="shelter"?5.2:4.7;
        const depth=kind==="trees"?3.4:kind==="shelter"?2.7:3.45;
        const center=along(s,t,side*(h+5.25+depth*.5));
        if(clear(center,normalYaw,width,depth))result.fixtures.push({point:center,yaw:normalYaw,road:s,side,kind,variant:Math.floor(rnd(seed)*6)});
        else if(kind!=="trees"){
          const alternative=along(s,t,side*(h+5.12+1.70));
          if(clear(alternative,normalYaw,5.0,3.4))result.fixtures.push({point:alternative,yaw:normalYaw,road:s,side,kind:"trees",variant:Math.floor(rnd(seed)*6)});
        }
      }
    }
    const overhead=isRing?station(s,158,310):null;
    if(overhead!==null&&overhead>=lo&&overhead<=hi){
      const t=overhead,p=along(s,t),side=h+4.05;
      if([-1,1].every(d=>clear(along(s,t,d*side),yaw,.63,.66)))
        result.gantries.push({point:p,yaw,road:s,side:1,width:2*side});
    }
  }
  return result;
}
const shades=[.74,.65,1.04,.49,.79,.69];
class Art{
  readonly xyz:number[]=[];readonly rgb:number[]=[];readonly ix:number[]=[];
  face(points:T.Vector3[],color:number,shade=1){
    const base=this.xyz.length/3,cl=new T.Color(color).multiplyScalar(shade);
    for(const p of points){this.xyz.push(p.x,p.y,p.z);this.rgb.push(cl.r,cl.g,cl.b);}
    for(let i=2;i<points.length;i++)this.ix.push(base,base+i-1,base+i);
  }
  block(center:T.Vector3,w:number,h:number,d:number,yaw:number,color:number){
    const s=Math.sin(yaw),c=Math.cos(yaw),p=(x:number,y:number,z:number)=>new T.Vector3(center.x+x*w*.5*c+z*d*.5*s,center.y+y*h*.5,center.z-x*w*.5*s+z*d*.5*c);
    const v=[p(-1,-1,-1),p(1,-1,-1),p(-1,1,-1),p(1,1,-1),p(-1,-1,1),p(1,-1,1),p(-1,1,1),p(1,1,1)];
    const faces=[[1,0,2,3],[4,5,7,6],[2,6,7,3],[0,1,5,4],[0,4,6,2],[5,1,3,7]];
    for(let i=0;i<6;i++)this.face(faces[i].map(k=>v[k]),color,shades[i]);
  }
  brace(a:T.Vector3,b:T.Vector3,w:number,color:number){
    const d=b.clone().sub(a),y=d.clone().normalize(),x=new T.Vector3().crossVectors(y,new T.Vector3(0,0,1)).normalize(),z=new T.Vector3().crossVectors(x,y);
    const p=(u:number,v:number,t:number)=>a.clone().addScaledVector(y,d.length()*t).addScaledVector(x,w*u).addScaledVector(z,w*v);
    const ring=[[-1,-1],[1,-1],[1,1],[-1,1]];
    for(let i=0;i<4;i++){const [x0,z0]=ring[i],[x1,z1]=ring[(i+1)%4];this.face([p(x0,z0,0),p(x1,z1,0),p(x1,z1,1),p(x0,z0,1)],color,.67+i*.11);}
  }
  conifer(x:number,z:number,h:number,twist:number){
    const center=new T.Vector3(x,0,z);this.block(center.clone().setY(.45),.12,.9,.13,twist,0x57483f);
    const tiers=h<2?4:7;
    for(let i=0;i<tiers;i++){
      const t=i/tiers,y=h*(.22+t*.78),r=h*.31*(1-.89*t),n=h<2?4:6-(i>4?1:0);
      for(let j=0;j<n;j++){
        const a=twist+i*2.39+j*Math.PI*2/n,nx=Math.cos(a),nz=Math.sin(a),b=center.clone().setY(y);
        const tip=b.clone().add(new T.Vector3(nx*r,-r*.32,nz*r));
        const l=b.clone().lerp(tip,.57).add(new T.Vector3(-nz*r*.28,0,nx*r*.28));
        const v=b.clone().lerp(tip,.59).add(new T.Vector3(nz*r*.27,0,-nx*r*.27));
        const cap=b.clone().lerp(tip,.47).add(new T.Vector3(0,r*.17,0));
        this.face([b,l,cap],0x344c47,.82);this.face([l,tip,cap],0x243b36,.89);
        this.face([tip,v,cap],0x38504a,.73);this.face([v,b,cap],0x2d4840,.92);
        if((i+j)%5!==0){
          const c=cap.clone().add(new T.Vector3(0,.026,0)),f=tip.clone().lerp(cap,.22).add(new T.Vector3(0,.018,0));
          this.face([c,l.clone().lerp(cap,.24).add(new T.Vector3(0,.018,0)),f],0x94a2ad,.83);
          this.face([c,f,v.clone().lerp(cap,.20).add(new T.Vector3(0,.018,0))],0xb3c1ca,.88);
        }
      }
    }
  }
  bake(){if(!this.xyz.length)return;
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.xyz,3));g.setAttribute("color",new T.Float32BufferAttribute(this.rgb,3));g.setIndex(this.ix);g.computeBoundingSphere();return g;
  }
}
class SignArt{
 readonly xyz:number[]=[];readonly uv:number[]=[];
 panel(p:T.Vector3,w:number,h:number,yaw:number,slot:number){
  const c=Math.cos(yaw)*w*.5,s=-Math.sin(yaw)*w*.5,bl=[p.x-c,p.y-h*.5,p.z-s],br=[p.x+c,p.y-h*.5,p.z+s],tl=[bl[0],p.y+h*.5,bl[2]],tr=[br[0],p.y+h*.5,br[2]];
  this.xyz.push(...bl,...br,...tr,...bl,...tr,...tl);
  const x=(slot%2)/2,y=1-(Math.floor(slot/2)+1)/4,l=x+.001,r=x+.499,b=y+.001,t=y+.249;
  this.uv.push(l,b,r,b,r,t,l,b,r,t,l,t);
 }
 bake(){if(!this.xyz.length)return;
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(this.xyz,3));g.setAttribute("uv",new T.Float32BufferAttribute(this.uv,2));g.computeBoundingSphere();return g;
 }
}
export function avenueMaterials(){
 const c=document.createElement("canvas");c.width=1024;c.height=1024;const ctx=c.getContext("2d")!;
 function text(s:string,x:number,y:number,size:number,color:string,max=465){ctx.font="600 "+size+"px Arial,sans-serif";ctx.fillStyle=color;ctx.fillText(s,x,y,max);}
 for(let i=0;i<8;i++){
  ctx.save();ctx.translate((i%2)*512,Math.floor(i/2)*256);
  const rect=(s:string,x:number,y:number,w:number,h:number)=>{ctx.fillStyle=s;ctx.fillRect(x,y,w,h)};
  if(i<2){
   rect("#1c3e6e",0,0,512,256);ctx.strokeStyle="#bfcdc9";ctx.lineWidth=7;ctx.strokeRect(12,13,488,230);
   text("МОСКВА / КОЛЬЦЕВАЯ",24,47,24,"#a8b8b4");
   text("МКАД",23,126,69,"#e3e5da");rect("#a7b9b8",24,146,464,2);
   text("ДАЛЕЕ ПО КОЛЬЦУ",24,178,22,"#d1d9d3");
   for(const x of [70,254,440]){
    ctx.strokeStyle="#dbe4d9";ctx.lineWidth=10;ctx.lineJoin="round";ctx.lineCap="round";
    ctx.beginPath();ctx.moveTo(x,231);ctx.lineTo(x,197);ctx.lineTo(x-15,210);ctx.moveTo(x,197);ctx.lineTo(x+15,210);ctx.stroke();
   }
  }else if(i===2){
   rect("#2e4a5b",0,0,512,256);rect("#dae0df",16,16,480,224);rect("#334b55",30,29,452,197);text("ОСТАНОВКА",51,104,43,"#eee9d9");text("ГОРОДСКОЙ ТРАНСПОРТ",51,162,20,"#c4cbd0");
  }else if(i===3||i===4){
   rect(i===3?"#673e2c":"#315347",0,0,512,256);rect("#cdc5aa",11,12,490,7);rect("#cdc5aa",11,236,490,7);
   text(i===3?"КОФЕ • ВЫПЕЧКА":"ПРОДУКТЫ",24,128,64,"#f1e4ce");text("С 7:00 ДО 23:00",25,193,28,"#d1c9b8");
  }else {
   rect("#71624e",0,0,512,256);rect("#d3b88a",17,20,478,216);
   const v=i===5?"ГОРЯЧИЙ КОФЕ":i===6?"СВЕЖАЯ ВЫПЕЧКА":"ГОРОД";text(v,35,75,38,"#372e27");
   ctx.fillStyle="#ede1bf";ctx.beginPath();ctx.ellipse(255,154,86,44,0,0,Math.PI*2);ctx.fill();
   rect("#835c3b",204,140,110,66);text("ОТКРЫТО",35,227,23,"#53432c");
  }
  ctx.restore();
 }
 const atlas=new T.CanvasTexture(c);atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=4;
 return {art:new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}),sign:new T.MeshBasicMaterial({map:atlas,side:T.FrontSide})};
}
type Materials=ReturnType<typeof avenueMaterials>;
export function addAvenue(parent:T.Group,c:Chunk,materials:Materials){
 const plan=avenuePlan(c),art=new Art(),signs=new SignArt();
 function local(q:Site,x:number,y:number,z:number){
  return new T.Vector3(q.point.x+x*Math.cos(q.yaw)+z*Math.sin(q.yaw),y,q.point.z-x*Math.sin(q.yaw)+z*Math.cos(q.yaw));
 }
 const metal=0x5f6971,base=0x52595d,snow=0x929eaa,black=0x26313b;
 for(const q of plan.rails){
  const length=q.length;
  art.block(local(q,0,.79,0),.15,.22,length,q.yaw,metal);
  art.block(local(q,0,.35,0),.095,.11,length,q.yaw,0x535f68);
  for(const d of [-1,1]){
   const z=d*(length*.5-.17),p=local(q,0,.49,z);
   art.block(p,.13,.98,.15,q.yaw,0x6d757a);
   art.block(local(q,0,.055,z),.30,.11,.26,q.yaw,base);
   art.block(local(q,q.side*.094,.80,z),.026,.092,.17,q.yaw,q.side===1?0xe9ca83:0xbdc9d1);
  }
 }
 for(const q of plan.fixtures){
  const at=(x:number,y:number,z:number,w:number,h:number,d:number,col:number)=>art.block(local(q,x,y,z),w,h,d,q.yaw,col);
  if(q.kind==="trees"){
   at(0,.065,0,4.25,.13,2.80,0x535a5c);at(0,.139,0,4.0,.021,2.57,snow);
   for(let i=0;i<2;i++){const a=local(q,i===0?-.92:.94,0,i===0?.34:-.30);art.conifer(a.x,a.z,3.8+q.variant*.12+i*.14,q.variant*.62+i*2);}
   for(const x of [-1.57,0,1.57]){const a=local(q,x,0,-.8);art.conifer(a.x,a.z,1.25+.12*q.variant,x+1);}
   continue;
  }
  const w=q.kind==="shelter"?5.14:4.56,d=q.kind==="shelter"?2.59:3.08;
  at(0,.055,0,w,.11,d,0x565d60);
  if(q.kind==="shelter"){
   const frame=0x39464d;
   at(0,2.62,0,w,.19,d,frame);at(0,2.737,0,w-.10,.039,d-.07,snow);
   for(const x of [-2.30,-.76,.76,2.30]){
    at(x,1.37,-.98,.095,2.55,.105,metal);
    if(Math.abs(x)>2)at(x,1.37,.96,.095,2.55,.105,metal);
   }
   for(const x of [-1.53,0,1.53]){
    at(x,1.36,-1.03,1.43,2.38,.043,0x3e505b);at(x,.36,-1.00,1.43,.30,.046,0x606a71);
    at(x,1.94,-.999,1.43,.012,.049,0x87969a);
   }
   at(0,.52,-.61,3.65,.115,.39,0x8e7560);for(const x of [-1.34,1.34])at(x,.29,-.61,.14,.42,.29,frame);
   at(-2.01,2.19,1.00,.70,.34,.06,0x233541);signs.panel(local(q,-2.01,2.19,1.035),.68,.32,q.yaw,2);
   at(2.07,1.51,-.98,.79,1.38,.07,0x263741);signs.panel(local(q,2.07,1.51,-.936),.73,1.30,q.yaw,6);
   at(2.0,.39,.61,.35,.67,.40,0x485259);
  }else{
   const facade=q.variant%2===0?0x626765:0x73695e;
   at(0,1.53,-.01,w-.20,2.90,d-.11,facade);at(0,3.02,0,w,.19,d,black);at(0,3.135,0,w-.09,.04,d-.09,snow);
   at(0,2.63,d*.5-.048,w-.21,.53,.10,black);
   signs.panel(local(q,0,2.63,d*.5+.011),w-.30,.50,q.yaw,3+q.variant%2);
   at(-.52,1.60,d*.5-.022,2.52,1.46,.11,black);
   for(const x of [-1.37,-.56,.25]){
    at(x,1.64,d*.5+.04,.76,1.30,.045,0x9b896d);
    at(x,2.18,d*.5+.064,.70,.035,.035,0xe6c79a);
    for(let i=0;i<3;i++)at(x-.24+i*.23,1.22,d*.5+.068,.13,.20,.027,[0x73534a,0xd4bea0,0x4e5e58][i]);
   }
   at(.0,.82,d*.5,2.80,.10,.27,metal);
   at(1.59,1.13,d*.5-.001,.84,1.94,.075,0x36434c);
   at(1.59,1.65,d*.5+.043,.65,.85,.042,0x8a948f);
   at(1.22,1.09,d*.5+.064,.025,.21,.03,metal);
   at(-1.59,.48,d*.5+.01,.87,.58,.07,0x6a594a);signs.panel(local(q,-1.59,.48,d*.5+.052),.84,.55,q.yaw,5+q.variant%2);
  }
 }
 for(const q of plan.gantries){
  const w=q.width,steel=0x4c5c6e;
  for(const x of [-w*.5,w*.5]){
   art.block(local(q,x,.28,0),.61,.56,.63,q.yaw,0x62696c);
   art.block(local(q,x,3.63,0),.31,7.26,.34,q.yaw,steel);
   art.block(local(q,x,7.40,0),.44,.37,.45,q.yaw,steel);
  }
  for(const y of [6.94,8.05])art.block(local(q,0,y,0),w+.18,.19,.38,q.yaw,steel);
  for(let x=-w*.5;x<w*.5-.5;x+=3.1){
   art.brace(local(q,x,6.99,0),local(q,Math.min(x+3.1,w*.5),7.99,0),.059,steel);
   art.brace(local(q,x,7.99,0),local(q,Math.min(x+3.1,w*.5),6.99,0),.059,steel);
  }
  for(const side of [-1,1]){
   // +local Z is forward in the graph; right-hand traffic is at -local X.
   // The blue face must look towards the cars travelling beneath its own board.
   const x=side*(w-8)*.245;
   art.block(local(q,x,7.1,0),13.3,2.28,.19,q.yaw,0x263344);
   signs.panel(local(q,x,7.1,side*.102),13.22,2.18,q.yaw+(side<0?Math.PI:0),side===1?0:1);
   // Galvanised stiffeners face away from traffic on the reverse (not a blank slab).
   for(const y of [6.45,7.15,7.83])art.block(local(q,x,y,-side*.119),12.92,.045,.045,q.yaw,0x65727a);
   art.block(local(q,x,8.31,side*.13),12.8,.11,.28,q.yaw,0x344657);
   art.block(local(q,x,8.245,side*.155),12.1,.025,.12,q.yaw,0x9eaeae);
  }
 }
 const owned:T.BufferGeometry[]=[];
 const a=art.bake();if(a){const m=new T.Mesh(a,materials.art);m.name="avenue/street-furniture";parent.add(m);owned.push(a);}
 const s=signs.bake();if(s){const m=new T.Mesh(s,materials.sign);m.name="avenue/wayfinding";parent.add(m);owned.push(s);}
 return owned;
}
