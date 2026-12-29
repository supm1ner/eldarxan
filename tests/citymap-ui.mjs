import {test} from "node:test";
import assert from "node:assert/strict";
import {CITY_MAP, navigateToLandmark} from "../src/citymap.ts";
import {pathFor,mapProjection,miniViewBox,headingDegrees,roadDistance,poiRoute,validCityPoint} from "../src/citymap-view.ts";
test("map path contains actual graph samples, with north up and consistent projection",()=>{
  const road=CITY_MAP.roads[5],d=pathFor(road.points),nums=d.match(/[-]?\d+\.\d+/g).map(Number);
  assert.equal(nums.length,road.points.length*2);
  const a=mapProjection.project(road.points[0]),b=mapProjection.project(road.points.at(-1));
  assert.ok(Math.abs(nums[0]-a.x)<.011&&Math.abs(nums[1]-a.y)<.011);
  assert.ok(Math.abs(nums.at(-2)-b.x)<.011&&Math.abs(nums.at(-1)-b.y)<.011);
  assert.ok(mapProjection.project({x:0,z:-100}).y<mapProjection.project({x:0,z:100}).y);
  assert.equal(pathFor([{x:NaN,z:0}]),"");
});
test("local map centered on player, bounded range and real orientation",()=>{
  const p=CITY_MAP.nodes[18].point,q=mapProjection.project(p),[x,y,w,h]=miniViewBox(p).split(" ").map(Number);
  assert.ok(Math.abs(x+w/2-q.x)<.02&&Math.abs(y+h/2-q.y)<.02);
  assert.ok(w>0&&h>0);assert.equal(miniViewBox(null),"0 0 1000 820");
  assert.equal(headingDegrees(Math.PI/2),90);assert.equal(headingDegrees(-Math.PI/2),270);
  assert.equal(headingDegrees(NaN),0);assert.equal(validCityPoint(null),false);
});
test("all five destination lines come directly from graph routing and never fake a route outside city",()=>{
  assert.equal(CITY_MAP.landmarks.length,5);
  assert.equal(CITY_MAP.landmarks.filter(p=>p.kind==="office").length,1);
  assert.equal(CITY_MAP.landmarks.filter(p=>p.kind==="coffee").length,3);
  const from=CITY_MAP.nodes[1].point;
  for(const poi of CITY_MAP.landmarks){
    const r=poiRoute(from,poi.id);
    assert.deepEqual(r,navigateToLandmark(from,poi.id));assert.ok(r&&r.distance>=0&&r.points.length>0);
    assert.ok(pathFor(r.points).startsWith("M"));
  }
  assert.equal(poiRoute(from,"missing"),null);assert.equal(poiRoute(null,"univermag"),null);
  assert.equal(poiRoute({x:1e8,z:1e8},"univermag"),null);
  assert.equal(roadDistance(155),"160 м");assert.match(roadDistance(1560),/^1[,.]6 км$/);
});
