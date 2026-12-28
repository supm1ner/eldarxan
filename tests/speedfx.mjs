import {test} from "node:test";
import assert from "node:assert/strict";
import {targetSpeedFX,newSpeedFXState,stepSpeedFX,sampleRay,RAY_COUNT,speedFXSize} from "../src/speedfx-model.ts";
const input=(speed,extras={})=>({mode:"drive",speed,dt:1/60,...extras});
test("highway-speed intensity increases smoothly and only within [0,1]",()=>{
  let last=0;
  for(let speed=-10;speed<=100;speed++){
    const t=targetSpeedFX(input(speed));
    assert.ok(t.intensity>=last&&t.intensity<=1);
    last=t.intensity;
  }
  assert.equal(targetSpeedFX(input(10)).intensity,0);
  assert.ok(targetSpeedFX(input(44)).intensity>.4);
  assert.equal(targetSpeedFX(input(100)).intensity,1);
  assert.equal(targetSpeedFX(input(NaN)).intensity,0);
});
test("enabled by default and completely inactive for reduced motion, app opt-out, photo, menu, parked/rear camera",()=>{
  assert.ok(targetSpeedFX(input(54)).intensity>0);
  for(const extras of [{mode:"menu"},{mode:"paused"},{mode:"photo"},{mode:"foot"},{parking:true},{rearLook:true}])
    assert.equal(targetSpeedFX(input(70,{boost:true,slip:.8,...extras})).intensity,0);
  assert.equal(targetSpeedFX(input(70),false,false).intensity,0);
  assert.equal(targetSpeedFX(input(70),true,true).intensity,0);
  assert.ok(targetSpeedFX(input(70,{cockpit:true})).intensity<targetSpeedFX(input(70)).intensity);
});
test("drift has signed slip center bias and bounded tint; genuine boost accepts separate tint",()=>{
  const normal=targetSpeedFX(input(40)),left=targetSpeedFX(input(40,{slip:-.6})),right=targetSpeedFX(input(40,{slip:.6})),boost=targetSpeedFX(input(40,{boost:true}));
  assert.ok(left.shift>0&&right.shift<0);
  assert.ok(left.intensity>normal.intensity&&boost.intensity>normal.intensity);
  assert.ok(left.drift>0&&boost.boost>0&&boost.drift===0);
  const extreme=targetSpeedFX(input(1000,{slip:500,boost:true}));
  assert.ok(extreme.intensity<=1&&Math.abs(extreme.shift)<=.085);
});
test("smoothing ramps and fades without a spike; mode change/reduced motion conceals immediately",()=>{
  const s=newSpeedFXState();
  stepSpeedFX(s,input(60));assert.ok(s.intensity>0&&s.intensity<.2);
  for(let i=0;i<240;i++)stepSpeedFX(s,input(70));
  assert.ok(s.intensity>.99);
  stepSpeedFX(s,input(0));assert.ok(s.intensity>.8&&s.intensity<1);
  for(let i=0;i<240;i++)stepSpeedFX(s,input(0));assert.ok(s.intensity<.001);
  stepSpeedFX(s,input(70),true,true);assert.equal(s.intensity,0);
});
test("continuous peripheral ray samples never enter central road window; opacity bounded",()=>{
  const s=newSpeedFXState();s.intensity=1;
  for(const shift of [-.085,0,.085]){
    s.shift=shift;
    for(let p=0;p<30;p++){
      s.phase=p/21;
      for(let i=0;i<RAY_COUNT;i++){
        const ray=sampleRay(i,s);
        assert.ok(ray.alpha>=0&&ray.alpha<=.47);
        assert.ok(ray.x0<.24&&ray.x1<.24||ray.x0>.76&&ray.x1>.76);
        assert.ok(ray.width>0&&ray.width<2);
      }
    }
  }
});
test("canvas allocation caps pixel work for desktop, portrait, low res and malformed dimensions",()=>{
  for(const dims of [[1920,1080],[3840,2160],[390,844],[640,400],[0,NaN]]){
    const s=speedFXSize(...dims);
    assert.ok(s.width<=960&&s.height<=640&&s.width*s.height<=455000);
    assert.ok(s.width>=1&&s.height>=1);
  }
});
