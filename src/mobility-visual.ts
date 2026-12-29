import * as T from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {MOBILITY_SPECS,type MobilityId,type MobilityPoint,type MobilityPose} from "./mobility.ts";
type Wheel={group:T.Group;radius:number};
type XYZ=[number,number,number];
/** Original low-cost 3D models. Local -Z means forward, like city yaw zero. */
export function createMobilityVisual(id:MobilityId){
  const root=new T.Group(),body=new T.Group();root.name="mobility-"+id;root.add(body);
  // All geometry is authored in original body-space. Rotate *about* the
  // actual axle (same y/z as the wheels), not the origin under the chassis.
  const axleY=id==="chair"?.32:id==="scooter"?.13:.145;
  const axleZ=id==="chair"?.12:id==="scooter"?.44:0;
  const paint=new T.MeshStandardMaterial({color:id==="gyro"?0x237078:id==="scooter"?0x694942:0x2f4d75,metalness:.45,roughness:.34});
  const frame=new T.MeshStandardMaterial({color:0x242a2e,metalness:.45,roughness:.54});
  const alloy=new T.MeshStandardMaterial({color:0x9eaeb9,metalness:.66,roughness:.36});
  const rubber=new T.MeshStandardMaterial({color:0x17191c,roughness:.96});
  const pad=new T.MeshStandardMaterial({color:0x32383f,roughness:.88});
  const accent=new T.MeshStandardMaterial({color:id==="gyro"?0x8bcfc5:id==="chair"?0xe4a969:0xe6b184,metalness:.14,roughness:.38});
  const whiteLight=new T.MeshStandardMaterial({color:0xe0f6ff,emissive:0x9ad7ff,emissiveIntensity:1.5,roughness:.3});
  const redLight=new T.MeshStandardMaterial({color:0x972b2d,emissive:0xf52924,emissiveIntensity:.9});
  const coat=new T.MeshStandardMaterial({color:id==="chair"?0x785044:id==="scooter"?0x39464d:0x31425c,roughness:.85});
  const coatPanel=new T.MeshStandardMaterial({color:id==="chair"?0xaf8370:id==="scooter"?0xa89b80:0x839bab,roughness:.8});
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
    const min=Math.min(w,h,d);
    const geo=round>=.005&&min>=.022?new RoundedBoxGeometry(w,h,d,min>=.09?2:1,Math.min(round,w/2,h/2,d/2)):new T.BoxGeometry(w,h,d);
    return mesh(parent,geo,mat,x,y,z);
  }
  function rod(parent:T.Object3D,a:XYZ,b:XYZ,r:number,mat:T.Material){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),v=to.clone().sub(from);
    const m=mesh(parent,new T.CylinderGeometry(r,r,v.length(),10),mat);
    m.position.copy(from).add(to).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return m;
  }
  function limb(parent:T.Object3D,a:XYZ,b:XYZ,r:number,mat:T.Material,arm=false){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),v=to.clone().sub(from),L=v.length();
    const p=[],idx=[],n=12,folds=arm?[.76,1.04,1.01,.92,.98,.85,.77]:[.86,1.02,1.06,.94,1.01,.90,.80];
    for(let i=0;i<folds.length;i++){
      const t=i/(folds.length-1),y=(t-.5)*L-(1-t)*r*.25+t*r*.25;
      for(let j=0;j<n;j++){
        const theta=2*Math.PI*j/n,wr=r*folds[i]*(1+.035*Math.sin(theta*3+i*2.8));
        p.push(wr*Math.cos(theta),y,wr*.93*Math.sin(theta));
        if(i){const k=i*n+j,l=i*n+(j+1)%n;idx.push(k-n,k,l-n,l-n,k,l);}
      }
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();
    const m=mesh(parent,g,mat);m.position.copy(from).add(to).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
    return m;
  }
  // Curved guards stay rigid with the frame, independent of tyre rotation.
  function guard(parent:T.Object3D,x:number,y:number,z:number,r:number,w:number,mat:T.Material,span=1.92){
    const p=[],ix=[];for(let i=0;i<=12;i++){
      const a=span*(i/12-.5),dy=Math.cos(a),dz=Math.sin(a);
      for(const [side,h] of [[-.5,0],[-.40,.012],[.40,.012],[.5,0]]){
        p.push(side*w,dy*(r+h),dz*(r+h));
      }
      if(i)for(let j=0;j<3;j++){const k=i*4+j;ix.push(k-4,k,k-3,k-3,k,k+1);}
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();
    return mesh(parent,g,mat,x,y,z);
  }
  function ellipsoid(parent:T.Object3D,mat:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number){
    const o=mesh(parent,new T.SphereGeometry(1,16,10),mat,x,y,z);o.scale.set(sx,sy,sz);return o;
  }
  function wheel(parent:T.Object3D,x:number,y:number,z:number,r:number,w:number,spokes=false){
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);wheels.push({group:g,radius:r});
    if(spokes){
      const tire=mesh(g,new T.TorusGeometry(r-w*.38,w*.38,8,28),rubber);tire.rotation.y=Math.PI/2;
      const axle=mesh(g,new T.CylinderGeometry(r*.19,r*.19,w+.045,14),frame);axle.rotation.z=Math.PI/2;
    }else{
      const tyreProfile=[new T.Vector2(r*.74,-w*.5),new T.Vector2(r*.91,-w*.5),new T.Vector2(r*.976,-w*.36),
        new T.Vector2(r,-w*.19),new T.Vector2(r,w*.19),new T.Vector2(r*.975,w*.38),new T.Vector2(r*.91,w*.50),new T.Vector2(r*.74,w*.5)];
      const tyre=mesh(g,new T.LatheGeometry(tyreProfile,30),rubber);tyre.rotation.z=Math.PI/2;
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
      const tread=box(g,w*.70,.006,r*.12,pad,0,Math.cos(a)*(r-.001),Math.sin(a)*(r-.001));tread.rotation.x=a;
    }
    return g;
  }
  function foot(x:number,y:number,z:number){
    box(body,.135,.092,.245,frame,x,y,z,.032);
    box(body,.138,.034,.246,rubber,x,y-.047,z,.010);
    box(body,.136,.017,.24,alloy,x,y-.029,z,.008);
    box(body,.115,.049,.10,pad,x,y+.035,z+.045,.023);
    for(let n=0;n<3;n++)box(body,.079,.006,.010,alloy,x,y+.045-n*.003,z-.011-n*.022,.002);
    for(let n=0;n<4;n++)box(body,.120,.008,.015,frame,x,y-.063,z-.075+n*.049,.002);
  }
  function rider(seated:boolean,feet:readonly XYZ[],hands:readonly XYZ[]){
    const hipY=seated?.78:1.02,shoulderY=seated?1.13:1.48,hipZ=seated?.11:.13,shoulderZ=seated?.06:.035;
    // Tailored winter jacket, sleeves, trousers and a restrained original helmet.
    // A fitted continuous torso: hem and seat overlap the trouser hips;
    // rounded shoulders flow under the sleeves (no floating capsule joints).
    const p=[],ind=[],steps=18;
    const rings=[[hipY-.078,.146,.11],[hipY-.042,.177,.125],[hipY+.027,.169,.117],
       [shoulderY-.184,.184,.128],[shoulderY-.094,.199,.127],[shoulderY-.05,.177,.111],
       [shoulderY-.014,.100,.082],[shoulderY+.014,.070,.062]];
    for(let i=0;i<rings.length;i++)for(let j=0;j<steps;j++){
      const [y,rx,rz]=rings[i],a=2*Math.PI*j/steps;
      const t=T.MathUtils.clamp((y-hipY)/(shoulderY-hipY),0,1);
      const z=T.MathUtils.lerp(hipZ-.024,shoulderZ-.012,t);
      p.push(Math.cos(a)*rx,y,z+Math.sin(a)*rz);
      if(i){const k=i*steps+j,l=i*steps+(j+1)%steps;ind.push(k-steps,k,l-steps,l-steps,k,l);}
    }
    const torso=new T.BufferGeometry();torso.setAttribute("position",new T.Float32BufferAttribute(p,3));torso.setIndex(ind);torso.computeVertexNormals();mesh(body,torso,coat);
    ellipsoid(body,jeans,0,hipY-.091,hipZ,.159,.091,.111);
    // Sleeved shoulders and a folded hood visible from the pursuit camera.
    ellipsoid(body,coatPanel,0,shoulderY-.085,hipZ+.053,.157,.064,.043);
    ellipsoid(body,coat,0,shoulderY-.039,hipZ+.073,.118,.074,.055);
    box(body,.185,.012,.014,alloy,0,shoulderY-.116,hipZ+.096,.004);
    box(body,.083,.045,.009,accent,-.075,shoulderY-.145,hipZ+.095,.002);
    const zip=(y:number,z:number):XYZ=>[0,y,z];
    rod(body,zip(hipY-.040,hipZ-.153),zip(shoulderY-.184,shoulderZ-.119),.0045,frame);
    rod(body,zip(shoulderY-.184,shoulderZ-.119),zip(shoulderY-.094,shoulderZ-.139),.0045,frame);
    box(body,.013,.024,.009,alloy,0,shoulderY-.108,shoulderZ-.145,.003);
    for(const side of [-1,1]){
      const mid=hipY+(shoulderY-hipY)*.38;
      rod(body,[side*.056,mid,hipZ-.146],[side*.131,mid+.078,shoulderZ-.105],.004,frame);
      box(body,.028,.010,.008,alloy,side*.079,mid+.023,hipZ-.148,.003);
      rod(body,[side*.169,hipY+.027,hipZ-.035],[side*.186,shoulderY-.196,shoulderZ-.005],.0043,coatPanel);
    }
    const headY=shoulderY+.216;
    const hz=shoulderZ-.045;
    rod(body,[0,shoulderY-.015,shoulderZ],[0,headY-.075,hz],.058,skin);
    ellipsoid(body,coat,0,shoulderY+.024,hz,.087,.063,.078);
    ellipsoid(body,skin,0,headY-.002,hz,.103,.124,.113);
    ellipsoid(body,skin,0,headY-.072,hz-.026,.078,.073,.093);
    ellipsoid(body,skin,0,headY-.034,hz-.110,.025,.030,.023);
    // Concentric shell avoids intersecting cap and head surfaces.
    const shell=mesh(body,new T.SphereGeometry(1,24,16,0,Math.PI*2,0,Math.PI*.58),helmet,0,headY+.016,hz);shell.scale.set(.126,.125,.139);
    for(const side of [-1,1]){
      ellipsoid(body,helmet,side*.114,headY-.026,hz+.012,.018,.052,.054);
      for(let k=0;k<3;k++)box(body,.035,.005,.020,frame,side*(.033+.023*k),headY+.134-k*.009,hz+.034,.002);
    }
    ellipsoid(body,helmet,0,headY+.022,hz-.104,.111,.022,.043);
    // Smoky wrap-around goggles and an insulated chinpiece; not a blank face.
    ellipsoid(body,frame,0,headY-.016,hz-.065,.115,.038,.060);
    ellipsoid(body,paint,0,headY-.012,hz-.087,.105,.027,.049);
    for(const side of [-1,1]){
      rod(body,[side*.126,headY+.005,hz-.044],[side*.091,headY-.093,hz+.004],.008,rubber);
      box(body,.009,.019,.032,accent,side*.126,headY+.018,hz+.012,.003);
    }
    ellipsoid(body,pad,0,headY-.083,hz-.034,.084,.057,.086);
    for(const [index,side] of [-1,1].entries()){
      const hip:[number,number,number]=[side*.10,hipY-.07,hipZ];
      const f=feet[index];
      const knee:XYZ=seated?[side*.117,.62,-.32]:[f[0],(hipY+f[1])*.51,f[2]-.045];
      limb(body,hip,knee,.083,jeans);limb(body,knee,[f[0],f[1]+.065,f[2]],.069,jeans);
      ellipsoid(body,jeans,...knee,.071,.075,.069);foot(...f);
      const shoulder:XYZ=[side*.195,shoulderY-.10,shoulderZ];
      const hand=hands[index];const elbow:XYZ=[side*.24,(shoulder[1]+hand[1])*.5-.055,(shoulder[2]+hand[2])*.5+.045];
      ellipsoid(body,coat,...shoulder,.068,.071,.064);
      limb(body,shoulder,elbow,.066,coat,true);limb(body,elbow,hand,.057,coat,true);
      ellipsoid(body,coat,...elbow,.056,.058,.055);
      const glove=ellipsoid(body,rubber,...hand,.044,.035,.060);
      glove.rotation.y=side*.19;
      ellipsoid(body,pad,hand[0],hand[1]+.025,hand[2]-.017,.035,.012,.030);
      ellipsoid(body,rubber,hand[0]-side*.031,hand[1]-.008,hand[2]-.012,.019,.022,.025);
    }
  }
  const boost=new T.Group();boost.name="fictional-boost";body.add(boost);boost.visible=false;
  if(id==="gyro"){
    box(body,.63,.10,.32,paint,0,.155,0,.048);
    box(body,.30,.032,.25,pad,-.14,.218,0,.022);
    box(body,.30,.032,.25,pad,.14,.218,0,.022);
    for(const side of [-1,1]){
      wheel(body,side*.36,.145,0,.145,.13,false);
      guard(body,side*.36,.145,0,.156,.159,paint);
      for(let j=0;j<4;j++)box(body,.16,.008,.013,frame,side*.17,.237,(j-1.5)*.045,.003);
      box(body,.12,.023,.018,whiteLight,side*.20,.155,-.171,.007);
      box(body,.10,.024,.014,redLight,side*.20,.155,.17,.006);
    }
    // Exposed centre hinge, twin collar rings and centre status tick.
    rod(body,[-.075,.193,0],[.075,.193,0],.053,alloy);
    for(const s of [-1,1])box(body,.012,.075,.11,frame,s*.053,.193,0,.005);
    box(body,.048,.009,.062,accent,0,.249,0,.004);
    rider(false,[[-.14,.275,-.015],[.14,.275,.015]],[[-.31,1.02,.035],[.31,1.02,.035]]);
  }else if(id==="scooter"){
    wheel(body,0,.13,.44,.13,.062,false);
    frontFork=new T.Group();frontFork.position.set(0,.13,-.52);body.add(frontFork);
    wheel(frontFork,0,0,0,.13,.062,false);
    guard(frontFork,0,0,0,.144,.085,paint,2.0);
    guard(body,0,.13,.44,.147,.089,paint,2.12);
    box(body,.20,.105,.91,paint,0,.153,.02,.05);
    box(body,.18,.024,.76,pad,0,.221,.045,.012);
    box(body,.105,.032,.019,redLight,0,.236,.465,.007);
    for(const side of [-1,1]){
      box(body,.010,.018,.13,accent,side*.099,.163,.22,.004);
      for(let i=0;i<5;i++)box(body,.015,.006,.42,pad,side*(.015+.015*i),.234,.04);
    }
    // Rear brake cable traces the stem then dips to the deck.
    for(const [a,b] of [[[-.19,.945,.15],[-.12,.825,.19]],[[-.12,.825,.19],[-.046,.70,.16]],[[-.046,.70,.16],[-.041,.31,.077]]]){
      rod(frontFork,a as XYZ,b as XYZ,.009,rubber);
    }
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
      rod(body,[side*.255,1.03,.35],[side*.255,1.07,.445],.037,rubber);
      box(body,.11,.075,.36,pad,side*.272,.83,-.01,.027);
      rod(body,[side*.27,.59,-.19],[side*.27,.80,-.19],.022,alloy);
      rod(body,[side*.25,.4,-.28],[side*.20,.20,-.55],.024,frame);
    }
    box(body,.53,.09,.50,pad,0,.65,.07,.035);
    box(body,.50,.40,.10,pad,0,.94,.34,.035);
    for(const side of [-1,1])box(body,.215,.045,.22,frame,side*.117,.18,-.53,.012);
    rod(body,[-.265,.28,-.24],[.265,.62,.14],.019,alloy);rod(body,[.265,.28,-.24],[-.265,.62,.14],.019,alloy);
    box(body,.34,.19,.075,paint,0,.89,.428,.021);
    for(const side of [-1,1])box(body,.056,.019,.009,accent,side*.09,.951,.468,.003);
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
  // Merge opaque rigid details per material family, independently inside each
  // animated body/wheel/fork. Embossing costs triangles, not hundreds of calls.
  const satin=new T.MeshStandardMaterial({vertexColors:true,metalness:.43,roughness:.43,side:T.DoubleSide});
  const cloth=new T.MeshStandardMaterial({vertexColors:true,metalness:.015,roughness:.84,side:T.DoubleSide});
  const metalSet=new Set<T.Material>([paint,frame,alloy,accent,helmet]),clothSet=new Set<T.Material>([rubber,pad,coat,coatPanel,jeans,skin]);
  parts.add(satin);parts.add(cloth);
  function batch(group:T.Object3D){
    const buckets=new Map<T.Material,T.BufferGeometry[]>();
    for(const o of group.children.slice()){
      if(o instanceof T.Group){batch(o);continue;}
      if(!(o instanceof T.Mesh)||Array.isArray(o.material))continue;
      const source=o.material as T.Material,mat=metalSet.has(source)?satin:clothSet.has(source)?cloth:undefined;
      if(!mat)continue;
      o.updateMatrix();const raw=o.geometry as T.BufferGeometry;
      const g=raw.index?raw.toNonIndexed():raw.clone();raw.dispose();g.applyMatrix4(o.matrix);g.deleteAttribute("uv");
      const len=g.getAttribute("position").count,colors=new Float32Array(3*len),col=(source as T.MeshStandardMaterial).color;
      for(let j=0;j<len;j++){colors[3*j]=col.r;colors[3*j+1]=col.g;colors[3*j+2]=col.b;}
      g.setAttribute("color",new T.BufferAttribute(colors,3));o.removeFromParent();
      if(!buckets.has(mat))buckets.set(mat,[]);buckets.get(mat)!.push(g);
    }
    for(const [mat,geos] of buckets){const out=mergeGeometries(geos)!;for(const g of geos)g.dispose();
      const m=new T.Mesh(out,mat);m.castShadow=true;m.receiveShadow=true;group.add(m);}
  }
  batch(body);
  const bytes=new Uint8Array(32*32*4);
  for(let i=0;i<32*32;i++){const x=((i%32)+.5)/16-1,z=(Math.floor(i/32)+.5)/16-1;
    bytes[i*4]=bytes[i*4+1]=bytes[i*4+2]=255;bytes[i*4+3]=255*Math.max(0,1-x*x-z*z)**1.4;}
  const contact=new T.DataTexture(bytes,32,32,T.RGBAFormat);contact.needsUpdate=true;contact.magFilter=contact.minFilter=T.LinearFilter;
  const shadowMat=new T.MeshBasicMaterial({color:0x07101b,map:contact,transparent:true,opacity:.43,depthWrite:false});
  const shadow=mesh(root,new T.PlaneGeometry(2,2),shadowMat,0,.012,0);shadow.rotation.x=-Math.PI/2;shadow.scale.set(.53,id==="chair"?.74:.66,1);
  shadow.castShadow=false;shadow.receiveShadow=false;
  let disposed=false;
  return {
    root,focusHeight:id==="chair"?1.02:1.27,
    update(pose:MobilityPose,origin:MobilityPoint={x:0,z:0}){
      if(disposed)return;
      root.position.set(pose.x-origin.x,0,pose.z-origin.z);root.rotation.y=-pose.yaw;
      const pitch=pose.manualAngle;
      body.position.set(0,pose.jumpY+axleY*(1-Math.cos(pitch))+axleZ*Math.sin(pitch),
        axleZ*(1-Math.cos(pitch))-axleY*Math.sin(pitch));
      body.rotation.order="YXZ";body.rotation.set(pitch,-pose.airSpin,pose.lean,"YXZ");
      shadowMat.opacity=.43*Math.max(.32,1-pose.jumpY*.72);shadow.scale.set(.53*(1+pose.jumpY*.25),(id==="chair"?.74:.66)*(1+pose.jumpY*.25),1);
      for(const wheel of wheels)wheel.group.rotation.x=-pose.wheelRoll*MOBILITY_SPECS[id].wheel/wheel.radius;
      if(frontFork)frontFork.rotation.y=-pose.steer*.39;
      boost.visible=id==="chair"&&pose.boosting;
    },
    dispose(){
      if(disposed)return;disposed=true;
      const geometries=new Set<T.BufferGeometry>();
      root.traverse(o=>{if(o instanceof T.Mesh)geometries.add(o.geometry)});
      for(const g of geometries)g.dispose();for(const m of parts)m.dispose();contact.dispose();root.removeFromParent();
    },
  };
}
