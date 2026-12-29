// Three actual walk-in cafés. Local +Z faces parking; door is (0,0,0),
// interior extends 14m along -Z, matching cityCafeAccess and walk collision.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Landmark } from "./citymap.ts";
import { cityCafeAccess } from "./citygeometry.ts";
import { type UrbanAssets, repeatTexture,urbanProp } from "./urbanassets.ts";
import { ground } from "./world.ts";
export function cityCafe(poi:Landmark,assets:UrbanAssets) {
 const g=new T.Group(),door=cityCafeAccess(poi).door;
 g.name=poi.name;g.position.set(door.x,0,door.z);g.rotation.y=poi.building.yaw;
 const pool=new Map<number,T.BufferGeometry[]>();
 function primitive(c:number,b:T.BufferGeometry){const a=pool.get(c)??[];a.push(b);pool.set(c,a);}
 function box(x:number,y:number,z:number,w:number,h:number,d:number,c:number){primitive(c,new T.BoxGeometry(w,h,d).translate(x,y,z));}
 function cylinder(x:number,y:number,z:number,r:number,h:number,c:number){primitive(c,new T.CylinderGeometry(r,r*.94,h,16).translate(x,y,z));}
 const typ=poi.id==="coffee-north"?0:poi.id==="coffee-west"?1:2;
 // Same accessible plan, three distinct physical buildings: timber pavilion,
 // green enamel + steel, and a pale travertine colonnade.
 const walnut=[0x92674e,0x596660,0x997b64][typ],steel=[0x394147,0x314b48,0x5c514b][typ],
   cream=[0xc4b39b,0xb6aaa0,0xd4c4a8][typ],gold=[0xe7be87,0xe4c89e,0xe9d2a3][typ],roof=[0x545e68,0x3e5554,0x756e66][typ];
 const stone=repeatTexture(assets.pavement,24/1.8,14/1.8),brick=repeatTexture(assets.brick,14/1.9,4.18/1.9);
 const panel=(w:number,h:number,mat:T.Material,x:number,y:number,z:number,ry=0,rx=0)=>{
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.position.set(x,y,z);m.rotation.set(rx,ry,0);g.add(m);return m;
 };
 const wallMat=new T.MeshBasicMaterial({map:brick,color:0x8c8179,side:T.DoubleSide});
 box(0,.025,-7,24,.13,14,0x8b8271);
 panel(24,14,new T.MeshBasicMaterial({map:stone,color:0xb4a38b,side:T.DoubleSide}),0,.094,-7,0,-Math.PI/2);
 box(0,4.13,-7,24.35,.24,14.35,roof);box(0,4.30,-7,24.5,.14,14.5,0x909caa);
 box(0,2,-13.91,24,4,.18,walnut);
 for(const s of [-1,1]){
   box(s*11.91,2,-7,.18,4,14,walnut);
   panel(14,4.04,wallMat,s*12.01,2,-7,s*Math.PI/2);
   panel(14,4.04,wallMat,s*11.80,2,-7,-s*Math.PI/2);
   // Open 2.9 m door: two glazed front bays on either side and a full lintel.
   box(s*6.72,.43,-.04,10.54,.84,.16,steel);
   box(s*6.72,3.64,-.04,10.54,.71,.16,steel);
   for(const x of [1.46,4.95,8.47,11.92])box(s*x,2.03,.01,.115,3.94,.16,steel);
   const glass=new T.MeshBasicMaterial({transparent:true,opacity:.14,depthWrite:false,color:0xa8d1e3,side:T.DoubleSide});
   panel(10.4,2.48,glass,s*6.72,2.1,.025);
   // Seating is deliberately kept outside the central 9 m wide clear aisle.
   for(const z of [-3.2,-7.2,-11.2]){
     box(s*9.95,.52,z,2.35,.45,2.85,0x665a55);box(s*11,.82,z,.12,.55,2.85,walnut);
     box(s*8.25,.82,z,1.8,.1,1.4,cream);cylinder(s*8.25,.43,z,.10,.75,steel);
     for(const f of [-1,1])box(s*6.64,.49,z+f*.68,.74,.55,.75,0x846657);
   }
 }
 const backMat=new T.MeshBasicMaterial({map:repeatTexture(assets.brick,24/1.9,4.1/1.9),color:0x8c8179,side:T.DoubleSide});
 panel(24,4.04,backMat,0,2,-14.012,Math.PI);
 panel(24,4.04,new T.MeshBasicMaterial({map:repeatTexture(assets.brick,24/1.9,4.1/1.9),color:0xc7ae92,side:T.DoubleSide}),0,2,-13.794);
 if(typ===0){
   // Timber brise-soleil at the ends; clear glazing on both sides of the entry.
   for(const side of [-1,1])for(let n=0;n<11;n++)
     box(side*(8.86+n*.26),2.02,.16,.075,3.65,.23,0x987353);
   box(0,4.45,-7,23.94,.18,14.01,0x697683);
 }else if(typ===1){
   for(const side of [-1,1]){
     box(side*8.15,3.16,.19,7.23,.14,.67,0x364b48);
     for(const x of [4.57,8.15,11.72])box(side*x,2.01,.22,.11,3.78,.31,0x63736e);
   }
   for(let j=0;j<20;j++)box(-11.74+j*1.23,4.42,-7,.073,.12,14.02,0x748584);
 }else{
   for(const side of [-1,1])for(const x of [4.96,8.47,11.68]){
     box(side*x,2.11,.15,.34,4.02,.47,0xb6a489);
     box(side*x,3.94,.32,.49,.11,.73,0xd3c2a8);
   }
   box(0,4.45,-7,24.5,.20,14.31,0xab9f8c);
 }
 box(0,3.48,.03,2.91,1.0,.13,walnut);
 box(0,3.93,.30,24.2,.14,1.1,steel);
 box(0,3.82,.84,23.5,.075,.06,gold);
 // Coffee service: center of the real counter matches cityCafeAccess.counter.
 box(0,.62,-10.4,6.8,1.04,1.20,walnut);box(0,1.18,-10.4,6.95,.12,1.33,cream);
 // Ribbed walnut bar, dark shadow line and brass strip are individual depth details.
 box(0,.13,-9.787,6.8,.16,.045,steel);
 for(let i=0;i<40;i++)box(-3.32+i*.17,.65,-9.775,.112,.855,.046,0x78513b);
 box(0,1.084,-9.745,6.8,.025,.03,gold);
 box(0,1.5,-10.62,1.47,.55,.62,steel);box(0,1.43,-10.28,1.4,.08,.10,0xc2c6c5);
 box(0,1.79,-10.62,1.53,.035,.66,0xc2c6c5);
 box(0,1.255,-10.23,1.43,.04,.33,0x586267);
 for(const x of [-.5,.5]){box(x,1.53,-10.285,.22,.18,.02,0x99a6af);box(x,1.39,-10.09,.07,.055,.28,0x273039);}
 for(const s of [-1,1]){cylinder(s*.42,1.36,-10.19,.09,.18,gold);cylinder(s*.42,1.26,-10.05,.096,.12,0xfff0d6);}
 for(let i=-3;i<=3;i++)cylinder(i*.28,1.27,-10.96,.075,.17,0xffecd6);
 box(0,.87,-13.42,9,.12,.9,steel);
 for(let i=-3;i<=3;i++)cylinder(i*.82,1.11,-13.18,.14,.38,0x8d583c);
 for(const x of [-2.1,0,2.1]){
   box(x,2.36,-13.76,1.8,.98,.13,steel);
   
 }
 // One menu atlas, three labelled boards, no font/network dependencies.
 const menu=document.createElement("canvas");menu.width=1024;menu.height=240;const mc=menu.getContext("2d")!;
 mc.fillStyle="#25282a";mc.fillRect(0,0,1024,240);
 const lines=[["КОФЕ","Эспрессо","Капучино","Латте"],["НАПИТКИ","Чай","Какао","Флэт уайт"],["ДЕСЕРТЫ","Круассан","Чизкейк","Тирамису"]];
 for(let i=0;i<3;i++){const x=i*342+24;mc.fillStyle="#ecd0a4";mc.font="bold 30px sans-serif";mc.fillText(lines[i][0],x,40);mc.fillRect(x,57,294,2);mc.font="22px sans-serif";for(let j=1;j<4;j++)mc.fillText(lines[i][j],x,57+j*39);}
 const mm=new T.CanvasTexture(menu);mm.colorSpace=T.SRGBColorSpace;
 panel(6.01,.94,new T.MeshBasicMaterial({map:mm}),0,2.36,-13.65);
 for(const x of [-7,0,7])for(const z of [-4.5,-9]){
   cylinder(x,3.75,z,.035,.64,steel);cylinder(x,3.41,z,.36,.21,steel);cylinder(x,3.30,z,.31,.06,gold);
   const p=ground(g,x,z,5.5,5.5,0xffbe82,.19);p.position.y=.102;
 }
 // Customers have something to sit down to. Small objects use the
 // existing colour batches; keep the counter and navigable aisle unchanged.
 for(const [x,z] of [[8.39,-3.22],[-8.37,-7.10],[-8.42,-3.48],[8.09,-11.23]]){
   cylinder(x,.889,z,.124,.021,cream);cylinder(x,.942,z,.081,.099,0xe2d5be);
   cylinder(x,.994,z,.063,.008,0x51382b);
   const handle=new T.TorusGeometry(.025,.009,5,9).translate(x+.080,.956,z);primitive(0xe2d5be,handle);
   box(x-.30,.88,z+.12,.21,.012,.25,0xbbab93);
 }
 // Covered pastry case on the counter's left and a display tray; no floor prop.
 box(-2.39,1.27,-10.48,1.57,.065,.75,0x604e40);
 for(const x of [-3.15,-1.63])for(const z of [-10.80,-10.16])box(x,1.45,z,.033,.35,.033,steel);
 box(-2.39,1.64,-10.48,1.56,.035,.68,gold);
 for(let i=0;i<7;i++){
   const x=-2.96+(i%4)*.36,z=-10.64+Math.floor(i/4)*.29;
   const bun=new T.SphereGeometry(.1,9,5,0,Math.PI*2,0,Math.PI/2).scale(1.34,.73,.81).translate(x,1.306,z);
   primitive(i%3===0?0xc49861:0xa97147,bun);
 }
 const glaze=new T.MeshBasicMaterial({transparent:true,opacity:.135,color:0xced8cf,side:T.DoubleSide,depthWrite:false});
 panel(1.49,.33,glaze,-2.39,1.46,-10.145);
 // Each room has a different tactile accent at eye level, off the aisles.
 if(typ===0){ // stacked walnut bookshelves
  for(const z of [-5.0,-9.15]){box(-11.64,1.84,z,.48,.07,2.4,walnut);
    for(let i=0;i<9;i++)box(-11.58,2.00,z-.92+i*.22,.24,.21+.06*(i%3),.15,[0x826455,0x556b65,0xa48a68][i%3]);}
 }else if(typ===1){ // green-enamel tiled bar return, a soft brass wall clock
  for(let i=0;i<6;i++)for(let j=0;j<3;j++)box(3.88+i*.13,.34+j*.19,-13.75,.121,.181,.045,0x66776d);
  const clock=new T.CylinderGeometry(.40,.40,.065,32).rotateX(Math.PI/2).translate(5.5,2.52,-13.70);
  primitive(cream,clock);box(5.5,2.63,-13.648,.018,.22,.022,steel);box(5.62,2.52,-13.648,.24,.02,.022,steel);
 }else{ // amber reading lights for the stone colonnade's banquettes
  for(const z of [-3.2,-7.2,-11.2]){box(11.62,2.34,z,.30,.055,.095,steel);
    const shade=new T.ConeGeometry(.20,.29,14).translate(11.44,2.23,z);primitive(0xdac6a0,shade);}
 }
 for(const [c,parts] of pool){
   const geo=mergeGeometries(parts);const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:c}));g.add(m);
   for(const b of parts)b.dispose();
 }
 // Render actual selected shop label, not generic scaffolding.
 const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=160;
 const ctx=canvas.getContext("2d")!;ctx.fillStyle=["#3c3028","#243b39","#52483f"][typ];ctx.fillRect(0,0,1024,160);
 ctx.fillStyle="#ffe0a7";ctx.textAlign="center";ctx.font="bold 82px sans-serif";ctx.fillText("КОФЕМАНИЯ",512,86);
 ctx.font="bold 27px sans-serif";ctx.fillText(poi.name.split("·")[1]?.trim().toUpperCase()+"  •  24 ЧАСА",512,128);
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 panel(12.3,1.24,new T.MeshBasicMaterial({map}),0,4.06,.48);
 g.add(urbanProp(assets.bench,-7.8,.90,0,1.25,.07,.94));
 g.add(urbanProp(assets.utility,11.08,-13.2,Math.PI/2,1.1,.08,.83));
 return g;
}
