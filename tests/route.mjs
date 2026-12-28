import test from "node:test";
import assert from "node:assert/strict";
import { roadRightAt, roadLimitsAt, nearestCafe, laneCentersAt, cafeOffset } from "../src/route.ts";
import { pavement } from "../src/asphalt.ts";
import { Texture } from "three";

test("rare highway transitions retain stable legal lane centres and smooth road edges", () => {
  assert.deepEqual([0,700,1450,1980].map(d=>laneCentersAt(d).length),[4,5,4,3]);
  for(let s=-2640; s<3000; s+=1) {
    const right=roadRightAt(s), lanes=laneCentersAt(s);
    assert.ok(Math.abs(right-roadRightAt(s+1))<.066);
    assert.ok(lanes.every(x=>x-1>-8 && x+1<right));
    assert.deepEqual(lanes, laneCentersAt(s+2640));
    assert.ok(roadLimitsAt(s).right >= right);
  }
});
test("every café is reachable via a tapered apron with a distinct walk-in door",()=>{
  for(let i=-2;i<4;i++) {
    const stop=nearestCafe(260+i*1320+72), d=stop.distance;
    assert.equal(stop.id,i);assert.equal(cafeOffset(d),0);
    const l=roadLimitsAt(d);
    assert.ok(stop.bayX>roadRightAt(d) && stop.bayX+1<l.right && stop.doorX>l.right && stop.counterX>stop.doorX);
    for(const dir of [-1,1]) {
      assert.equal(roadLimitsAt(d+dir*86).right,roadRightAt(d+dir*86));
      for(let step=1;step<90;step++)assert.ok(Math.abs(roadLimitsAt(d+dir*step).right-roadLimitsAt(d+dir*(step-1)).right)<.35);
    }
  }
});
test("one reusable reflector covers both horizons and its sampled edges follow the physics even in reverse",()=>{
  const p=pavement(new Texture(),false,true), geom=p.plane.geometry, pos=geom.attributes.position, edge=geom.attributes.laneEdge;
  const original=pos.array;
  for(const station of [0,3.9,4,207,260,565,703,1949,3402,-663.5,-2.01,0]) {
    p.update(-2,0,.3,station,true);
    assert.equal(pos.array,original);
    // Local plane rotates −90° about X, so z(world)=plane.z-local Y.
    assert.ok(p.plane.position.z-pos.getY(0)<-355);
    assert.ok(p.plane.position.z-pos.getY(pos.count-1)>355);
    for(let j=0;j<pos.count;j+=2) {
      const d=station-(p.plane.position.z-pos.getY(j));
      assert.ok(Math.abs(edge.getX(j)-roadRightAt(d))<1e-5);
      assert.ok(Math.abs(pos.getX(j+1)-roadLimitsAt(d).right)<1e-5);
      assert.equal(pos.getX(j),-8);
    }
  }
});
