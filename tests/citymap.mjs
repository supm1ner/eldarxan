import { test } from "node:test";
import assert from "node:assert/strict";
import { CITY_MAP, cityNode, cityRoad, landmark, sampleRoad, projectRoad,
  drivableClearance, insideDrivable, footprintInside, navigate, navigateToLandmark, minimapTransform,
  canRideCity, insideCityWalkable, canWalkCity, findCityDismount } from "../src/citymap.ts";
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<=tol,"difference "+Math.abs(a-b));

test("finite city has one connected component, four closed smooth rings and shared endpoints",()=>{
  assert.ok(CITY_MAP.bounds.maxX-CITY_MAP.bounds.minX>6000);
  assert.ok(CITY_MAP.bounds.maxZ-CITY_MAP.bounds.minZ>5000);
  const adjacency=new Map(CITY_MAP.nodes.map(n=>[n.id,[]]));
  assert.equal(adjacency.size,CITY_MAP.nodes.length);
  assert.equal(new Set(CITY_MAP.roads.map(r=>r.id)).size,CITY_MAP.roads.length);
  for(const r of CITY_MAP.roads){
    adjacency.get(r.from).push(r.to);adjacency.get(r.to).push(r.from);
    assert.ok(r.width>0 && r.lanes>=2 && r.length>0);
    assert.deepEqual(r.points[0],cityNode(r.from).point);
    assert.deepEqual(r.points.at(-1),cityNode(r.to).point);
    near(r.cumulative[0],0);near(r.cumulative.at(-1),r.length);
    for(let i=1;i<r.points.length;i++){
      const d=distance(r.points[i-1],r.points[i]);
      assert.ok(d>0&&d<15);
      near(r.cumulative[i]-r.cumulative[i-1],d);
    }
  }
  const queue=[CITY_MAP.nodes[0].id],seen=new Set(queue);
  for(let n=0;n<queue.length;n++)for(const id of adjacency.get(queue[n]))if(!seen.has(id)){seen.add(id);queue.push(id);}
  assert.equal(seen.size,CITY_MAP.nodes.length);
  for(const ring of ["mkad","ttk","garden","boulevard"])for(let i=0;i<16;i++){
    const a=sampleRoad(ring+":"+i,1e10),b=sampleRoad(ring+":"+((i+1)%16),0);
    assert.deepEqual(a.point,b.point);
    const angle=Math.acos(Math.max(-1,Math.min(1,a.tangent.x*b.tangent.x+a.tangent.z*b.tangent.z)));
    assert.ok(angle<.1,"tangent seam "+ring+" "+i);
  }
});

test("street centre lines intersect only at declared junction nodes",()=>{
  const overlaps=(a,b)=>!(a.minX>b.maxX||a.maxX<b.minX||a.minZ>b.maxZ||a.maxZ<b.minZ);
  function intersect(a,b,c,d){
    const x=b.x-a.x,z=b.z-a.z,u=d.x-c.x,v=d.z-c.z,den=x*v-z*u;
    if(Math.abs(den)<1e-9)return null;
    const k=c.x-a.x,l=c.z-a.z,t=(k*v-l*u)/den,s=(k*z-l*x)/den;
    return t>=-1e-7&&t<=1+1e-7&&s>=-1e-7&&s<=1+1e-7?{x:a.x+t*x,z:a.z+t*z}:null;
  }
  for(let i=0;i<CITY_MAP.roads.length;i++)for(let j=i+1;j<CITY_MAP.roads.length;j++){
    const a=CITY_MAP.roads[i],b=CITY_MAP.roads[j];
    if(!overlaps(a.limits,b.limits))continue;
    const common=[a.from,a.to].filter(id=>id===b.from||id===b.to).map(id=>cityNode(id).point);
    for(let n=1;n<a.points.length;n++)for(let m=1;m<b.points.length;m++){
      const p=intersect(a.points[n-1],a.points[n],b.points[m-1],b.points[m]);
      if(p)assert.ok(common.some(c=>distance(c,p)<.02),a.id+" illegally crosses "+b.id);
    }
  }
});

test("projection, lane-width corridor and whole vehicle footprint agree",()=>{
  const r=cityRoad("mkad:2"),s=sampleRoad(r.id,r.length*.45);
  const offset=m=>({x:s.point.x-s.tangent.z*m,z:s.point.z+s.tangent.x*m});
  for(const d of [-8,0,5,18,25]){
    const p=projectRoad(offset(d));
    assert.equal(p.roadId,r.id);near(p.distance,Math.abs(d));near(p.offset,s.offset);
    near(p.lateral,d);
  }
  near(drivableClearance(s.point),r.width/2);
  assert.ok(insideDrivable(offset(18)));assert.ok(!insideDrivable(offset(20)));
  assert.ok(!insideDrivable(offset(18),2));
  const corners=p=>[[.9,2.3],[-.9,2.3],[-.9,-2.3],[.9,-2.3]].map(([w,l])=>({
    x:p.x-s.tangent.z*w+s.tangent.x*l,z:p.z+s.tangent.x*w+s.tangent.z*l,
  }));
  assert.ok(footprintInside(corners(s.point),.15));
  assert.ok(!footprintInside(corners(offset(18.6)),.15));
  assert.equal(projectRoad({x:Infinity,z:0}),null);
  assert.equal(sampleRoad("missing",0),null);
});

test("all cafés and department store have drivable parking and connected entrance routes",()=>{
  assert.equal(CITY_MAP.landmarks.filter(p=>p.kind==="coffee").length,3);
  assert.equal(CITY_MAP.landmarks.filter(p=>p.kind==="department-store").length,1);
  for(const a of CITY_MAP.landmarks) {
    assert.deepEqual(cityNode(a.accessNode).point,a.parking.center);
    assert.ok(insideDrivable(a.parking.center,3));
    assert.ok(!insideDrivable(a.building.center));assert.ok(!insideDrivable(a.building.door));
    assert.equal(landmark(a.id),a);
    for(const b of CITY_MAP.landmarks) {
      const path=navigateToLandmark(a.parking.center,b.id);
      assert.ok(path);
      near(distance(path.points[0],a.parking.center),0);
      near(distance(path.points.at(-1),b.parking.center),0);
      let length=0;
      for(let i=1;i<path.points.length;i++){
        const d=distance(path.points[i-1],path.points[i]);
        assert.ok(d<=15,"route must sample curves rather than teleport");
        length+=d;assert.ok(insideDrivable(path.points[i]));
      }
      near(length,path.distance,1e-4);
      near(path.legs.reduce((n,l)=>n+l.distance,0),path.distance);
      near(path.distance,navigate(b.parking.center,a.parking.center).distance);
    }
  }
});

test("routing finds the shortest partial edge and rejects faraway snap requests",()=>{
  const r=cityRoad("mkad:2"),s=sampleRoad(r.id,r.length*.21),t=sampleRoad(r.id,r.length*.72);
  const path=navigate(s.point,t.point);
  near(path.distance,t.offset-s.offset);
  assert.equal(path.legs.length,1);assert.equal(path.legs[0].roadId,r.id);
  const reverse=navigate(t.point,s.point);near(reverse.distance,path.distance);
  assert.equal(navigate({x:10000,z:9000},s.point),null);
  assert.equal(navigateToLandmark(s.point,"unknown"),null);
  const centre=cityNode("city-centre").point, route=navigate(cityNode("mkad-0").point,centre);
  assert.ok(route && route.distance>2500 && route.distance<4500);
});

test("bridge extents are finite and the north-up minimap roundtrips every landmark",()=>{
  const bridges=CITY_MAP.roads.flatMap(r=>r.bridges.map(b=>[r,b]));
  assert.ok(bridges.length>=8);
  for(const [r,b] of bridges){
    assert.ok(b.offset-b.length/2>=0 && b.offset+b.length/2<=r.length);
    assert.ok(b.length>=CITY_MAP.river.width && b.length<=380);
  }
  for(const [w,h] of [[390,440],[1000,670],[1280,500]]){
    const map=minimapTransform(w,h,20);
    for(const n of CITY_MAP.nodes){
      const p=map.project(n.point),q=map.unproject(p);
      assert.ok(p.x>=20 && p.x<=w-20 && p.y>=20 && p.y<=h-20);
      near(distance(n.point,q),0);
    }
    assert.ok(map.project({x:0,z:-100}).y<map.project({x:0,z:100}).y);
  }
  assert.throws(()=>minimapTransform(10,10,20),RangeError);
});

test("spatial-index projections and boundary clearance agree with independent full segment scan",()=>{
  let seed=1217;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let k=0;k<40;k++){
    const r=CITY_MAP.roads[Math.floor(rand()*CITY_MAP.roads.length)],at=sampleRoad(r.id,r.length*rand());
    // Include cell boundaries, both sides of a carriageway and remote points.
    const d=(rand()-.5)*95;
    const p={x:at.point.x-at.tangent.z*d,z:at.point.z+at.tangent.x*d};
    let nearest=Infinity,maxClear=-Infinity;
    for(const road of CITY_MAP.roads){
      let local=Infinity;
      for(let i=1;i<road.points.length;i++){
        const a=road.points[i-1],b=road.points[i],dx=b.x-a.x,dz=b.z-a.z;
        const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
        local=Math.min(local,Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz));
      }
      nearest=Math.min(nearest,local);
      maxClear=Math.max(maxClear,road.width/2-local);
    }
    for(const poi of CITY_MAP.landmarks){
      const dx=p.x-poi.parking.center.x,dz=p.z-poi.parking.center.z;
      const a=Math.abs(dx*poi.parking.direction.x+dz*poi.parking.direction.z)-poi.parking.halfLength;
      const b=Math.abs(-dx*poi.parking.direction.z+dz*poi.parking.direction.x)-poi.parking.halfWidth;
      maxClear=Math.max(maxClear,a<=0&&b<=0?Math.min(-a,-b):-Math.hypot(Math.max(a,0),Math.max(b,0)));
    }
    near(projectRoad(p).distance,nearest,1e-6);
    near(drivableClearance(p),maxClear,1e-6);
    assert.equal(insideDrivable(p,.2),maxClear>=.2);
  }
});

test("mobility uses swept radius-aware corridors; sidewalk margins and dismount remain nearby",()=>{
  const r=cityRoad("mkad:2"),s=sampleRoad(r.id,r.length*.45);
  const offset=m=>({x:s.point.x-s.tangent.z*m,z:s.point.z+s.tangent.x*m});
  assert.ok(canRideCity(s.point,offset(15),.65));
  assert.equal(canRideCity(s.point,offset(18.7),.65),false);
  assert.ok(!canRideCity(s.point,{x:s.point.x+1e6,z:s.point.z}));
  const shoulder=offset(20.5),heading=Math.atan2(s.tangent.x,-s.tangent.z);
  assert.ok(insideCityWalkable(shoulder));
  assert.ok(!canRideCity(shoulder,shoulder));
  const exit=findCityDismount({...shoulder,yaw:heading},.28,1.3,1);
  assert.ok(exit&&canWalkCity(shoulder,exit));
  assert.ok(distance(exit,shoulder)<=1.6);
  assert.ok((exit.x-shoulder.x)*(-s.tangent.z)+(exit.z-shoulder.z)*s.tangent.x<0,
    "blocked preferred side must yield to safe nearby side");
  assert.equal(findCityDismount({x:9000,z:9000,yaw:0}),null);
});

test("walking reaches all real doors through access plazas without crossing solid buildings or open river",()=>{
  for(const poi of CITY_MAP.landmarks){
    assert.ok(canWalkCity(poi.parking.center,poi.building.door));
    assert.ok(insideCityWalkable(poi.building.door));
    assert.ok(!insideCityWalkable(poi.building.center));
    assert.ok(!canWalkCity(poi.building.door,poi.building.center));
  }
  assert.ok(!insideCityWalkable(CITY_MAP.river.points[0]));
  const road=CITY_MAP.roads.find(r=>r.bridges.length>0);
  assert.ok(insideCityWalkable(sampleRoad(road.id,road.bridges[0].offset).point));
});
