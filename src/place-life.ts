// Local, deterministic ambient actors. All joints of an entire place share
// four small instance buffers; invisible places do not update a single bone.
import * as T from "three";
export type Walker={x:number;z:number;toX?:number;toZ?:number;yaw?:number;phase:number;kind?:"barista"|"sitting";outfit:number;floor?:number;bag?:boolean};
const coats=[0x8c5142,0x365364,0xb99872,0x515e49,0x56556a,0x785139,0x9a6e5f],hats=[0xccb28f,0x505664,0x815b58,0xb69b77,0x869d91,0x383c46,0xabb3b1];
const leg=[0x3f454d,0x424957,0x5b5757],skins=[0xc69779,0xd3a78a,0xb5876d,0xe3b69a];
type Shape="soft"|"coat"|"box"|"rod";
export function footTraffic(specs:Walker[]){
 const root=new T.Group();root.name="Вечерние прохожие";
 const globe=new T.SphereGeometry(.5,9,7),unit=new T.BoxGeometry(1,1,1),rod=new T.CylinderGeometry(.50,.45,1,8);
 const coat=new T.LatheGeometry([[-.48,.41],[-.45,.48],[-.08,.40],[.25,.45],[.39,.47],[.48,.25]].map(([h,r])=>new T.Vector2(r,h)),12);
 const mat=new T.MeshLambertMaterial({color:0xffffff,emissive:0x11151c,flatShading:false});
 const geos={soft:globe,box:unit,rod,coat},types=Object.keys(geos) as Shape[];
 const indices={soft:0,box:0,rod:0,coat:0};
 const mesh={} as Record<Shape,T.InstancedMesh>;
 for(const k of types){const m=new T.InstancedMesh(geos[k],mat,specs.length*32);mesh[k]=m;m.instanceMatrix.setUsage(T.DynamicDrawUsage);m.frustumCulled=false;root.add(m);}
 const dummy=new T.Object3D(),anchor=new T.Object3D(),M=new T.Matrix4(),ut=new T.Vector3(0,1,0),A=new T.Vector3(),B=new T.Vector3(),D=new T.Vector3(),color=new T.Color();
 let initial=true;
 function put(k:Shape,x:number,y:number,z:number,w:number,h:number,d:number,c:number,tilt=0){
  const i=indices[k]++,m=mesh[k];dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(tilt,0,0);dummy.updateMatrix();M.multiplyMatrices(anchor.matrix,dummy.matrix);m.setMatrixAt(i,M);
  if(initial)m.setColorAt(i,color.setHex(c));
 }
 function limb(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,r:number,c:number){
  A.set(x1,y1,z1);B.set(x2,y2,z2);D.subVectors(B,A);const len=D.length();const i=indices.rod++,m=mesh.rod;
  dummy.position.addVectors(A,B).multiplyScalar(.5);dummy.quaternion.setFromUnitVectors(ut,D.multiplyScalar(1/len));dummy.scale.set(r,len+.035,r);
  dummy.updateMatrix();m.setMatrixAt(i,M.multiplyMatrices(anchor.matrix,dummy.matrix));if(initial)m.setColorAt(i,color.setHex(c));
 }
 function update(seconds:number){
   for(const k of types)indices[k]=0;
   for(const a of specs){
    const dx=(a.toX??a.x)-a.x,dz=(a.toZ??a.z)-a.z,dist=Math.hypot(dx,dz),walk=dist>.1;
    const t=seconds+a.phase,cycle=dist*.96,wait=1.8+a.outfit*.18,half=cycle+wait,clock=(t%(2*half)+2*half)%(2*half),away=clock<half,sub=clock%half;
    const q=walk?Math.min(sub/cycle,1):0,progress=away?q:1-q,turn=T.MathUtils.smoothstep(sub,cycle,half);
    const yaw=walk?Math.atan2(dx,dz)+(away?turn:1+turn)*Math.PI:a.yaw??0;
    const stride=walk?Math.sin(sub*5.5)*Math.min(sub/.18,1)*T.MathUtils.clamp((cycle-sub)/.24,0,1):0;
    const seated=a.kind==="sitting",staff=a.kind==="barista",id=a.outfit,s=.94+(id%5)*.032;
    const base=seated?-.42:0,bob=walk?Math.abs(stride)*.025:.007*Math.sin(t*.9);
    anchor.position.set(a.x+dx*progress,(a.floor??.06)+bob,a.z+dz*progress);anchor.rotation.y=yaw;anchor.scale.setScalar(s);anchor.updateMatrix();
    const C=staff?0xb7a692:coats[id%coats.length],H=hats[id%hats.length],P=leg[id%3],skin=skins[id%4];
    put("coat",0,1.10+base,0,.53,.73,.40,C);
    if(staff)put("box",0,1.08+base,.13,.35,.52,.085,0x4c4941);
    put("soft",0,1.49+base,0,.27,.12,.25,staff?C:H);
    put("soft",0,1.65+base,.013,.254,.315,.229,skin);
    put("soft",0,1.75+base,-.012,.272,.19,.25,staff?0x49443e:H);
    if(!staff){put("rod",0,1.739+base,0,.269,.051,.244,H);if(id%3===0)put("soft",0,1.838+base,0,.08,.08,.08,H);}
    // Nose and boots face travel; a real elliptical silhouette rather than a billboard.
    put("soft",0,1.64+base,.121,.064,.067,.078,skin);
    for(const side of [-1,1]){
     const st=stride*side,legX=side*.113,kneeZ=seated?.34:st*.12+.042,ankleZ=seated?.36:st*.28;
     const ky=seated?.455:.465,ay=seated?.095:.125+Math.max(0,-st)*.09,hp=.855+base;
     limb(legX,hp,0,legX,ky,kneeZ,.175,P);limb(legX,ky,kneeZ,legX,ay,ankleZ,.135,P);
     put("soft",legX,ay-.058,ankleZ+.043,.16,.135,.275,0x302d30);
     const carry=side===1&&a.bag,serve=staff&&side===1;
     const elbowY=1.085+base,handY=(seated?1.00:serve?1.17:.95)+base;
     const ez=-st*.087+.025,handZ=seated?.245:serve?.31+.05*Math.sin(t*1.1):carry?.085:-st*.137+.12;
     limb(side*.211,1.36+base,0,side*.267,elbowY,ez,.159,C);
     limb(side*.267,elbowY,ez,side*.238,handY,handZ,.126,C);
     put("soft",side*.24,handY-.034,handZ+.018,.10,.12,.10,staff?skin:0x4d4644);
     if(carry){put("box",side*.26,handY-.242,handZ,.111,.267,.233,0xbc8e64);
       for(const dz of [-.064,.064])put("rod",side*.26,handY-.093,handZ+dz,.014,.078,.014,0x8b7059);}
    }
   }
   for(const k of types){const m=mesh[k];m.count=indices[k];m.instanceMatrix.needsUpdate=true;if(initial&&m.instanceColor)m.instanceColor.needsUpdate=true;}
   initial=false;
 }
 let last=-Infinity;update(0);
 return {root,update(time:number,near:boolean){root.visible=near;if(near&&time-last>=1/18){update(time);last=time;}}};
}
