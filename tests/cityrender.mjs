import test from "node:test";
import assert from "node:assert/strict";
import { CITY_MAP,insideDrivable,sampleRoad } from "../src/citymap.ts";
import { cityChunks,chunksNear,cityCafeAccess,walkableCityExterior } from "../src/citygeometry.ts";

test("render chunk index covers every real road segment exactly once with finite widths and bounded streaming",()=>{
 const chunks=cityChunks(),all=[...chunks.values()];
 const segments=all.flatMap(c=>c.roads);
 assert.equal(segments.length,CITY_MAP.roads.reduce((n,r)=>n+r.points.length-1,0));
 for(const s of segments){
   assert.ok(s.length>0&&s.road.width>0);
   assert.ok(Math.abs(Math.hypot(s.nx,s.nz)-1)<1e-8);
   const q={x:(s.a.x+s.b.x)/2,z:(s.a.z+s.b.z)/2};
   assert.ok(insideDrivable(q));
 }
 for(const id of ["mkad:0","garden:1","radial-0:0","parking-univermag"]){
   const p=sampleRoad(id,37).point,visible=chunksNear(chunks,p.x,p.z);
   assert.ok(visible.length>0&&visible.length<42);
   assert.ok(visible.some(c=>c.roads.some(s=>s.road.id===id)));
 }
});
test("city building parcels cannot stand on playable roads and exact landmark entrances are reachable",()=>{
 const c=cityChunks(),buildings=[...c.values()].flatMap(x=>x.buildings);
 assert.ok(buildings.length>500);
 for(const b of buildings){
    assert.ok(!insideDrivable(b));
    assert.equal(walkableCityExterior(b),false);
 }
 for(const p of CITY_MAP.landmarks.filter(p=>p.kind==="coffee")){
   const a=cityCafeAccess(p);
   assert.deepEqual(a.door,p.building.door);
   assert.ok(Math.abs(Math.hypot(a.counter.x-a.door.x,a.counter.z-a.door.z)-10.4)<1e-7);
   assert.ok(Math.abs(Math.hypot(a.approach.x-a.door.x,a.approach.z-a.door.z)-8.75)<1e-7);
   assert.ok(insideDrivable(p.parking.center));
   assert.equal(walkableCityExterior(a.door),true);
 }
});

test("urban junction crossings lie on actual drivable graph corridors, signs outside the road",()=>{
 const crossings=[...cityChunks().values()].flatMap(c=>c.crossings);
 assert.ok(crossings.length>35);
 for(const q of crossings){
   assert.ok(insideDrivable(q.point));
   assert.ok(!insideDrivable(q.sign,.05));
   assert.ok(insideDrivable({x:q.point.x+q.normal.x*(q.half-.9),z:q.point.z+q.normal.z*(q.half-.9)}));
   assert.ok(insideDrivable({x:q.point.x-q.normal.x*(q.half-.9),z:q.point.z-q.normal.z*(q.half-.9)}));
 }
});

test("street-front signs wind outward, stay in atlas cells and share one mesh",async()=>{
 const {StreetDetails}=await import("../src/citydetails.ts");
 const {MeshBasicMaterial,Vector3}=await import("three");
 const art=new StreetDetails();
 for(let i=0;i<16;i++)art.panel(i*3,2,i*.1,2.4,1.3,Math.PI*.31,i);
 const material=new MeshBasicMaterial();const mesh=art.bake(material);
 assert.equal(mesh.geometry.attributes.position.count,16*6);
 const uv=mesh.geometry.attributes.uv,pos=mesh.geometry.attributes.position;
 for(let i=0;i<16;i++){
   const ix=i%4,iy=Math.floor(i/4);
   for(let v=i*6;v<i*6+6;v++){
     assert.ok(uv.getX(v)>ix/4&&uv.getX(v)<(ix+1)/4);
     assert.ok(uv.getY(v)>1-(iy+1)/4&&uv.getY(v)<1-iy/4);
   }
   const a=new Vector3().fromBufferAttribute(pos,i*6),b=new Vector3().fromBufferAttribute(pos,i*6+1),c=new Vector3().fromBufferAttribute(pos,i*6+2);
   assert.ok(b.sub(a).cross(c.sub(a)).normalize().dot(new Vector3(Math.sin(Math.PI*.31),0,Math.cos(Math.PI*.31)))>.999);
 }
 mesh.geometry.dispose();material.dispose();
});
test("district dressing faces the street without changing building collision parcels",()=>{
 const all=[...cityChunks().values()].flatMap(c=>c.buildings),styles=new Set();
 for(const p of all){
  assert.ok(p.front===-1||p.front===1);
  assert.ok(p.variant>=0&&p.variant<65536&&Number.isInteger(p.variant));styles.add(p.variant%8);
  assert.equal(walkableCityExterior(p),false);
 }
 assert.equal(styles.size,8);
});

test("street architecture preserves the parcel footprint and uses bounded detailed and simplified tiers",async()=>{
 const {Architecture,archetype}=await import("../src/cityarchitecture.ts");
 const {StreetDetails}=await import("../src/citydetails.ts");
 const all=[...cityChunks().values()].flatMap(c=>c.buildings),styles=new Map();
 for(const p of all)if(!styles.has(archetype(p)))styles.set(archetype(p),p);
 assert.equal(styles.size,4);
 for(const p of styles.values()){
   const near=new Architecture(),far=new Architecture(),details=new StreetDetails();
   near.build(p,details,true);far.build(p,new StreetDetails(),false);
   const a=near.geometry(),z=far.geometry();
   assert.ok(a.index.count>=z.index.count&&a.index.count/3<6500);
   assert.ok(z.index.count/3<4800);
   assert.equal(a.attributes.position.count,a.attributes.uv.count);
   assert.equal(a.attributes.position.count,a.attributes.color.count);
   for(let i=0;i<a.attributes.position.count;i++){
    const x=a.attributes.position.getX(i)-p.x,y=a.attributes.position.getY(i),z=a.attributes.position.getZ(i)-p.z,cs=Math.cos(p.angle),sn=Math.sin(p.angle);
    assert.ok(Number.isFinite(y)&&y>=-.01);
    assert.ok(Math.abs(x*cs-z*sn)<=p.w*.5+.7&&Math.abs(x*sn+z*cs)<=p.d*.5+.7);
    if(y<1.1)assert.ok(Math.abs(x*cs-z*sn)<=p.w*.5+.09&&Math.abs(x*sn+z*cs)<=p.d*.5+.09);
   }
   a.dispose();z.dispose();
 }
});

test("commercial street fronts fill the parcel without overlap and low-rise massing remains within it",async()=>{
 const {streetFrontages,streetWings,archetype}=await import("../src/cityarchitecture.ts");
 const all=[...cityChunks().values()].flatMap(c=>c.buildings),sets=new Set();
 for(const p of all){
  const k=archetype(p);
  for(const span of [p.w,p.d]){
   const f=streetFrontages(span,p.variant,k);
   assert.ok(f.length>=2&&f.length<=5);
   assert.ok(f.reduce((n,x)=>n+x.width,0)>span*.75);
   for(let i=0;i<f.length;i++){
    assert.ok(f[i].left>=-span/2&&f[i].left+f[i].width<=span/2);
    assert.ok(f[i].slot>=0&&f[i].slot<8);
    if(i>0)assert.ok(f[i].left>=f[i-1].left+f[i-1].width);
   }
  }
  if(k===0||k===3){
   const wings=streetWings(p,k,14);
   assert.ok(wings.length>=2&&wings.length<=3);
   for(let i=0;i<wings.length;i++){
    const q=wings[i];assert.ok(Math.abs(q.x)+q.w/2<=p.w/2+.001);
    assert.ok(Math.abs(q.z)+q.d/2<=p.d/2+.001);
    assert.ok(q.h>0&&q.h<=14);
    if(i>0)assert.ok(q.x-q.w/2>=wings[i-1].x+wings[i-1].w/2);
   }
   assert.ok(new Set(wings.map(q=>q.h)).size>=2,"varied rooflines");
   sets.add(wings.map(q=>Math.round(q.h)).join(':'));
  }
 }
 assert.ok(sets.size>=8,"not a fixed silhouette repeated in every block");
});

test("windows carry a bounded world-space tangent; roof and oriel profiles are not painted-on façades",async()=>{
 const {Architecture,archetype}=await import("../src/cityarchitecture.ts");
 const {StreetDetails}=await import("../src/citydetails.ts");
 const b=[...cityChunks().values()].flatMap(c=>c.buildings),styles=[];
 for(let k=0;k<4;k++){
   let picked=0;
   for(const p of b){if(archetype(p)!==k||p.h<12||p.w<18||p.variant%3===0)continue;styles.push(p);if(++picked===4)break;}
 }
 assert.equal(styles.length,16);
 let angledGlass=0,pitchedRoofs=0;
 for(const p of styles){
   const a=new Architecture();a.build(p,new StreetDetails());const g=a.geometry();
   const pos=g.getAttribute('position'),axis=g.getAttribute('roomAxis'),uv=g.getAttribute('uv'),cs=Math.cos(p.angle),sn=Math.sin(p.angle);
   assert.equal(pos.count,axis.count);assert.equal(axis.itemSize,2);assert.equal(axis.normalized,true);
   let clear=0,wall=0;
   for(let i=0;i<pos.count;i+=4){
     const x=axis.getX(i),z=axis.getY(i),l=Math.hypot(x,z);
     if(l>.01){
       assert.ok(Math.abs(l-1)<.008,"normalised packed facade tangent");
       assert.ok(uv.getY(i)>.25&&uv.getY(i)<.75);clear++;
       const localX=Math.abs(x*cs-z*sn),localZ=Math.abs(x*sn+z*cs);
       if(localX>.15&&localZ>.15)angledGlass++;
     }else wall++;
     // Roof-material quads with both a vertical and horizontal extent, not
     // just caps on extruded boxes. Atlas slot 12 is folded sheet metal.
     if(uv.getY(i)<.25&&uv.getX(i)<.25&&Math.abs(pos.getY(i)-pos.getY(i+2))>.55&&
        Math.hypot(pos.getX(i)-pos.getX(i+2),pos.getZ(i)-pos.getZ(i+2))>1)pitchedRoofs++;
   }
   assert.ok(clear>12&&wall>40);g.dispose();
 }
 assert.ok(angledGlass>6,"canted bays present from real parcels");
 assert.ok(pitchedRoofs>6,"three-dimensional roof profiles");
});

test("the largest real stepped-office parcel stays inside both geometry budgets",async()=>{
 const {Architecture}=await import("../src/cityarchitecture.ts"),{StreetDetails}=await import("../src/citydetails.ts");
 const p=[...cityChunks().values()].flatMap(c=>c.buildings).find(b=>b.variant===42268);
 assert.ok(p,"reference office parcel remains in the city plan");
 for(const [fine,limit] of [[true,6500],[false,4800]]){
   const b=new Architecture();b.build(p,new StreetDetails(),fine);
   assert.ok(b.index.length/3<limit,`parcel ${p.variant}, fine=${fine}: ${b.index.length/3} faces`);
 }
});

test("authored avenue accents retain their immutable parcels and project stepped silhouettes beyond view range",async()=>{
 const {cityAccent,accentStages}=await import("../src/cityaccents.ts"),{Architecture}=await import("../src/cityarchitecture.ts"),
       {StreetDetails}=await import("../src/citydetails.ts"),{projectParcels}=await import("../src/night-atmosphere.ts");
 const all=[...cityChunks().values()].flatMap(c=>c.buildings),parcels=all.filter(p=>cityAccent(p)),hero=parcels.find(p=>cityAccent(p)==="clock-tower");
 assert.equal(parcels.length,4);assert.ok(hero);
 assert.equal(cityAccent({...hero,x:hero.x+5}),undefined,"variant alone is not a map-local identity");
 const start=sampleRoad("mkad:0",38),dx=hero.x-start.point.x,dz=hero.z-start.point.z;
 const forward=dx*start.tangent.x+dz*start.tangent.z,across=dz*start.tangent.x-dx*start.tangent.z;
 assert.ok(forward>315&&forward<345&&Math.abs(across)<28,"clock crown is an intentional mid-distance point on the view from spawn");
 for(const p of parcels){
   const stages=accentStages(p);
   assert.ok(stages.length>=3&&stages.every((q,i)=>q.w<=p.w&&q.d<=p.d&&(!i||q.height>stages[i-1].height)));
   const horizon=projectParcels([p],p.x-600,p.z);
   assert.equal(horizon.length,stages.length);
   for(let i=1;i<horizon.length;i++){assert.ok(horizon[i].span<horizon[i-1].span);assert.ok(horizon[i].top>horizon[i-1].top);}
   for(const [fine,limit] of [[true,6500],[false,4800]]){
     const a=new Architecture();a.build(p,new StreetDetails(),fine);assert.ok(a.index.length/3<limit);
     let top=0,cs=Math.cos(p.angle),sn=Math.sin(p.angle);
     for(let i=0;i<a.vertices.length;i+=3){
       const x=a.vertices[i]-p.x,z=a.vertices[i+2]-p.z,y=a.vertices[i+1],pad=y<1.1?.09:.7;
       assert.ok(y>=-.001&&Math.abs(x*cs-z*sn)<=p.w/2+pad&&Math.abs(x*sn+z*cs)<=p.d/2+pad);
       if(y<2.1)assert.ok(!insideDrivable({x:a.vertices[i],z:a.vertices[i+2]},.05));
       top=Math.max(top,y);
     }
     assert.ok(Math.abs(top-stages.at(-1).height)<.15,"horizon agrees with the real geometry");
   }
 }
});

test("street windows sit within real facade relief instead of flat surface decals",async()=>{
 const {Architecture,facadeProfile,archetype}=await import("../src/cityarchitecture.ts"),{StreetDetails}=await import("../src/citydetails.ts");
 const profiles=Array.from({length:4},(_,kind)=>facadeProfile(kind,311));
 assert.equal(new Set(profiles.map(p=>p.recession)).size,4);
 assert.ok(profiles.every(p=>p.recession>=.40&&p.recession<=.60&&p.pier>0));
 const template={x:1700,z:1700,w:31,d:19,h:27,angle:.31,style:0,roof:3.3,front:1,variant:302};
 const choices=[{...template,x:110,z:910,variant:301},{...template,style:0},{...template,style:1},{...template,style:2,h:14}];
 for(const [kind,p] of choices.entries()){
   assert.equal(archetype(p),kind);
   const detail=new StreetDetails(),a=new Architecture();a.build(p,detail,true);
   const g=a.geometry(),xyz=g.getAttribute('position'),axis=g.getAttribute('roomAxis'),cs=Math.cos(p.angle),sn=Math.sin(p.angle);
   let relief=0,glazed=0;
   for(let i=0;i<xyz.count;i+=4){
     const x=[],z=[],y=[];
     for(let v=i;v<i+4;v++){const dx=xyz.getX(v)-p.x,dz=xyz.getZ(v)-p.z;x.push(dx*cs-dz*sn);z.push(dx*sn+dz*cs);y.push(xyz.getY(v));}
     const min=Math.min(...z),max=Math.max(...z),span=Math.max(...x)-Math.min(...x),alt=Math.max(...y)-Math.min(...y);
     if(min>p.d*.25&&max-min>.26&&span<.005&&alt>1.5&&Math.abs(axis.getX(i))+Math.abs(axis.getY(i))<.005)relief++;
     if(min>p.d*.25&&Math.abs(axis.getX(i)*cs-axis.getY(i)*sn)>.92&&alt>.8)glazed++;
   }
   assert.ok(relief>=2,`kind ${kind}: side returns form real deep reveals`);
   assert.ok(glazed>=5,`kind ${kind}: glass remains visible through the front relief`);
   assert.ok(a.index.length/3<6500);
   g.dispose();
 }
});

test("street-front stone aprons join the building line without reclaiming road, driveway, or tree beds",async()=>{
 const {buildingForecourt,courtPoint,addBuildingForecourts}=await import("../src/cityforecourt.ts");
 const {drivableClearance}=await import("../src/citymap.ts");
 const b=[...cityChunks().values()].flatMap(c=>c.buildings),builder={axis:undefined,quads:[],quad(...v){this.quads.push(v);}};
 let paved=0,bands=0,treeHoles=0;
 for(const p of b){
  const plan=buildingForecourt(p);if(!plan.length)continue;paved++;bands+=plan.length;
  assert.equal(buildingForecourt(p),plan,"parcel plans are cached, not recomputed per frame");
  const xTree=(p.variant%2-.5)*p.w*.73;
  if(plan.length>=8&&p.variant%3!==0&&p.style!==2&&plan.some(r=>r.v0>=4.5)){
   treeHoles++;
   assert.ok(!plan.some(r=>r.u0<xTree&&r.u1>xTree&&r.v0<3.45&&r.v1>3.45),"tree root bed stays visible");
  }
  for(const r of plan){
   assert.ok(r.u1>r.u0&&r.v1>r.v0&&r.u0>=-p.w/2&&r.u1<=p.w/2);
   for(let i=0;i<=5;i++)for(let j=0;j<=4;j++){
    const q=courtPoint(p,r.u0+(r.u1-r.u0)*i/5,r.v0+(r.v1-r.v0)*j/4);
    assert.ok(drivableClearance(q)<-2.60&&!insideDrivable(q),"no new drivable area");
    assert.ok(walkableCityExterior(q,.04),"paving doesn't bridge another building");
   }
  }
 }
 assert.ok(paved>b.length*.65&&treeHoles>b.length*.12,`${paved} forecourts ${treeHoles} open tree beds among ${b.length}`);
 addBuildingForecourts(builder,b.slice(0,20));
 assert.ok(builder.quads.length>0&&builder.quads.length<=20*10);
 assert.ok(bands/paved<9);
});

test("authored avenue corners really turn the glazing around their curved profiles",async()=>{
 const {Architecture}=await import("../src/cityarchitecture.ts"),{StreetDetails}=await import("../src/citydetails.ts");
 const corners=[...cityChunks().values()].flatMap(c=>c.buildings).filter(p=>p.variant===49291||p.variant===20778);
 assert.equal(corners.length,2);
 for(const p of corners){
   const b=new Architecture();b.build(p,new StreetDetails());const g=b.geometry(),axis=g.getAttribute('roomAxis'),pos=g.getAttribute('position'),cs=Math.cos(p.angle),sn=Math.sin(p.angle),directions=new Set();
   for(let i=0;i<axis.count;i+=4){
     if(pos.getY(i)<5.4)continue;
     const x=axis.getX(i)*cs-axis.getY(i)*sn,z=axis.getX(i)*sn+axis.getY(i)*cs;
     if(Math.hypot(x,z)<.9)continue;
     directions.add(Math.round(Math.atan2(Math.abs(z),Math.abs(x))*180/Math.PI/7.5)*7.5);
   }
   assert.ok(directions.has(22.5)&&directions.has(67.5),"a rounded corner has both distinct intermediate glass directions");
   assert.ok(b.index.length/3<6500);
   g.dispose();
 }
});

test("high-rise curtain wall keeps broad glass and narrow real fins above its solid podium",async()=>{
 const {Architecture}=await import("../src/cityarchitecture.ts"),{StreetDetails}=await import("../src/citydetails.ts");
 const p={x:1700,z:1700,w:32,d:20,h:52,angle:.31,style:1,roof:3,front:1,variant:302};
 const a=new Architecture();a.build(p,new StreetDetails());const g=a.geometry();
 const xyz=g.getAttribute('position'),axis=g.getAttribute('roomAxis'),cs=Math.cos(p.angle),sn=Math.sin(p.angle);
 let narrowFins=0,largePanes=0;
 for(let i=0;i<xyz.count;i+=4){
   const x=[],z=[],y=[];
   for(let j=i;j<i+4;j++){const dx=xyz.getX(j)-p.x,dz=xyz.getZ(j)-p.z;x.push(dx*cs-dz*sn);z.push(dx*sn+dz*cs);y.push(xyz.getY(j));}
   // The shaft begins at the real podium cornice, 8.5 m.
   if(Math.min(...y)<8.49||Math.min(...z)<p.d*.25)continue;
   const w=Math.max(...x)-Math.min(...x),h=Math.max(...y)-Math.min(...y),d=Math.max(...z)-Math.min(...z);
   if(w>2.3&&h>2.7&&Math.abs(axis.getX(i)*cs-axis.getY(i)*sn)>.92)largePanes++;
   if(w<.23&&w>.08&&d<.01&&h>10&&Math.hypot(axis.getX(i),axis.getY(i))<.005)narrowFins++;
 }
 assert.ok(largePanes>60,"full-size glass, not a series of concrete alcoves");
 assert.ok(narrowFins>=3,"slender continuous fins are physical surfaces");
 assert.ok(a.index.length/3<6500);
 g.dispose();
});
