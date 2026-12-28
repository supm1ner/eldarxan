import * as T from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {MOBILITY_SPECS,type MobilityId,type MobilityPoint,type MobilityPose} from "./mobility";
type Wheel={group:T.Group;radius:number};
type XYZ=[number,number,number];
/** Original low-cost 3D models. Local -Z means forward, like city yaw zero. */
export function createMobilityVisual(id:MobilityId){
  const root=new T.Group(),body=new T.Group();root.name="mobility-"+id;root.add(body);
  const paint=new T.MeshStandardMaterial({color:id==="gyro"?0x263c58:id==="scooter"?0x243136:0x34415a,metalness:.45,roughness:.34});
  const frame=new T.MeshStandardMaterial({color:0x242a2e,metalness:.45,roughness:.54});
  const alloy=new T.MeshStandardMaterial({color:0x9eaeb9,metalness:.66,roughness:.36});
  const rubber=new T.MeshStandardMaterial({color:0x17191c,roughness:.96});
  const pad=new T.MeshStandardMaterial({color:0x32383f,roughness:.88});
  const accent=new T.MeshStandardMaterial({color:0xa8fa42,metalness:.14,roughness:.38});
  const whiteLight=new T.MeshStandardMaterial({color:0xe0f6ff,emissive:0x9ad7ff,emissiveIntensity:1.5,roughness:.3});
  const redLight=new T.MeshStandardMaterial({color:0x972b2d,emissive:0xf52924,emissiveIntensity:.9});
  const coat=new T.MeshStandardMaterial({color:0x253b50,roughness:.85});
  const coatPanel=new T.MeshStandardMaterial({color:0x778c9d,roughness:.8});
  const jeans=new T.MeshStandardMaterial({color:0x2b3039,roughness:.91});
  const skin=new T.MeshStandardMaterial({color:0xcfa587,roughness:.72});
  const helmet=new T.MeshStandardMaterial({color:0x252f3d,metalness:.12,roughness:.46});
  const wheels:Wheel[]=[];
  let frontFork:T.Group|undefined;
  const parts=new Set<T.Material>();
  function mesh(parent:T.Object3D,geo:T.BufferGeometry,mat:T.Material,x=0,y=0,z=0){
    const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);parts.add(mat);return m;
  }
  function box(parent:T.Object3D,w:number,h:number,d:number,mat:T.Material,x:number,y:number,z:number,round=0){
    const geo=round?new RoundedBoxGeometry(w,h,d,2,Math.min(round,w/2,h/2,d/2)):new T.BoxGeometry(w,h,d);
    return mesh(parent,geo,mat,x,y,z);
  }
  function rod(parent:T.Object3D,a:XYZ,b:XYZ,r:number,mat:T.Material){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),v=to.clone().sub(from);
    const m=mesh(parent,new T.CylinderGeometry(r,r,v.length(),10),mat);
    m.position.copy(from).add(to).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m;
  }
  function limb(parent:T.Object3D,a:XYZ,b:XYZ,r:number,mat:T.Material){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),v=to.clone().sub(from);
    const m=mesh(parent,new T.CapsuleGeometry(r,Math.max(.025,v.length()-r*1.65),4,8),mat);
    m.position.copy(from).add(to).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m;
  }
  function wheel(parent:T.Object3D,x:number,y:number,z:number,r:number,w:number,spokes=false){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);wheels.push({group:g,radius:r});
    if(spokes){
      const tire=mesh(g,new T.TorusGeometry(r-w*.38,w*.38,8,28),rubber);tire.rotation.y=Math.PI/2;
      const axle=mesh(g,new T.CylinderGeometry(r*.19,r*.19,w+.045,14),frame);axle.rotation.z=Math.PI/2;
    }else{
      const tyre=mesh(g,new T.CylinderGeometry(r,r,w,24,1),rubber);tyre.rotation.z=Math.PI/2;
    }
    // Raised sidewalls and compact visible metal hubs, not opaque primitive discs.
    for(const sign of [-1,1]){
      const ring=mesh(g,new T.TorusGeometry(r*.78,r*.055,5,22),alloy,sign*(w/2+.005),0,0);ring.rotation.y=Math.PI/2;
      if(spokes){
        for(let i=0;i<5;i++){
          const a=i*Math.PI/5;
          const spoke=box(g,.012,r*1.46,.013,alloy,sign*(w/2+.009),0,0);spoke.rotation.x=a;
        }
        const hub=mesh(g,new T.CylinderGeometry(r*.23,r*.23,.025,12),frame,sign*(w/2+.013),0,0);hub.rotation.z=Math.PI/2;
      }else{
        const rim=mesh(g,new T.CylinderGeometry(r*.56,r*.56,.013,18),alloy,sign*(w/2+.006),0,0);rim.rotation.z=Math.PI/2;
        const hub=mesh(g,new T.CylinderGeometry(r*.25,r*.25,.018,12),paint,sign*(w/2+.016),0,0);hub.rotation.z=Math.PI/2;
      }
    }
    for(let n=0;n<12;n++){
      const a=n*Math.PI/6;
      const tread=box(g,w*.82,.008,r*.13,pad,0,Math.cos(a)*r,Math.sin(a)*r);tread.rotation.x=a;
    }
    return g;
  }
  function foot(x:number,y:number,z:number){
    box(body,.135,.095,.245,rubber,x,y,z,.032);
    box(body,.138,.022,.246,alloy,x,y-.048,z,.008);
  }
  function rider(seated:boolean,feet:readonly XYZ[],hands:readonly XYZ[]){
    const hipY=seated?.78:1.02,shoulderY=seated?1.13:1.48,hipZ=seated?.11:.13,shoulderZ=seated?.06:.035;
    // Tailored winter jacket, sleeves, trousers and a restrained original helmet.
    const jacket=box(body,.36,shoulderY-hipY+.18,.23,coat,0,(hipY+shoulderY)/2,hipZ-.045,.075);
    jacket.rotation.x=seated?-.06:-.12;
    box(body,.30,.065,.242,coatPanel,0,shoulderY-.05,shoulderZ,.02);
    box(body,.022,.34,.016,accent,0,(hipY+shoulderY)/2,hipZ-.17,.006);
    const headY=shoulderY+.28;
    const hz=shoulderZ-.045;
    rod(body,[0,shoulderY-.015,shoulderZ],[0,headY-.075,hz],.058,skin);
    box(body,.16,.082,.15,coat,0,shoulderY+.055,hz,.026);
    mesh(body,new T.SphereGeometry(.128,16,12),skin,0,headY,hz);
    // Concentric shell avoids intersecting cap and head surfaces.
    mesh(body,new T.SphereGeometry(.151,18,12,0,Math.PI*2,0,Math.PI*.54),helmet,0,headY,hz);
    box(body,.245,.028,.13,helmet,0,headY+.015,hz-.147,.012);
    for(const side of [-1,1])mesh(body,new T.SphereGeometry(.009,7,5),frame,side*.039,headY-.045,hz-.113);
    mesh(body,new T.SphereGeometry(.022,9,6),skin,0,headY-.068,hz-.109);
    for(const [index,side] of [-1,1].entries()){
      const hip:[number,number,number]=[side*.10,hipY-.07,hipZ];
      const f=feet[index];
      const knee:XYZ=seated?[side*.117,.62,-.32]:[f[0],(hipY+f[1])*.51,f[2]-.045];
      limb(body,hip,knee,.081,jeans);limb(body,knee,[f[0],f[1]+.08,f[2]],.068,jeans);foot(...f);
      const shoulder:XYZ=[side*.195,shoulderY-.10,shoulderZ];
      const hand=hands[index];const elbow:XYZ=[side*.24,(shoulder[1]+hand[1])*.5-.055,(shoulder[2]+hand[2])*.5+.045];
      limb(body,shoulder,elbow,.058,coat);limb(body,elbow,hand,.051,coat);
      mesh(body,new T.SphereGeometry(.055,9,7),rubber,...hand);
    }
  }
  const boost=new T.Group();boost.name="fictional-boost";body.add(boost);boost.visible=false;
  if(id==="gyro"){
    box(body,.63,.10,.32,paint,0,.155,0,.048);
    box(body,.30,.032,.25,pad,-.14,.218,0,.022);
    box(body,.30,.032,.25,pad,.14,.218,0,.022);
    for(const side of [-1,1]){
      wheel(body,side*.36,.145,0,.145,.13,false);
      box(body,.145,.028,.20,paint,side*.36,.285,0,.012);
      box(body,.12,.023,.018,whiteLight,side*.20,.155,-.171,.007);
      box(body,.10,.024,.014,redLight,side*.20,.155,.17,.006);
    }
    box(body,.12,.035,.10,accent,0,.224,0,.018);
    rider(false,[[-.14,.275,-.015],[.14,.275,.015]],[[-.31,1.02,.035],[.31,1.02,.035]]);
  }else if(id==="scooter"){
    wheel(body,0,.13,.44,.13,.062,false);
    frontFork=new T.Group();frontFork.position.set(0,.13,-.52);body.add(frontFork);
    wheel(frontFork,0,0,0,.13,.062,false);
    box(body,.20,.105,.91,paint,0,.153,.02,.05);
    box(body,.18,.024,.76,pad,0,.221,.045,.012);
    box(body,.175,.065,.13,redLight,0,.178,.485,.016);
    rod(frontFork,[-.055,.05,.005],[-.055,.28,.052],.024,alloy);
    rod(frontFork,[.055,.05,.005],[.055,.28,.052],.024,alloy);
    rod(frontFork,[0,.24,.053],[0,.97,.16],.034,paint);
    const handle:XYZ=[0,.97,.16];
    rod(frontFork,[-.28,handle[1],handle[2]],[.28,handle[1],handle[2]],.025,alloy);
    for(const side of [-1,1]){
      rod(frontFork,[side*.18,handle[1],handle[2]],[side*.31,handle[1],handle[2]],.039,rubber);
      rod(frontFork,[side*.22,handle[1]-.035,handle[2]-.044],[side*.29,handle[1]-.015,handle[2]-.079],.012,alloy);
    }
    box(frontFork,.10,.075,.06,whiteLight,0,.72,.002,.014);
    box(frontFork,.085,.036,.065,accent,0,.98,.17,.009);
    rider(false,[[-.048,.274,-.16],[.048,.274,.21]],[[-.255,1.10,-.36],[.255,1.10,-.36]]);
  }else{
    // Recognizable everyday chair base with hand rims, casters, armrests and
    // a supported seated passenger. Accent boost is an entirely fictional game effect.
    for(const side of [-1,1]){
      wheel(body,side*.385,.32,.12,.32,.075,true);
      const handrim=mesh(body,new T.TorusGeometry(.268,.014,6,30),alloy,side*.445,.32,.12);handrim.rotation.y=Math.PI/2;
      wheel(body,side*.235,.095,-.465,.095,.051,false);
      rod(body,[side*.24,.25,-.43],[side*.24,.54,-.31],.027,alloy);
      rod(body,[side*.29,.25,.14],[side*.29,.61,.19],.026,frame);
      rod(body,[side*.27,.28,.21],[side*.22,.28,-.40],.029,alloy);
      rod(body,[side*.25,.60,-.24],[side*.25,.60,.32],.025,alloy);
      rod(body,[side*.255,.62,.26],[side*.255,1.03,.35],.027,alloy);
      box(body,.11,.075,.36,pad,side*.272,.83,-.01,.027);
      rod(body,[side*.27,.59,-.19],[side*.27,.80,-.19],.022,alloy);
      rod(body,[side*.25,.4,-.28],[side*.20,.20,-.55],.024,frame);
    }
    box(body,.53,.09,.50,pad,0,.65,.07,.035);
    box(body,.50,.40,.10,pad,0,.94,.34,.035);
    box(body,.46,.08,.20,frame,0,.17,-.53,.022);
    box(body,.48,.16,.34,paint,0,.39,.24,.038);
    box(body,.25,.028,.21,accent,0,.48,.28,.012);
    for(const side of [-1,1])box(body,.10,.065,.05,redLight,side*.16,.47,.43,.012);
    // Purely cosmetic electric trails, never a real mechanical design.
    const trailMat=new T.MeshBasicMaterial({color:0x74d6ff,transparent:true,opacity:.46,depthWrite:false});
    for(const side of [-1,1]){
      const core=mesh(boost,new T.CylinderGeometry(.058,.014,.32,10),trailMat,side*.17,.35,.68);core.rotation.x=Math.PI/2;
      const tip=mesh(boost,new T.SphereGeometry(.042,8,6),whiteLight,side*.17,.35,.49);tip.scale.set(1,1,.7);
    }
    rider(true,[[-.12,.25,-.53],[.12,.25,-.53]],[[-.265,.86,-.10],[.265,.86,-.10]]);
  }
  const shadowMat=new T.MeshBasicMaterial({color:0x07101b,transparent:true,opacity:.27,depthWrite:false});
  const shadow=mesh(root,new T.CircleGeometry(1,24),shadowMat,0,.012,0);shadow.rotation.x=-Math.PI/2;shadow.scale.set(.53,id==="chair"?.74:.66,1);
  shadow.castShadow=false;shadow.receiveShadow=false;
  let disposed=false;
  return {
    root,focusHeight:id==="chair"?1.02:1.27,
    update(pose:MobilityPose,origin:MobilityPoint={x:0,z:0}){
      if(disposed)return;
      root.position.set(pose.x-origin.x,0,pose.z-origin.z);root.rotation.y=-pose.yaw;
      body.position.y=pose.jumpY;body.rotation.order="YXZ";body.rotation.y=-pose.airSpin;body.rotation.z=pose.lean;
      shadowMat.opacity=.27*Math.max(.32,1-pose.jumpY*.72);shadow.scale.set(.53*(1+pose.jumpY*.25),(id==="chair"?.74:.66)*(1+pose.jumpY*.25),1);
      for(const wheel of wheels)wheel.group.rotation.x=-pose.wheelRoll*MOBILITY_SPECS[id].wheel/wheel.radius;
      if(frontFork)frontFork.rotation.y=-pose.steer*.39;
      boost.visible=id==="chair"&&pose.boosting;
    },
    dispose(){
      if(disposed)return;disposed=true;
      const geometries=new Set<T.BufferGeometry>();
      root.traverse(o=>{if(o instanceof T.Mesh)geometries.add(o.geometry)});
      for(const g of geometries)g.dispose();for(const m of parts)m.dispose();root.removeFromParent();
    },
  };
}
