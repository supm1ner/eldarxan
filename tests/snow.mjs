import test from "node:test";
import assert from "node:assert/strict";
import { snowStep,frostNoise } from "../src/snowfx.ts";
test("snowfall integrates elapsed time, not frames, and wind sheds settled powder",()=>{
  for(const speed of [0,17,38,60]) {
    const uniform=snowStep(0,20,speed,true);
    let stepped=0;for(let i=0;i<1200;i++)stepped=snowStep(stepped,1/60,speed,true);
    assert.ok(Math.abs(uniform-stepped)<1e-10);
  }
  assert.ok(snowStep(.8,10,55,true)<.8);
  assert.ok(snowStep(.8,10,0,true)>.8);
  assert.ok(snowStep(.8,10,0,false)<.8);
  assert.equal(snowStep(0,10,10,false),0);
});
test("snow coating and frost share a finite deterministic seamless noise resource",()=>{
  const m=frostNoise();assert.equal(m,frostNoise());
  assert.equal(m.image.width,192);assert.equal(m.image.height,192);
  const bytes=m.image.data;
  assert.equal(bytes.length,4*192*192);
  for(let k=0;k<3;k++){
    let mn=255,mx=0;
    for(let i=k;i<bytes.length;i+=4){mn=Math.min(mn,bytes[i]);mx=Math.max(mx,bytes[i]);}
    assert.ok(mx-mn>100);
  }
});
