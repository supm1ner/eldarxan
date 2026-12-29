import * as T from "three";
import type {Landmark} from "./citymap.ts";
import {Architecture} from "./cityarchitecture.ts";
import {StreetDetails} from "./citydetails.ts";
import {SurfaceBuilder} from "./cityroad.ts";
import {planStoreDistrict,storePoint,storeSolidSafe} from "./citystore-layout.ts";
import {occupiedStoreStalls} from "./store-parking.ts";
import {parkedCarGeometry} from "./parkedcar.ts";
import {urbanProp,type UrbanAssets} from "./urbanassets.ts";
import {winterTree,snowSpruce} from "./winter-tree.ts";
type GeometrySet=ReturnType<typeof parkedCarGeometry>;
function gradient(center:string,mid:string,end="#00000000"){
 const c=document.createElement("canvas");c.width=c.height=64;const q=c.getContext("2d")!,g=q.createRadialGradient(32,32,1,32,32,32);
 g.addColorStop(0,center);g.addColorStop(.36,mid);g.addColorStop(1,end);q.fillStyle=g;q.fillRect(0,0,64,64);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
}
// A single transparent macro layer over the real parking shader. Broken
// asphalt repairs and tire residues stay below every guide marking.
function parkingWear(){
 const c=document.createElement("canvas");c.width=1024;c.height=512;const q=c.getContext("2d")!,X=(u:number)=>(u+42)/84*1024,Y=(v:number)=>(25-v)/50*512;
 let seed=4141;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(let i=0;i<32;i++){
   const u=(rng()-.5)*72,v=(rng()-.5)*42,w=2+rng()*5,d=1+rng()*3.8;
   q.beginPath();for(let j=0;j<12;j++){const a=j*Math.PI/6,s=.84+rng()*.26,x=X(u+w*.5*Math.cos(a)*s),y=Y(v+d*.5*Math.sin(a)*s);j?q.lineTo(x,y):q.moveTo(x,y)}q.closePath();
   q.fillStyle=i%3===0?"#62676c23":"#090c1149";q.fill();
   q.strokeStyle="#151c252b";q.lineWidth=.85;q.stroke();
 }
 // Diffuse, discontinuous paired ruts, not decorative parallel stripes.
 for(const u of [-2.7,-1.15,1.15,2.7,-12.4,12.4])for(let v=-23;v<19;v+=3.8+rng()*4){
   const g=q.createLinearGradient(X(u-.36),0,X(u+.36),0);
   g.addColorStop(0,"#00000000");g.addColorStop(.48,"#070b1240");g.addColorStop(1,"#00000000");
   q.fillStyle=g;q.fillRect(X(u-.36),Y(v+2.2),X(u+.36)-X(u-.36),Y(v)-Y(v+2.2));
 }
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return new T.MeshBasicMaterial({map,transparent:true,opacity:.75,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
}
export function createStoreDistrict(p:Landmark,assets:UrbanAssets,groundMaterial:T.Material,archMaterial:T.Material,streetMaterial:T.Material,software:boolean){
 const g=new T.Group();g.name="Квартал Универмага · парковка, сквер, застройка";
 const plan=planStoreDistrict(p),b=new SurfaceBuilder(),W=p.parking.halfWidth,L=p.parking.halfLength,front=L+4;
 const P=(u:number,v:number)=>storePoint(p,u,v);
 const rect=(u0:number,v0:number,u1:number,v1:number,y:number,k:0|1|2|3|5|6|7)=>b.quad(P(u0,v0),P(u1,v0),P(u1,v1),P(u0,v1),y,k);
 // Preserve central entrance and old parking footprint; new geometry
 // lives beyond pavement where parked props cannot be driven through.
 for(const side of [-1,1]){
  const u=(n:number)=>n*side;
  rect(u(3.21),L+.02,u(23.3),front-.02,.046,3);
  rect(u(23.4),L+.05,u(W+.8),front+8.1,.022,0);
  rect(u(W+3.45),-23,u(W+11.05),22.7,.016,0);
  rect(u(W+.2),-24,u(W+3.24),25,.045,7);
  rect(u(W+10.98),-23,u(W+14.2),41,.045,7);
  rect(u(23.4),front+8.4,u(41.8),front+16.9,.038,7);
  rect(u(31),front+10.4,u(81),front+16.4,.034,3);
  for(let i=0;i<6;i++){const x=u(25.1+i*3.35);rect(x-.065,front+.7,x+.065,front+7.25,.041,1);}
  rect(u(25.0),front+7.17,u(42.8),front+7.28,.042,1);
  for(let v=-23;v<=22;v+=5.5)rect(u(W+3.55),v-.055,u(W+10.85),v+.055,.038,1);
  const c0=u(W+3.13),c1=u(W+3.43);
  b.slope(P(c0,-24),P(c0,25),P(c0,25),P(c0,-24),.03,.115,5);
  rect(c0,-24,c1,25,.115,5);
  b.slope(P(c1,-24),P(c1,25),P(u(W+3.93),25),P(u(W+3.93),-24),.115,.025,6);
  for(const v of [-20,2,23]){const x=u(W+13);rect(x-.88,v-1.1,x+.88,v+1.1,.082,6);}
  // Existing access road is 10m wide. Finish shoulders and taper their
  // snow edge into field, without widening the collision graph.
  rect(u(5.15),-101,u(7.7),-25,.035,3);
  b.slope(P(u(7.7),-101),P(u(7.7),-25),P(u(8.7),-25),P(u(8.7),-101),.035,.13,6);
  b.slope(P(u(8.7),-101),P(u(8.7),-25),P(u(9.25),-25),P(u(9.25),-101),.13,-.02,6);
 }
 // Finish both rows of actual parking stalls and distinguish circulation,
 // with painted guides only. Inbound +u, outbound -u.
 for(const s of [-1,1]){
  const lo=s<0?-W+2:6.2,hi=s<0?-6.2:W-2;
  for(const v of [-18.05,18.05])rect(lo,v-.050,hi,v+.050,.043,1);
  for(const y of [-17,-4,9]){
    const l=s*1.85,f=s;
    rect(l-.086,Math.min(y-f*1.35,y+f*.42),l+.086,Math.max(y-f*1.35,y+f*.42),.047,1);
    b.tri(P(l-.38,y+f*.34),P(l+.38,y+f*.34),P(l,y+f*1.42),.047,1);
  }
 }
 for(let v=-23;v<16;v+=5)rect(-.045,v,.045,v+1.6,.044,1);
 // Narrow walking guidance on the passenger side, merging into the
 // existing entrance zebra. Dashed warm edges and subtle white chevrons.
 for(let v=-12;v<19;v+=3.5)for(const u of [3.65,5.25])rect(u-.052,v,u+.052,v+1.9,.046,2);
 for(let v=-9;v<16;v+=7){
  b.tri(P(4.01,v),P(4.89,v),P(4.45,v+.35),.048,1);
  b.tri(P(4.01,v+.16),P(4.89,v+.16),P(4.45,v+.49),.048,1);
 }
 for(let j=0;j<4;j++)rect(3.65-j*.26,19.5+j*.35,5.25-j*.47,19.57+j*.35,.047,2);
 for(let n=-4;n<=4;n++)rect(n*.77-.20,L-3.1,n*.77+.20,L-1.8,.047,1);
 g.add(new T.Mesh(b.geometry(),groundMaterial));
 const wear=new T.Mesh(new T.PlaneGeometry(W*2-.25,L*2-.25).rotateX(-Math.PI/2),parkingWear());
 wear.position.set(p.parking.center.x,.0175,p.parking.center.z);wear.rotation.y=p.building.yaw;g.add(wear);
 // Eight distinct neighboring buildings in one wall mesh and one shared
 // material/sign atlas. Their new physical-looking mass is off the graph.
 const details=new StreetDetails(),architecture=new Architecture();
 for(const block of plan.buildings)architecture.build(block,details,false);
 if(architecture.vertices.length)g.add(new T.Mesh(architecture.geometry(),archMaterial));
 const art=details.bake(streetMaterial);if(art)g.add(art);
 const dummy=new T.Object3D();
 function matrix(u:number,v:number,y:number,w:number,h:number,d:number,angle=0){
  const pos=P(u,v);dummy.position.set(pos.x,y,pos.z);dummy.rotation.set(0,p.building.yaw+angle,0);dummy.scale.set(w,h,d);dummy.updateMatrix();return dummy.matrix.clone();
 }
 function batch(geom:T.BufferGeometry,mat:T.Material,transforms:T.Matrix4[],colors?:number[]){
  if(!transforms.length){geom.dispose();return;}
  const m=new T.InstancedMesh(geom,mat,transforms.length);transforms.forEach((v,i)=>{m.setMatrixAt(i,v);if(colors)m.setColorAt(i,new T.Color(colors[i]));});m.computeBoundingSphere();g.add(m);
 }
 const carmat:Record<keyof GeometrySet,T.Material>={
  body:new T.MeshPhongMaterial({color:0xffffff,specular:0x9caab5,shininess:54,emissive:0x172028,emissiveIntensity:.18,side:T.DoubleSide}),
  glass:new T.MeshPhongMaterial({color:0x142733,specular:0x627b98,shininess:85,emissive:0x0b141f,emissiveIntensity:.26,side:T.DoubleSide}),
  trim:new T.MeshBasicMaterial({color:0x22272b,side:T.DoubleSide}),head:new T.MeshBasicMaterial({color:0xb6c1ca,side:T.DoubleSide}),
  tail:new T.MeshBasicMaterial({color:0x551b22,side:T.DoubleSide}),tyre:new T.MeshBasicMaterial({color:0x14191c}),rim:new T.MeshPhongMaterial({color:0x8c949d,shininess:35})
 };
 const parked=[...plan.cars,...occupiedStoreStalls.map(s=>({...s,w:s.model==="van"?1.96:1.89,d:4.59}))];
 for(const model of ["sedan","wagon","van"] as const){
  const cars=parked.filter(c=>c.model===model);if(!cars.length)continue;
  const geometry=parkedCarGeometry(model),poses=cars.map(c=>matrix(c.u,c.v,.024,1,1,1,c.turn??0));
  for(const k of Object.keys(geometry) as (keyof GeometrySet)[])batch(geometry[k],carmat[k],poses,k==="body"?cars.map(c=>c.paint):undefined);
 }
 const plane=()=>new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
 const shade=new T.MeshBasicMaterial({map:gradient("#ffffffa4","#ffffff55","#ffffff00"),color:0x000000,transparent:true,opacity:.85,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 batch(plane(),shade,parked.map(c=>matrix(c.u,c.v,.051,c.w*1.30,1,c.d*1.13,c.turn??0)));
 for(let v=0;v<3;v++){
   const trees=plan.trees.filter(t=>t.variant===v);
   batch(v===2?snowSpruce(v%2):winterTree(v),new T.MeshBasicMaterial({vertexColors:true,color:0x9da6ac,side:T.DoubleSide}),trees.map(t=>matrix(t.u,t.v,.047,t.size,t.size,t.size,t.v*.05)));
 }
 for(const a of plan.benches){
  const pos=P(a.u,a.v),bench=urbanProp(assets.bench,pos.x,pos.z,p.building.yaw,2.0,.07,.87);g.add(bench);
 }
 const poles:T.Matrix4[]=[],arms:T.Matrix4[]=[],heads:T.Matrix4[]=[],cuffs:T.Matrix4[]=[],lightCenters:T.Matrix4[]=[],glowPoints:number[]=[];
 for(const a of plan.lamps){
   const h=a.h,s=a.toward;
   poles.push(matrix(a.u,a.v,h*.5,.13,h,.13));cuffs.push(matrix(a.u,a.v,.45,.32,.90,.32));
   arms.push(matrix(a.u+s*.7,a.v,h-.06,1.48,.10,.10));heads.push(matrix(a.u+s*1.39,a.v,h-.115,.52,.11,.73));
   const tip=P(a.u+s*1.39,a.v);glowPoints.push(tip.x,h-.18,tip.z);
   lightCenters.push(matrix(a.u+s*2.9,a.v,.059,10.5,1,12.5));
 }
 const metal=new T.MeshBasicMaterial({color:0x384651});
 batch(new T.CylinderGeometry(1,.83,1,9),metal,poles);batch(new T.BoxGeometry(1,1,1),metal,cuffs);batch(new T.BoxGeometry(1,1,1),metal,arms);
 batch(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffe6c6}),heads);
 const pool=new T.MeshBasicMaterial({map:gradient("#fff4d476","#f6c79748","#ffbc6300"),color:0xffdba8,transparent:true,opacity:.20,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2});
 batch(plane(),pool,lightCenters);
 const glows=new T.BufferGeometry();glows.setAttribute("position",new T.Float32BufferAttribute(glowPoints,3));
 g.add(new T.Points(glows,new T.PointsMaterial({map:gradient("#fff4d9","#e9bc7955"),transparent:true,color:0xffe1b5,opacity:.8,size:software?1.4:2.1,depthWrite:false,blending:T.AdditiveBlending})));
 const label=document.createElement("canvas");label.width=512;label.height=256;const ctx=label.getContext("2d")!;
 ctx.fillStyle="#233849";ctx.fillRect(0,0,512,256);ctx.strokeStyle="#b9c9d1";ctx.lineWidth=7;ctx.strokeRect(10,10,492,236);
 ctx.fillStyle="#f1f2eb";ctx.font="bold 130px sans-serif";ctx.fillText("P",35,153);ctx.font="bold 32px sans-serif";ctx.fillText("ПАРКОВКА",156,103);ctx.font="22px sans-serif";ctx.fillText("ТОРГОВЫЙ КВАРТАЛ",155,143,330);
 ctx.fillStyle="#b9c9d1";ctx.font="24px sans-serif";ctx.fillText("←   ВЪЕЗД",155,185);
 const sign=new T.CanvasTexture(label);sign.colorSpace=T.SRGBColorSpace;const signs=new T.MeshBasicMaterial({map:sign,side:T.FrontSide});
 for(const s of [-1,1]){
  const pos=P(s*(W+4.4),L-4),post=new T.Mesh(new T.BoxGeometry(.09,3,.09),metal);post.position.set(pos.x,1.5,pos.z);g.add(post);
  const m=new T.Mesh(new T.PlaneGeometry(2.45,1.22),signs);m.position.set(pos.x,2.55,pos.z);m.rotation.y=p.building.yaw;g.add(m);
 }
 // Two street-level lightboxes frame the entrance beyond the original
 // traffic/walking corridor. One advertises the retail quarter, the other is a
 // map guests can actually read; the central pedestrian link remains empty.
 const posters=document.createElement("canvas");posters.width=512;posters.height=384;const pctx=posters.getContext("2d")!;
 pctx.fillStyle="#765452";pctx.fillRect(0,0,256,384);pctx.fillStyle="#d9c9b2";pctx.fillRect(256,0,256,384);
 pctx.fillStyle="#f1debe";pctx.font="bold 13px sans-serif";pctx.fillText("УНИВЕРМАГ  /  КОСТРОМА",15,25);
 pctx.font="bold 42px serif";pctx.fillText("Зимние",15,88);pctx.fillText("витрины",15,129);
 pctx.save();pctx.beginPath();pctx.rect(13,157,229,169);pctx.clip();
 pctx.fillStyle="#b49881";pctx.fillRect(13,157,229,169);
 for(let j=0;j<4;j++){pctx.fillStyle=["#e2ccad","#505853","#914e45","#b6ac8b"][j];pctx.beginPath();pctx.moveTo(-44+j*90,339);pctx.bezierCurveTo(41+j*89,279,-29+j*95,244,72+j*78,119);pctx.lineTo(32+j*87,351);pctx.fill();}pctx.restore();
 pctx.font="13px sans-serif";pctx.fillStyle="#f1debe";pctx.fillText("ТОРГОВЫЙ КВАРТАЛ    /    01",15,359);
 pctx.fillStyle="#504c42";pctx.font="13px sans-serif";pctx.fillText("НАВИГАЦИЯ   •   У ВХОДА",274,25);
 pctx.font="bold 31px sans-serif";pctx.fillText("Универмаг",273,80);pctx.font="17px sans-serif";pctx.fillText("План площади",274,111);
 pctx.fillStyle="#5c6e67";pctx.fillRect(291,153,180,51);pctx.fillStyle="#e9dcc2";pctx.font="bold 17px sans-serif";pctx.fillText("УНИВЕРМАГ",333,185);
 pctx.strokeStyle="#8b8778";pctx.lineWidth=2;pctx.strokeRect(279,224,208,75);
 for(let x=282;x<486;x+=13){if(Math.abs(x-382)<15)continue;pctx.beginPath();pctx.moveTo(x,224);pctx.lineTo(x,239);pctx.moveTo(x,298);pctx.lineTo(x,283);pctx.stroke();}
 pctx.fillStyle="#a44f42";pctx.beginPath();pctx.arc(468,216,5,0,Math.PI*2);pctx.fill();pctx.font="15px sans-serif";pctx.fillText("●  Вы здесь",276,351);
 const paper=new T.CanvasTexture(posters);paper.colorSpace=T.SRGBColorSpace;
 for(const [ix,u,v,turn] of [[0,-24.4,31.0,.13],[1,24.5,31.0,-.18]]){
  if(!storeSolidSafe(p,{u,v,w:1.55,d:.62,turn},.15))continue;
  const marker=new T.Group(),pos=P(u,v);marker.position.set(pos.x,.07,pos.z);marker.rotation.y=p.building.yaw+turn;
  const pedestal=new T.Mesh(new T.BoxGeometry(.61,.23,.43),metal);pedestal.position.y=.115;
  const frame=new T.Mesh(new T.BoxGeometry(1.22,1.96,.14),metal);frame.position.y=1.18;
  const page=new T.PlaneGeometry(1.14,1.77);const tex=page.attributes.uv;for(let i=0;i<tex.count;i++)tex.setX(i,(ix+.005+.99*tex.getX(i))/2);
  const face=new T.Mesh(page,new T.MeshBasicMaterial({map:paper,color:0xd9d3c7}));face.position.set(0,1.18,.076);
  const hood=new T.Mesh(new T.BoxGeometry(1.29,.072,.25),metal);hood.position.set(0,2.195,.017);
  marker.add(pedestal,frame,face,hood);g.add(marker);
 }
 return g;
}
