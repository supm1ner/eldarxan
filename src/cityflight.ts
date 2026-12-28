// Civil passenger airliner: occasional distant approach flyover, no mechanics.
import * as T from "three";
export function civilFlyover(parent:T.Group){
 const a=new T.Group();parent.add(a);
 const body=new T.MeshBasicMaterial({color:0x545d6a});
 const wing=new T.MeshBasicMaterial({color:0x39434e});
 const dark=new T.MeshBasicMaterial({color:0x27303b});
 const fuselage=new T.Mesh(new T.CapsuleGeometry(1.17,25,6,12),body);fuselage.rotation.x=Math.PI/2;a.add(fuselage);
 function surface(coords:number[],mat:T.Material){
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(coords,3));g.computeVertexNormals();
  const m=new T.Mesh(g,mat);m.material.side=T.DoubleSide;a.add(m);
 }
 for(const side of [-1,1]){
  surface([0,-.27,4,side*14,-.18,-3,side*14,-.18,-5,0,-.27,4,side*14,-.18,-5,0,-.27,-5],wing);
  surface([0,.38,-11,side*5.3,.43,-14,side*5.3,.43,-15.6,0,.38,-11,side*5.3,.43,-15.6,0,.38,-14.6],wing);
  const e=new T.Mesh(new T.CylinderGeometry(.74,.74,3.9,12),dark);e.rotation.x=Math.PI/2;e.position.set(side*4.8,-1.02,-.2);a.add(e);
 }
 surface([0,1.1,-8.8,0,5.25,-13.55,0,5.2,-16.1,0,1.1,-8.8,0,5.2,-16.1,0,1.1,-15.4],wing);
 const light=(x:number,y:number,z:number,color:number,r=.23)=>{
   const o=new T.Mesh(new T.SphereGeometry(r,6,6),new T.MeshBasicMaterial({color,fog:false,toneMapped:false}));o.position.set(x,y,z);a.add(o);return o;
 };
 // +Z is the nose, so the port wing is local +X. Position lights
 // retain their tiny emissive cores at long range, rather than vanishing in fog.
 light(14,-.16,-4,0xfb2923,.62);light(-14,-.16,-4,0x55fa9c,.62);
 const white1=light(-14,-.24,-5,0xffffff,.62),white2=light(14,-.24,-5,0xffffff,.62),tail=light(0,.2,-14.8,0xffffff,.42);
 const anti=light(0,-1.2,2,0xff4841,.42);
 a.visible=false;
 let tick=0,cycle=-1,anchorX=0,anchorZ=0,sign=1;
 return (dt:number,x:number,z:number)=>{
  tick+=Math.max(0,dt);const c=Math.floor(tick/96),phase=tick%96;
  if(c!==cycle){cycle=c;anchorX=x;anchorZ=z;sign=c%2?1:-1;}
  const travel=(phase-12)*68;
  a.position.set(anchorX+sign*travel,167+Math.sin(phase*.04)*4,anchorZ-238-travel*.13);
  a.rotation.y=Math.atan2(sign,-.13);
  a.visible=phase<27&&Math.hypot(a.position.x-x,a.position.z-z)<630;
  const pulse=phase%1.05;white1.visible=white2.visible=tail.visible=pulse<.13||(pulse>.2&&pulse<.28);anti.visible=phase%1.45<.16;
 };
}
