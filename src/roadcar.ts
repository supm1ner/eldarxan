import * as T from 'three';
import { TRAFFIC_LAMPS } from './vehiclelamps.ts';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type RoadCarId = 'sedan'|'wagon'|'van';
type P=[number,number,number];
type Profile=[number,number,number,number]; // z, shoulder width, shoulder height, sill height
type Roof=[number,number,number,number,number]; // z, base width, base y, upper width, upper y
const materials=()=>{
 const colors={Paint:0x798ba0,Window:0x647980,Ink:0x11161c,Head:0xdae7ed,Tail:0x9b1018,Plate:0xc4ced2,Tyre:0x121417,Alloy:0xa8b4bc,Lens:0x713228,SignalLeft:0x6a4728,SignalRight:0x6a4728};
 const m={} as Record<keyof typeof colors,T.MeshStandardMaterial>;
 for(const name of Object.keys(colors) as (keyof typeof colors)[]){
   const material=new T.MeshStandardMaterial({color:colors[name], roughness:name==='Paint'?.26:name==='Window'?.11:name==='Tyre'?.86:name==='Alloy'?.28:.42,
     metalness:name==='Paint'?.55:name==='Alloy'?.68:name==='Window'?.45:.14});
   material.name=name;
   // Actual openings and a cabin behind them. Front-sided, sorted after the opaque
   // batches: a distant NPC still spends exactly one draw on all of its panes.
   if(name==='Window'){material.transparent=true;material.opacity=.37;material.depthWrite=false;material.metalness=.025;}
   if(name==='Ink'){material.vertexColors=true;material.color.set(0xffffff);}
   if(name==='Tail'){material.emissive.set(0xff1621);material.emissiveIntensity=TRAFFIC_LAMPS.tail;}
   if(name==='Head'){material.emissive.set(0xc8e9ff);material.emissiveIntensity=TRAFFIC_LAMPS.head;}
   if(name.startsWith('Signal')){material.emissive.set(0xff8200);material.emissiveIntensity=0;}
   m[name]=material;
 }
 return m;
};

// A shape is defined in metre-scale cross-sections, not stacked boxes.
// Stable Catmull interpolation allows the wheel arch, hood shoulder and beltline
// contours to flow continuously while preserving collision dimensions.
function sample<TP extends number[]>(data:TP[],z:number,i:number):number {
 let a=data.findIndex(s=>s[0]>=z);
 if(a<=0)return (a===0?data[0]:data[data.length-1])[i];
 const p=data[a-1],q=data[a],l=data[Math.max(0,a-2)],r=data[Math.min(data.length-1,a+1)];
 const t=(z-p[0])/(q[0]-p[0]),t2=t*t,t3=t2*t;
 const d=(q[i]-l[i])/(q[0]-l[0]),e=(r[i]-p[i])/(r[0]-p[0]);
 return (2*t3-3*t2+1)*p[i]+(t3-2*t2+t)*d*(q[0]-p[0])+(-2*t3+3*t2)*q[i]+(t3-t2)*e*(q[0]-p[0]);
}

export function roadVehicle(id:RoadCarId,detail=true) {
 const cached=!detail && trafficCache.get(id);
 if(cached) return {model:cached.clone(true),hubs:[] as T.Group[]};
 const van=id==='van',wagon=id==='wagon';
 const m=materials(),model=new T.Group(),body=new T.Group();model.add(body);
 const hubs:T.Group[]=[];
 const wide=van?.965:wagon?.943:.927;
 const axle=1.45,wheelR=van?.35:.34;
 const zEnd=van||wagon?2.30:2.27;
 const bodySections:Profile[]=[
   [-zEnd,.75,.852,.38],[-zEnd+.11,wide*.93,.857,.325],[-1.93,wide*.985,.945,.28],[-1.57,wide,.967,.27],
   [-.85,wide*.994,.954,.28],[0,wide*.971,.933,.28],[.79,wide*.992,.917,.28],[1.48,wide,.880,.27],
   [1.91,wide*.967,.798,.29],[zEnd-.09,wide*.871,.716,.302],[zEnd,.70,.638,.365]
 ];
 if(van)for(const p of bodySections){p[2]+=.07+(p[0]<.8?.05:0);}
 if(wagon)for(const p of bodySections)p[2]+=.036;
 const roofSections:Roof[]=van?
 [[-2.19,.82,1.02,.76,1.94],[-1.93,.84,1.02,.79,2.03],[-.97,.84,1.025,.80,2.04],[.32,.83,1.02,.78,1.99],[.66,.81,1.0,.74,1.9],[1.23,.79,.94,.74,1.0]]:
 wagon?
 [[-2.11,.79,.99,.70,1.12],[-1.87,.80,.997,.66,1.56],[-1.46,.80,1,.66,1.67],[-.67,.79,.985,.66,1.675],[.26,.78,.974,.65,1.64],[.50,.78,.96,.63,1.56],[1.21,.775,.905,.73,.935]]:
 [[-1.55,.81,.95,.79,.99],[-1.21,.81,.955,.706,1.223],[-.79,.79,.956,.62,1.43],[-.36,.78,.947,.61,1.489],[.23,.79,.941,.62,1.456],[.49,.79,.931,.65,1.35],[1.11,.78,.895,.75,.915]];
 const matMesh=(group:T.Group,g:T.BufferGeometry,mat:T.Material,p?:P)=>{
   const q=new T.Mesh(g,mat);if(p)q.position.set(...p);group.add(q);return q;
 };
 function box(group:T.Group,p:P,s:P,material:T.Material,r=.018){
   const round=r>.016&&Math.min(...s)>.025;
   const geo=round?new RoundedBoxGeometry(...s,detail&&r>.04?2:1,r):new T.BoxGeometry(...s);
   return matMesh(group,geo,material,p);
 }
 // Mesh a rectangular parametric patch, preserving smooth normals and controlled winding.
 function grid(group:T.Group,nu:number,nv:number,at:(u:number,v:number)=>P,mat:T.Material,reverse=false){
   const points:number[]=[],index:number[]=[];
   for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
     points.push(...at(i/nu,j/nv));
     if(i&&j){const k=j*(nu+1)+i,prev=k-nu-1;const a=prev-1,b=prev,c=k-1,d=k;index.push(...(reverse?[a,c,b,b,c,d]:[a,b,c,b,d,c]));}
   }
   const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(points,3));geom.setIndex(index);geom.computeVertexNormals();
   return matMesh(group,geom,mat);
 }
 function curve(group:T.Group,points:P[],r:number,mat:T.Material){
   const c=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
   return matMesh(group,new T.TubeGeometry(c,detail?Math.max(points.length*2,12):Math.max(points.length,6),r,detail?5:3,false),mat);
 }
 const xAt=(z:number)=>sample(bodySections,z,1),yAt=(z:number)=>sample(bodySections,z,2);
 // Near-vertical delivery van skin, more pronounced sedan/wagon belt line,
 // concave doors above a crisp sill. Feature lines are changes in normals of
 // a continuous pressed panel; width and axle dimensions remain bounded.
 function sectionWidth(v:number){
   const f=Math.max(0,Math.min(1,v));
   const crown=Math.exp(-(((f-.855)/.17)**2));
   const shoulder=(van?.037:.077)*crown;
   const scallop=(van?.014:.036)*Math.exp(-(((f-.44)/.21)**2));
   return .919+.052*Math.sin(Math.PI*f*.84)+shoulder-scallop-.095*Math.pow(f,11);
 }
 const topWidth=sectionWidth(1);
 const zAt=(v:number)=>-zEnd+2*zEnd*v;
 box(body,[0,.315,0],[wide*1.65,.153,3.61],m.Ink,.04);
 const sill=(z:number)=>{
   let y=sample(bodySections,z,3);
   const d=Math.min(Math.abs(z-axle),Math.abs(z+axle)),r=wheelR+.064;
   if(d<r)y=Math.max(y,wheelR+Math.sqrt(r*r-d*d));
   else if(d<r+.045)y=Math.max(y,wheelR+(y-wheelR)*(d-r)/.045);
   return y;
 };
 function skin(s:number,z:number,v:number):P {
   const w=xAt(z),y=yAt(z),bottom=sill(z);
   // Full shoulder over the fender; gently drawn-in lower sill.
   const x=w*sectionWidth(v);
   return [s*x,bottom+(y-bottom)*v,z];
 }
 for(const s of [-1,1]){
   grid(body,detail?14:6,detail?140:66,(u,v)=>skin(s,zAt(v),u),m.Paint,s<0);
   // Thin dark lower skirt, genuine shallow arch crown and wheelhouse lip.
   grid(body,2,detail?112:50,(u,v)=>{
      const z=zAt(v),[x,y]=skin(s,z,0);return [x-s*u*.085,y-.009-u*.025,z];
   },m.Ink,s>0);
   for(const a of [-axle,axle]){
     const r=wheelR+.064;
     const arc:P[]=[];const divisions=detail?18:9;
     for(let i=0;i<=divisions;i++){
       const t=Math.PI*i/divisions,z=a+r*Math.cos(t),y=wheelR+r*Math.sin(t);
       arc.push([s*(xAt(z)*.947+.002),y+.006,z]);
     }
     curve(body,arc,.012,m.Ink);
   }
   // Door seams, sculpted rocker lines and the small handle strip at the shoulder.
   const lineZ=van?[-.88,.28]:[-.96,.44];
   for(const z of lineZ){
      const points:P[]=[];for(let i=0;i<=8;i++){
        const f=.105+i*.110,sz=z+(f-.5)*(van?.006:.075)*(z>.0?-1:1);
        const [x,y]=skin(s,sz,f);points.push([x+s*.0025,y,sz]);
      }
      curve(body,points,.0037,m.Ink);
   }
   const rocker:P[]=[];for(let i=0;i<12;i++){
     const z=-1.00+2*i/11,[x,y]=skin(s,z,.15);rocker.push([x+s*.004,y,z]);
   }
   curve(body,rocker,.005,m.Ink);
   for(const z of [-.7,.69]){
     const [x,y]=skin(s,z,.87);
     box(body,[x+s*.013,y,z],[.022,.029,.20],m.Ink,.009);
     box(body,[x+s*.026,y+.003,z],[.015,.013,.15],m.Alloy,.006);
   }
   const mz=van?.78:.52;
   const ly=van?1.34:1.15;
   box(body,[s*.884,ly-.035,mz],[.16,.062,.075],m.Ink,.025);
   const mirrorAt=(u:number,v:number):P=>{
     const angle=u*Math.PI*2;
     const x=s*(.942+.087*Math.cos(angle)*v),y=ly+.054*Math.sin(angle)*v;
     const depth=.102-.177*Math.pow(v,1.3);
     return [x,y,mz+depth-.011*Math.cos(angle)*v];
   };
   grid(body,detail?24:12,detail?5:3,(u,v)=>mirrorAt(u,v),m.Paint,s>0);
   grid(body,detail?20:12,3,(u,v)=>{
      const a=u*Math.PI*2;return [s*(.942+.076*Math.cos(a)*v),ly+.041*Math.sin(a)*v,mz-.088+v*.003];
   },m.Alloy,s<0);
   const rim:P[]=[];for(let j=0;j<=16;j++){const a=j*Math.PI/8;rim.push([s*(.942+.078*Math.cos(a)),ly+.046*Math.sin(a),mz-.087]);}
   curve(body,rim,.006,m.Ink);
 }
 // Body crown is slightly domed; the hood character line and rising rear deck
 // are part of the same smooth skin rather than a flat horizontal cuboid.
 grid(body,detail?18:10,detail?98:38,(u,v)=>{
   const z=zAt(v),x=(u*2-1)*xAt(z)*topWidth,y=yAt(z)+.075*Math.cos((u-.5)*Math.PI);
   const ridge=z>1?(van?.012:.028)*Math.exp(-85*(Math.abs(u-.5)-.275)**2)*(1-Math.exp(-7*(z-1))):0;
   return [x,y+ridge,z];
 },m.Paint,true);

 // The bonnet and boot are separate pressed panels, with a continuous
 // three-millimetre shut line on their fitted crown.
 for(const s of [-1,1]){
   const forward:P[]=[];const rear:P[]=[];
   function deckLine(z:number,t:number):P{
     const u=(t+1)*.5;
     const ridge=z>1?(van?.012:.028)*Math.exp(-85*(Math.abs(u-.5)-.275)**2)*(1-Math.exp(-7*(z-1))):0;
     return [t*xAt(z)*topWidth,yAt(z)+.075*Math.cos(t*Math.PI*.5)+ridge+.003,z];
   }
   for(let j=0;j<=13;j++){
     const k=j/13;forward.push(deckLine(1.13+(zEnd-1.18)*k,s*(.785-.12*k*k)));
     rear.push(deckLine((van?-2.13:wagon?-2.07:-1.55)-(zEnd-(van?2.16:wagon?2.1:1.60))*k,s*(.76-.13*k*k)));
   }
   curve(body,forward,.003,m.Ink);
   if(!van)curve(body,rear,.003,m.Ink);
 }
 // Cabin glass surfaces. The tinted windows are shaped around the car,
 // then cut into clearly separated door windows and highlighted by narrow trim.
 const lo=roofSections[0][0],hi=roofSections[roofSections.length-1][0];
 function windowAt(side:number,z:number,t:number):P{
   const w=sample(roofSections,z,1),y=sample(roofSections,z,2),u=sample(roofSections,z,3),v=sample(roofSections,z,4);
   return [side*(w+(u-w)*t+.016*Math.sin(t*Math.PI)),y+(v-y)*t,z];
 }
 if(van)for(const s of [-1,1]){
   const track:P[]=[];
   for(let j=0;j<=10;j++){const z=-1.87+1.6*j/10;const p=windowAt(s,z,.035);p[0]+=s*.004;track.push(p);}
   curve(body,track,.006,m.Ink);
 }
 const first=van?-2.01:wagon?-1.94:-1.36,last=van?1.03:1.00;
 for(const s of [-1,1]){
   const panes=van?[[-.19,.40],[.47,.96]]:wagon?[[first,-1.19],[-1.12,-.38],[-.30,last-.02]]:[[first+.035,-.97],[-.90,-.27],[-.19,last-.11]];
   // Geometry exists only in the painted pillars/rails. Formerly an unbroken
   // painted wall plus a black backing occupied every square centimetre of glass.
   const skinStrip=(a:number,b:number,u0:number,u1:number)=>{
     if(b-a>.001)grid(body,3,Math.max(3,Math.ceil((b-a)*(detail?12:6))),
       (u,v)=>windowAt(s,a+(b-a)*v,u0+(u1-u0)*u),m.Paint,s<0);
   };
   let prev=lo;
   for(const [a,b] of panes){
     skinStrip(prev,a,0,1);skinStrip(a,b,0,.085);skinStrip(a,b,.94,1);prev=b;
     const pane=(u:number,v:number,offset:number):P=>{
       const p=windowAt(s,a+(b-a)*v,.085+u*.855);p[0]+=s*offset;return p;
     };
     // Finite thickness black ceramic border, not a second plate covering the opening.
     const edge=.016;const dv=Math.min(.09,.012/(b-a));
     for(const [u0,u1,v0,v1] of [[0,edge,0,1],[1-edge,1,0,1],[edge,1-edge,0,dv],[edge,1-edge,1-dv,1]])
       grid(body,detail?2:u1-u0<.05?1:3,detail?6:v1-v0<.10?1:4,(u,v)=>pane(u0+(u1-u0)*u,v0+(v1-v0)*v,.003),m.Ink,s<0);
     grid(body,detail?5:3,detail?16:6,(u,v)=>pane(edge+(1-2*edge)*u,dv+(1-2*dv)*v,.004),m.Window,s<0);
   }
   skinStrip(prev,hi,0,1);
   for(const t of [.04,.958]){
      const outline:P[]=[];for(let i=0;i<=20;i++)outline.push(windowAt(s,lo+(hi-lo)*i/20,t));
      curve(body,outline,.006,van?m.Ink:m.Alloy);
   }
 }
 // Roof crown and long curved front / rear windscreen patches.
 const roofA=van?-2.12:wagon?-1.75:-.70;
 const roofB=van?.64:wagon?.44:.34;
 for(const [a,b,material] of [[lo,roofA,m.Window],[roofA,roofB,m.Paint],[roofB,hi,m.Window]] as const){
    grid(body,detail?18:8,detail?24:10,(u,v)=>{
      const z=a+(b-a)*v,[,y]=windowAt(1,z,1),w=sample(roofSections,z,3),t=u*2-1;
      return [t*w,y+.038*(1-t*t),z];
    },material,true);
 }
 for(const z of [roofA,roofB]){
   const rail:P[]=[];for(let i=0;i<=12;i++){
     const t=i/6-1,w=sample(roofSections,z,3),y=sample(roofSections,z,4);rail.push([w*t,y+.040*(1-t*t),z]);}
   curve(body,rail,.013,m.Ink);
 }
 // The backlight no longer reads as blue paint: seats/headrests, parcel shelf,
 // van divider and (traffic only) a driver occupy real depths and occlude
 // one another as the camera passes. Fold them into the existing trim draw.
 const fabric=(p:P,sz:P,tone:number,r=.02)=>{
   // The traffic LOD pays for actual seats by avoiding dozens of bevel strips
   // on furniture behind tinted glass. Four octagonal rings keep the rounded
   // silhouette (60 triangles versus 108 in a subdivided rounded cube).
   let q:T.Mesh;
   if(!detail&&r>=.016){
     const xyz:number[]=[],tri:number[]=[];
     const outline=[[-.78,-1],[-1,-.72],[-1,.72],[-.78,1],[.78,1],[1,.72],[1,-.72],[.78,-1]];
     for(const [y,scale] of [[-.5,.82],[-.34,1],[.36,1],[.5,.78]]){
       for(const [x,z] of outline)xyz.push(x*sz[0]*.5*scale,y*sz[1],z*sz[2]*.5*scale);
     }
     for(let j=0;j<3;j++)for(let i=0;i<8;i++){
       const a=j*8+i,b=j*8+(i+1)%8;tri.push(a,b,b+8,a,b+8,a+8);
     }
     for(let i=1;i<7;i++)tri.push(0,i+1,i,24,24+i,25+i);
     const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
     g.setIndex(tri);g.computeVertexNormals();q=matMesh(body,g,m.Ink,p);
   }else q=box(body,p,sz,m.Ink,r);
   q.userData.trimColor=tone;return q;
 };
 const rearZ=van?-.25:wagon?-1.40:-1.10, seatZ=van?.24:.045;
 fabric([0,van?1.06:.967,rearZ-.04],[1.35,.052,van?.29:.48],0x383c3b);
 fabric([0,van?1.055:.957,.74],[1.39,.097,.40],0x353a3b,.035);
 if(van){fabric([0,1.43,-.66],[1.54,.89,.053],0x455054);}
 else{
   fabric([0,1.01,rearZ+.18],[1.31,.24,.14],0x596062,.045);
   for(const x of [-.39,.39])fabric([x,1.165,rearZ+.14],[.225,.154,.113],0x4d5656,.033);
 }
 for(const x of [-.374,.374]){
   const y=van?1.19:1.04;
   const back=fabric([x,y,seatZ],[.428,.344,.122],0x4b5155,.045);back.rotation.x=-.14;
   fabric([x,y+.175,seatZ-.025],[.124,.077,.053],0x6a7070,.01);
   fabric([x,y+.262,seatZ-.027],[.218,.133,.119],0x555d5e,.035);
 }
 if(!detail){
   // Silhouette only at this distance; warm/grey cloth and neutral skin tones.
   const h=van?1.57:1.355;
   fabric([.374,h-.21,seatZ+.123],[.34,.265,.17],0x485156,.048);
   const geo=new T.SphereGeometry(1,10,7);geo.scale(.087,.112,.094);
   const head=matMesh(body,geo,m.Ink,[.374,h,seatZ+.14]);head.userData.trimColor=0x9b8270;
   const cap=new T.SphereGeometry(1,10,4,0,2*Math.PI,0,Math.PI*.50);cap.scale(.091,.118,.10);
   matMesh(body,cap,m.Ink,[.374,h+.001,seatZ+.135]).userData.trimColor=0x493f38;
 }
 if(wagon) for(const s of [-1,1])curve(body,[[s*.51,1.70,-1.59],[s*.52,1.73,-1.1],[s*.51,1.73,-.13],[s*.5,1.68,.36]],.023,m.Ink);
 if(!van)box(body,[0,sample(roofSections,-.68,4)+.043,-.68],[.035,.056,.16],m.Ink,.011);

 // Front and rear fascias: recessed grille, distinct running-light signatures,
 // plate recess, brake lenses and low air diffuser.
 for(const s of [-1,1]){
   const z=zEnd*s,yt=yAt(z);
   // Follow the same deck crown and section width as skin()/the top patch.
   // Formerly the cap stopped 75 mm below the boot/bonnet, showing a black
   // slot across every car. The collision shell and wheelbase do not change.
   const capAt=(t:number,height:number):P=>{
     const h=Math.min(1,Math.max(0,height));
     const w=xAt(z)*sectionWidth(h);
     const crown=(.075*Math.cos(t*Math.PI*.5)+(s>0?(van?.012:.028)*Math.exp(-85*(Math.abs(t)*.5-.275)**2)*(1-Math.exp(-7*(z-1))):0))*h**3;
     return [t*w,sill(z)+(yt-sill(z))*h+crown,z+s*.010*(1-t*t)*(1-h)];
   };
   grid(body,detail?24:12,8,(u,v)=>capAt(u*2-1,v),m.Paint,s<0);
   // Four millimetres of layered reflector/optic on the actual curved fascia.
   // Wrap the near end onto the adjacent fender instead of a box standing in air.
   function fittedLamp(side:number,mat:T.Material,from:number,to:number,low:number,high:number,thickness:number){
     grid(body,detail?14:8,4,(u,v)=>{
       const inset=.019*Math.pow(Math.abs(v*2-1),5);
       const q=from+inset+u*(to-from-2*inset);
       const y=(s>0?.75:.70)+.14*q+
         (low+(high-low)*v)*(.105-.033*Math.min(1,Math.max(0,(q-.70)*3)));
       const k=Math.max(0,Math.min(1,(q-.82)/.22)),blend=k*k*(3-2*k);
       const p=q<=1?capAt(side*q,y):skin(side,s*(zEnd-(q-1)*1.12),y);
       p[0]+=side*thickness*blend;p[2]+=s*thickness*(1-blend);
       return p;
     },mat,side!==s);
   }
   box(body,[0,.332,z+s*.002],[1.32,.115,.077],m.Ink,.034);
   if(s>0){
     const grillLow=van?.315:.31,grillHigh=van?.95:wagon?.91:.86;
     const grillWide=van?.75:wagon?.64:.52;
     function intake(u:number,v:number,shell:boolean):P{
       const taper=1.-.19*Math.pow(Math.abs(v*2-1),3);
       const p=capAt((u*2-1)*grillWide*taper,grillLow+(grillHigh-grillLow)*v*(shell?1:.90)+(shell?0:.035));
       p[2]+=shell?.003:.0045;return p;
     }
     grid(body,14,5,(u,v)=>intake(u,v,true),m.Alloy);
     grid(body,14,5,(u,v)=>intake(.035+.93*u,v,false),m.Ink);
     const bars=van?4:wagon?5:3;
     for(let j=0;j<bars;j++){
       grid(body,12,1,(u,v)=>{
         const p=intake(.05+.9*u,(j+.38+v*.15)/bars,false);p[2]+=.0015;return p;
       },m.Alloy);
     }
     for(const side of [-1,1]){
       fittedLamp(side,m.Ink,.465,1.109,-1,1,.003);
       fittedLamp(side,m.Alloy,.481,1.092,-.85,.85,.005);
       fittedLamp(side,m.Head,.494,van?.841:.785,-.72,van?.59:.48,.007);
       fittedLamp(side,m.Head,.494,1.065,van?.63:.45,.84,.0075);
       fittedLamp(side,side>0?m.SignalLeft:m.SignalRight,.854,1.074,-.57,.14,.008);
       box(body,[side*.55,.425,z+.025],[.22,.071,.036],m.Ink,.009);
     }
   }else{
     for(const side of [-1,1]){
       fittedLamp(side,m.Ink,.486,1.128,-1,1,.003);
       fittedLamp(side,m.Lens,.498,1.114,-.84,.85,.005);
       fittedLamp(side,m.Tail,van?.727:.505,1.09,-.70,van?.09:-.12,.007);
       fittedLamp(side,m.Tail,van?.727:.538,wagon?.943:.861,.04,van?.69:.62,.0075);
       fittedLamp(side,side>0?m.SignalLeft:m.SignalRight,.873,1.08,.025,.59,.008);
       box(body,[side*.55,.395,z-.034],[.22,.032,.022],m.Lens,.008);
     }
     box(body,[0,.582,z-.015],[.53,.155,.042],m.Ink,.013);
     box(body,[0,.583,z-.043],[.477,.108,.014],m.Plate,.005);
     // Dual exhaust mouth geometry on the lower valance.
     for(const side of [-1,1]){
       const e=matMesh(body,new T.CylinderGeometry(.036,.045,.067,detail?14:8),m.Alloy,[side*.524,.296,z-.004]);e.rotation.x=Math.PI/2;
       const q=matMesh(body,new T.CircleGeometry(.028,12),m.Ink,[side*.524,.296,z-.04]);q.rotation.y=Math.PI;
     }
   }
 }

 // Alloy spokes sit inside actual tyre sidewalls; the wheel rims never use body paint.
 // Tyres use a revolved toroidal profile with a rounded shoulder and visible sidewall.
 for(const s of [-1,1])for(const z of [axle,-axle]){
   const h=new T.Group();h.position.set(s*(wide-.076),wheelR,z);model.add(h);hubs.push(h);
   const rr=wheelR,sections=detail?40:22;
   const contour=[ [.206,-.106],[.272,-.109],[rr-.03,-.095],[rr,-.062],[rr,.062],[rr-.03,.095],[.272,.109],[.206,.106],[.206,-.106] ];
   const tyre=matMesh(h,new T.LatheGeometry(contour.map(p=>new T.Vector2(...p)),sections),m.Tyre);
   tyre.rotation.z=-Math.PI/2;
   const rim=matMesh(h,new T.CylinderGeometry(.207,.207,.174,sections,1),m.Ink);
   rim.rotation.z=Math.PI/2;
   const edge=matMesh(h,new T.TorusGeometry(.192,.013,5,sections),m.Alloy,[s*.102,0,0]);edge.rotation.y=Math.PI/2;
   // Dark well and dished wheel center, swept tapered spoke pair and inner
   // brake rotor. Geometry remains shared and wheel footprint is unchanged.
   const inner=matMesh(h,new T.CylinderGeometry(.166,.166,.012,sections),m.Ink,[s*.091,0,0]);inner.rotation.z=Math.PI/2;
   const disk=matMesh(h,new T.CylinderGeometry(van?.112:.138,van?.112:.138,.010,detail?24:14),m.Ink,[s*.07,0,0]);disk.rotation.z=Math.PI/2;
   const spokeN=van?6:wagon?7:5,spans=van?[0]:[-.065,.065];
   for(let i=0;i<spokeN;i++){
      const a=i*Math.PI*2/spokeN;
      for(const spread of detail?spans:[0]){
       const radial=(t:number,u:number):P=>{
        const angle=a+spread*(.1+.9*t)+(wagon?.15:.10)*t;
        const r=.068+.119*t,half=van?.035:.024-.010*t;
        return [s*(.113-.010*t*t),r*Math.cos(angle)+half*u*Math.sin(angle),r*Math.sin(angle)-half*u*Math.cos(angle)];
       };
       grid(h,3,detail?8:4,(u,v)=>radial(v,u*2-1),m.Alloy,s<0);
      }
   }
   const center=matMesh(h,new T.CylinderGeometry(.047,.052,.035,16),m.Alloy,[s*.113,0,0]);center.rotation.z=Math.PI/2;
   if(detail)for(let i=0;i<5;i++){
     const a=i*Math.PI*2/5;
     const nut=matMesh(h,new T.CylinderGeometry(.0065,.0065,.008,6),m.Ink,[s*.135,.032*Math.cos(a),.032*Math.sin(a)]);nut.rotation.z=Math.PI/2;
   }
 }
 // Collapse each material into a single indexed buffer. Traffic shares these immutable
 // buffers with every clone; carfx allocates private vertex buffers only on a collision.
 function bake(group:T.Group, wheel=false){
   group.updateWorldMatrix(true,true);
   const inverse=group.matrixWorld.clone().invert();
   const batches=new Map<T.Material,T.BufferGeometry[]>();
   for(const o of group.children){
     if(!(o instanceof T.Mesh))continue;
     const geom=o.geometry.clone().applyMatrix4(inverse.clone().multiply(o.matrixWorld));
     for(const name of Object.keys(geom.attributes))if(name!=='position'&&name!=='normal'&&!(name==='color'&&o.material===m.Ink))geom.deleteAttribute(name);
     if(!geom.index)geom.setIndex(Array.from({length:geom.attributes.position.count},(_,i)=>i));
     const material=o.material as T.Material;
     if(material===m.Ink&&!geom.getAttribute('color')){
       const tone=new T.Color(o.userData.trimColor??0x11161c),n=geom.getAttribute('position').count;
       const rgb=new Uint8Array(n*3);
       for(let j=0;j<n;j++){rgb[j*3]=Math.round(tone.r*255);rgb[j*3+1]=Math.round(tone.g*255);rgb[j*3+2]=Math.round(tone.b*255);}
       geom.setAttribute('color',new T.Uint8BufferAttribute(rgb,3,true));
     }
     const list=batches.get(material)??[];list.push(geom);batches.set(material,list);
   }
   const children=group.children.filter(o=>o instanceof T.Mesh);
   for(const c of children){group.remove(c);(c as T.Mesh).geometry.dispose();}
   for(const [mat,geos] of batches){
     const g=mergeGeometries(geos,false);
     if(g){const shared=mergeVertices(g,.00005);g.dispose();const mesh=matMesh(group,shared,mat);mesh.userData.carFxWheel=wheel;}
     for(const geo of geos)geo.dispose();
   }
 }
 bake(body);
 for(const h of hubs)bake(h,true);
 if(!detail){
   model.updateWorldMatrix(true,true);
   const all=[body,...hubs];
   for(const a of all)for(const mesh of [...a.children])model.attach(mesh);
   for(const a of all)model.remove(a);
   bake(model);trafficCache.set(id,model);
   return {model:model.clone(true),hubs:[]};
 }
 return {model,hubs};
}
const trafficCache=new Map<RoadCarId,T.Group>();
