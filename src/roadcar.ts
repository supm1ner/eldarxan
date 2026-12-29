import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type RoadCarId = 'sedan'|'wagon'|'van';
type P=[number,number,number];
type Profile=[number,number,number,number]; // z, shoulder width, shoulder height, sill height
type Roof=[number,number,number,number,number]; // z, base width, base y, upper width, upper y
const materials=()=>{
 const colors={Paint:0x798ba0,Window:0x132b39,Ink:0x11161c,Head:0xdae7ed,Tail:0x9b1018,Plate:0xc4ced2,Tyre:0x121417,Alloy:0xa8b4bc,Lens:0x713228,SignalLeft:0x6a4728,SignalRight:0x6a4728};
 const m={} as Record<keyof typeof colors,T.MeshStandardMaterial>;
 for(const name of Object.keys(colors) as (keyof typeof colors)[]){
   const material=new T.MeshStandardMaterial({color:colors[name], roughness:name==='Paint'?.26:name==='Window'?.11:name==='Tyre'?.86:name==='Alloy'?.28:.42,
     metalness:name==='Paint'?.55:name==='Alloy'?.68:name==='Window'?.45:.14});
   material.name=name;
   if(name==='Tail'){material.emissive.set(0xff1621);material.emissiveIntensity=.45;}
   if(name==='Head'){material.emissive.set(0xc8e9ff);material.emissiveIntensity=.36;}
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
   return matMesh(group,new T.TubeGeometry(c,Math.max(points.length*2,detail?12:6),r,detail?5:3,false),mat);
 }
 const xAt=(z:number)=>sample(bodySections,z,1),yAt=(z:number)=>sample(bodySections,z,2);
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
   const x=w*(.945+.08*Math.sin(Math.PI*v)-.085*Math.pow(v,7));
   return [s*x,bottom+(y-bottom)*v,z];
 }
 for(const s of [-1,1]){
   grid(body,detail?9:5,detail?140:66,(u,v)=>skin(s,zAt(v),u),m.Paint,s<0);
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
   const lineZ=detail?[-.96,.44]:[-.96,.44];
   for(const z of lineZ){
      const points:P[]=[];for(let i=0;i<=8;i++){
        const [x,y]=skin(s,z,.11+i*.108);points.push([x+s*.002,y,z]);
      }
      curve(body,points,.0037,m.Ink);
   }
   const rocker:P[]=[];for(let i=0;i<12;i++){
     const z=-1.00+2*i/11,[x,y]=skin(s,z,.15);rocker.push([x+s*.006,y,z]);
   }
   curve(body,rocker,.008,m.Paint);
   for(const z of [-.7,.69]){
     const [x,y]=skin(s,z,.87);
     box(body,[x+s*.013,y,z],[.022,.029,.20],m.Ink,.009);
     box(body,[x+s*.026,y+.003,z],[.015,.013,.15],m.Alloy,.006);
   }
   const mz=van?.78:.52;
   const ly=van?1.34:1.15;
   box(body,[s*.884,ly-.035,mz],[.16,.062,.075],m.Ink,.025);
   box(body,[s*.945,ly,mz],[.18,.12,.25],m.Paint,.045);
   box(body,[s*.951,ly,mz-.116],[.124,.086,.016],m.Window,.007);
 }
 // Body crown is slightly domed; the hood character line and rising rear deck
 // are part of the same smooth skin rather than a flat horizontal cuboid.
 grid(body,detail?18:10,detail?98:38,(u,v)=>{
   const z=zAt(v),x=(u*2-1)*xAt(z)*.86,y=yAt(z)+.075*Math.cos((u-.5)*Math.PI);
   const ridge=z>1?.014*Math.exp(-25*(Math.abs(u-.5)-.28)**2):0;
   return [x,y+ridge,z];
 },m.Paint,true);

 // Cabin glass surfaces. The tinted windows are shaped around the car,
 // then cut into clearly separated door windows and highlighted by narrow trim.
 const lo=roofSections[0][0],hi=roofSections[roofSections.length-1][0];
 function windowAt(side:number,z:number,t:number):P{
   const w=sample(roofSections,z,1),y=sample(roofSections,z,2),u=sample(roofSections,z,3),v=sample(roofSections,z,4);
   return [side*(w+(u-w)*t+.016*Math.sin(t*Math.PI)),y+(v-y)*t,z];
 }
 const first=van?-2.01:wagon?-1.94:-1.36,last=van?1.03:1.00;
 for(const s of [-1,1]){
   grid(body,7,detail?62:32,(u,v)=>windowAt(s,lo+(hi-lo)*v,u),m.Ink,s<0);
   const panes=van?[[-.83,.21],[.27,.92]]:wagon?[[first,-1.03],[-.97,-.26],[-.19,last]]:[[first,-.93],[-.88,-.25],[-.19,last]];
   for(const [a,b] of panes)grid(body,5,detail?18:9,(u,v)=>{
      const p=windowAt(s,a+(b-a)*v,.085+u*.82);p[0]+=s*.006;return p;
   },m.Window,s<0);
   if(van)grid(body,4,15,(u,v)=>{
     const p=windowAt(s,lo+.02+1.29*v,.035+.93*u);p[0]+=s*.007;return p;
   },m.Paint,s<0);
   for(const t of [.04,.958]){
      const outline:P[]=[];for(let i=0;i<=20;i++)outline.push(windowAt(s,lo+(hi-lo)*i/20,t));
      curve(body,outline,.009,m.Alloy);
   }
 }
 // Roof crown and long curved front / rear windscreen patches.
 const roofA=van?-2.12:wagon?-1.75:-.78;
 const roofB=van?.64:wagon?.44:.39;
 for(const [a,b,material] of [[lo,roofA,m.Window],[roofA,roofB,m.Paint],[roofB,hi,m.Window]] as const){
    grid(body,detail?18:10,detail?24:12,(u,v)=>{
      const z=a+(b-a)*v,[,y]=windowAt(1,z,1),w=sample(roofSections,z,3),t=u*2-1;
      return [t*w,y+.038*(1-t*t),z];
    },material,true);
 }
 for(const z of [roofA,roofB]){
   const rail:P[]=[];for(let i=0;i<=12;i++){
     const t=i/6-1,w=sample(roofSections,z,3),y=sample(roofSections,z,4);rail.push([w*t,y+.040*(1-t*t),z]);}
   curve(body,rail,.013,m.Ink);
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
     const w=xAt(z)*(.945+.08*Math.sin(Math.PI*h)-.085*Math.pow(h,7));
     const crown=(.075*Math.cos(t*Math.PI*.5)+(s>0?.014*Math.exp(-25*(Math.abs(t)*.5-.28)**2):0))*h**3;
     return [t*w,sill(z)+(yt-sill(z))*h+crown,z+s*.010*(1-t*t)*(1-h)];
   };
   grid(body,detail?24:14,8,(u,v)=>capAt(u*2-1,v),m.Paint,s<0);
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
     box(body,[0,.556+(van?.06:0),z+.016],[.67,.19,.063],m.Ink,.043);
     for(let i=0;i<(detail?8:4);i++){
       const n=detail?8:4;box(body,[.61*(i/(n-1)-.5),.558+(van?.06:0),z+.055],[.013,.147,.01],m.Alloy,.005);
     }
     for(const side of [-1,1]){
       fittedLamp(side,m.Ink,.465,1.109,-1,1,.003);
       fittedLamp(side,m.Alloy,.481,1.092,-.85,.85,.005);
       fittedLamp(side,m.Head,.499,.748,-.61,.48,.007);
       fittedLamp(side,m.Head,.500,1.065,.51,.73,.0075);
       fittedLamp(side,side>0?m.SignalLeft:m.SignalRight,.854,1.074,-.57,.14,.008);
       box(body,[side*.55,.425,z+.025],[.22,.071,.036],m.Ink,.009);
     }
   }else{
     for(const side of [-1,1]){
       fittedLamp(side,m.Ink,.486,1.128,-1,1,.003);
       fittedLamp(side,m.Lens,.498,1.114,-.84,.85,.005);
       fittedLamp(side,m.Tail,.514,1.09,-.63,-.16,.007);
       fittedLamp(side,m.Tail,.554,.845,.08,.51,.0075);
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
   const inner=matMesh(h,new T.CylinderGeometry(.143,.143,.015,sections),m.Ink,[s*.083,0,0]);inner.rotation.z=Math.PI/2;
   for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5;
      for(const spread of detail?[-.09,.09]:[0]){
        // The forked spokes widen as they approach the outer lip.
        const rad=a+spread,spoke=box(h,[s*.103,.117*Math.cos(rad),.117*Math.sin(rad)],[.024,.155,detail?.027:.038],m.Alloy,.006);
        spoke.rotation.x=rad;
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
     for(const name of Object.keys(geom.attributes))if(name!=='position'&&name!=='normal')geom.deleteAttribute(name);
     if(!geom.index)geom.setIndex(Array.from({length:geom.attributes.position.count},(_,i)=>i));
     const material=o.material as T.Material;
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
