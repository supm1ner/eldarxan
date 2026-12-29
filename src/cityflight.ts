import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

/** A small original civil twinjet. Fuselage loft, swept tapered wings and
 * winglets, nacelle lips / fan inlets and a painted tail read as one silhouette. */
export function airlinerModel(){
 const group=new T.Group();group.name="city/civil-airliner";
 const list:T.BufferGeometry[]=[];
 const white=0x9ca8b5,gun=0x45596b,belly=0x344c65,stripe=0x586f87,fin=0x385c83,glass=0x263645;
 function finish(source:T.BufferGeometry,color:number,loc:T.Vector3=new T.Vector3(),rot:number=0){
   let g=source;if(g.index){g=g.toNonIndexed();source.dispose();}g.rotateX(rot);g.translate(loc.x,loc.y,loc.z);
   g.deleteAttribute("uv");
   const cols=[],n=g.getAttribute("normal"),colorLinear=new T.Color(color);
   for(let i=0;i<n.count;i++){
     const l=.66+.15*n.getY(i)+.08*n.getX(i)+.10*n.getZ(i);cols.push(colorLinear.r*l,colorLinear.g*l,colorLinear.b*l);
   }
   g.setAttribute("color",new T.Float32BufferAttribute(cols,3));list.push(g);
 }
 function poly(coords:number[],color:number){
   const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(coords,3));g.computeVertexNormals();finish(g,color);
 }
 type Section=[number,number,number,number]; // z, half width, half height, centre y
 const rings:Section[]=[[-15.1,.10,.10,.64],[-13.55,.47,.58,.47],[-10.3,1.04,1.06,.16],[-7.4,1.28,1.34,.04],[6.8,1.3,1.37,.04],[9.85,1.22,1.28,.01],[11.7,1.06,1.07,-.04],[13.2,.72,.72,-.16],[14.25,.25,.30,-.18],[14.55,.025,.025,-.18]];
 const sectionPoint=(ring:Section,a:number)=>[ring[1]*Math.cos(a),ring[3]+Math.sin(a)*ring[2],ring[0]];
 for(let i=1;i<rings.length;i++)for(let j=0;j<20;j++){
   const a=j*Math.PI/10,b=(j+1)*Math.PI/10;
   const A=sectionPoint(rings[i-1],a),B=sectionPoint(rings[i-1],b),C=sectionPoint(rings[i],b),D=sectionPoint(rings[i],a),y=Math.sin((a+b)*.5);
   poly([...A,...B,...D,...B,...C,...D],y<-.33?belly:y<-.06?stripe:white);
 }
 for(const s of [-1,1]){
   const wingQuad=(A:number[],B:number[],C:number[],D:number[],col:number)=>poly([...A,...B,...C,...A,...C,...D],col);
   wingQuad([s*.75,-.25,4.35],[s*6.35,-.32,1.2],[s*6.35,-.32,-2.62],[s*.75,-.22,-4.32],white);
   wingQuad([s*6.35,-.32,1.2],[s*14.15,.42,-3.9],[s*14.0,.41,-5.18],[s*6.35,-.32,-2.62],white);
   wingQuad([s*14.15,.42,-3.9],[s*14.51,1.53,-4.64],[s*14.48,1.48,-5.22],[s*14.0,.41,-5.18],fin);
   // Stronger, darker fillet and distinct short flap canoes under the trailing edge.
   wingQuad([s*.94,-.35,1.12],[s*3.35,-.35,-.95],[s*3.35,-.35,-3.55],[s*.94,-.33,-5.13],gun);
   for(const span of [4.1,7.1])finish(new T.CapsuleGeometry(.11,.87,2,6),gun,new T.Vector3(s*span,-.43,-2.55),Math.PI/2);
   wingQuad([s*.42,.63,-9.6],[s*5.45,.82,-12.63],[s*5.18,.86,-14.38],[s*.43,.72,-13.22],white);
   // Pod has an actual dark inlet/recess and a spinner, not a closed cylinder.
   wingQuad([s*4.85,-.26,1.62],[s*4.85,-1.03,1.49],[s*4.85,-1.08,-1.02],[s*4.85,-.25,-1.0],gun);
   finish(new T.CylinderGeometry(.70,.56,3.54,16,1,true),white,new T.Vector3(s*4.85,-1.14,.91),Math.PI/2);
   finish(new T.TorusGeometry(.652,.062,5,16),white,new T.Vector3(s*4.85,-1.14,2.68));
   finish(new T.CircleGeometry(.65,16),0x212a34,new T.Vector3(s*4.85,-1.14,2.61));
   finish(new T.ConeGeometry(.15,.21,9),stripe,new T.Vector3(s*4.85,-1.14,2.67),Math.PI/2);
   finish(new T.CircleGeometry(.55,16),glass,new T.Vector3(s*4.85,-1.14,-.84),Math.PI);
   // Passenger windows sit on the curve, with aisle gaps at the actual doors.
   for(let i=0;i<20;i++){if(i===7||i===18)continue;const z=-7.65+i*.78,x=s*(z< -7.4?1.245:1.276);
     wingQuad([x,.32,z-.112],[x,.60,z-.112],[x,.60,z+.115],[x,.32,z+.115],glass);}
   wingQuad([s*1.04,.55,10.96],[s*.95,.79,10.88],[s*.63,.75,12.13],[s*.75,.47,12.38],glass);
   wingQuad([s*.75,.47,12.38],[s*.63,.75,12.13],[s*.09,.79,12.46],[s*.12,.56,12.91],glass);
 }
 poly([0,.8,-7.42,0,5.08,-12.53,0,5.03,-14.54,0,.8,-7.42,0,5.03,-14.54,0,.83,-14.89],fin);
 poly([.009,3.41,-11.27,.009,3.96,-11.8,.009,3.18,-14.64,.009,3.41,-11.27,.009,3.18,-14.64,.009,2.58,-14.55],white);
 const combined=mergeGeometries(list)!;for(const g of list)g.dispose();
 const body=new T.Mesh(combined,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}));group.add(body);
 const lamp=(x:number,y:number,z:number,color:number,r:number)=>{
   const m=new T.Mesh(new T.SphereGeometry(r,8,6),new T.MeshBasicMaterial({color,toneMapped:false,fog:false}));
   m.position.set(x,y,z);group.add(m);return m;
 };
 lamp(14.20,.56,-4.49,0xee4238,.27);lamp(-14.20,.56,-4.49,0x68d49b,.27);
 const strobes=[lamp(-14.10,.47,-5.01,0xd7e6ff,.31),lamp(14.10,.47,-5.01,0xd7e6ff,.31),lamp(0,.66,-15.05,0xd7e6ff,.23)];
 const anti=lamp(0,-1.32,1.3,0xe85241,.18);
 return {group,body,strobes,anti};
}
export function civilFlyover(parent:T.Group){
 const {group:a,body,strobes,anti}=airlinerModel();a.visible=false;parent.add(a);
 const media=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):undefined;
 let tick=0,cycle=-1,anchorX=0,anchorZ=0,sign=1;
 return(dt:number,x:number,z:number)=>{
   tick+=Math.max(0,dt);const c=Math.floor(tick/96),phase=tick%96;
   if(c!==cycle){cycle=c;anchorX=x;anchorZ=z;sign=c%2?1:-1;}
   const travel=(phase-12)*68;
   a.position.set(anchorX+sign*travel,167+Math.sin(phase*.04)*4,anchorZ-238-travel*.13);
   a.rotation.set(0,Math.atan2(sign,-.13),.04*sign,"YXZ");
   const range=Math.hypot(a.position.x-x,a.position.z-z);
   a.visible=phase<27&&range<630;
   body.material.color.setScalar(.23+.53*(1-T.MathUtils.smoothstep(range,210,630)));
   const pulse=phase%1.35;
   for(const s of strobes)s.visible=media?.matches?false:pulse<.075;
   anti.visible=media?.matches?false:phase%1.65<.12;
 };
}
