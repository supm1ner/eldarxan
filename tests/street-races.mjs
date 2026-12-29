import test from 'node:test';
import assert from 'node:assert/strict';
import {CITY_RUNS,StreetRace,sample,nearestStart,canStage} from '../src/street-races.ts';
import {cityRoad,projectRoad} from '../src/citymap.ts';
const pose=(c,s,l=2,speed=0)=>({...sample(c,s,l),speed});
const tick=(r,p,n=1,dt=1/60,near)=>{for(let i=0;i<n;i++)r.step(dt,p,near)};
const strips=[50,1280,2600].map(s=>nearestStart({x:2,z:-s},false));
test('six reachable physical starts, three recur on endless highway',()=>{
 for(const c of [...strips,...CITY_RUNS]){
   assert.ok(canStage(pose(c,-16),c));assert.ok(!canStage(pose(c,60),c));
   assert.ok(!canStage(pose(c,0,c.width),c));assert.ok(!canStage({...pose(c,-4),yaw:pose(c,-4).yaw+Math.PI},c));
   assert.ok(!canStage(pose(c,-10,2,18),c));assert.equal(nearestStart(pose(c,-8),!!c.road).id,c.id);
   if(c.road){assert.ok(cityRoad(c.road).length>c.at+c.length);for(let m=0;m<c.length;m+=8)assert.ok(projectRoad(sample(c,m)).distance<.01);}
 }
 assert.equal(nearestStart({x:0,z:-4150},false).at,4150);
});
test('passing gate never opts in; reset clears staged opponents and award',()=>{
 const r=new StreetRace(),c=strips[0];tick(r,pose(c,12),200);assert.equal(r.phase,'idle');
 assert.equal(r.start(c,pose(c,80)),false);assert.equal(r.start(c,pose(c,-8)),true);assert.equal(r.rivals.length,2);
 assert.equal(r.start(c,pose(c,-8)),false);tick(r,pose(c,-8),150);assert.equal(r.phase,'countdown');assert.equal(r.time,0);
 r.reset();assert.equal(r.phase,'idle');assert.equal(r.rivals.length,0);assert.equal(r.takeAward(),0);
});
test('continuous gates, opponent advancement, placement, single payout and replay',()=>{
 for(const c of [...strips,...CITY_RUNS]){
  for(const hz of [30,60,120]){const dt=1/hz,r=new StreetRace();r.start(c,pose(c,-10));tick(r,pose(c,-10),hz*3,dt);
    assert.equal(r.phase,'racing');let m=-10,seen=new Set();
    for(let i=0;i<hz*100&&r.phase==='racing';i++){m+=32*dt;r.step(dt,pose(c,m,2,32));seen.add(r.next)}
    assert.equal(r.phase,'result');assert.equal(r.next,4);assert.ok(r.time>8);assert.ok(r.rivals.every(v=>v.distance>90));assert.equal(seen.size,5);assert.ok(r.takeAward()>0);assert.equal(r.takeAward(),0);
    r.reset();assert.equal(r.start(c,pose(c,-14)),true);
  }
 }
});
test('wrong way, outside or skipped gates never count; stationary driver is overtaken',()=>{
 const c=strips[0],r=new StreetRace();r.start(c,pose(c,0));tick(r,pose(c,0),181);
 for(let m=1;m<c.length+1;m++)r.step(1/60,pose(c,m,c.width*2,60));assert.equal(r.next,0);
 r.step(1/60,pose(c,0));r.step(1/60,pose(c,c.length));assert.equal(r.next,0);tick(r,pose(c,0),600);assert.equal(r.rank,3);assert.equal(r.takeAward(),0);
});
test('rivals respond to obstructed lanes; timeout pays nothing',()=>{
 const c=strips[0],r=new StreetRace();r.start(c,pose(c,-9));tick(r,pose(c,-9),181);
 const bot=r.rivals[0],initial=bot.lane;const block=()=>[{...sample(c,bot.distance+7,initial),speed:0}];tick(r,pose(c,-9),240,1/60,block);
 assert.ok(Math.abs(bot.lane-initial)>2);tick(r,pose(c,-9),6000);assert.equal(r.phase,'result');assert.equal(r.timeout,true);assert.equal(r.takeAward(),0);
});
test('stock car physically drives out of its garage, brakes at a road sign, races amid live traffic and crosses the finish',async()=>{
 const {Race}=await import('../src/race.ts');let rng=913;const random=Math.random;
 try{
  Math.random=()=>((rng=Math.imul(1664525,rng)+1013904223>>>0)/2**32);
  const car=new Race(),r=new StreetRace(),dt=1/120;car.reset(true);let entered,won=0;
  const pose=()=>({x:car.x,z:-car.distance,yaw:car.yaw,speed:car.speed});
  for(let i=0;i<18000&&r.phase!=='result';i++){
   const gate=nearestStart(pose(),false),left=gate.at-car.distance;
   if(r.phase==='idle'&&!car.parking&&canStage(pose(),gate)){r.start(gate,pose());car.speed=car.lateral=car.rate=0;entered=car.distance;}
   const input=new Set([r.phase==='idle'&&!car.parking&&left<58&&car.speed>7?'KeyS':'KeyW']);
   if(r.locked)car.stepParkedTraffic(dt);else car.step(dt,input);
   r.step(dt,pose(),()=>car.traffic.map(a=>({x:a.x,z:a.z-car.distance,speed:a.speed})));won+=r.takeAward();
  }
  assert.ok(entered>=15&&entered<50);assert.equal(car.parking,false);assert.equal(r.next,4);assert.equal(r.phase,'result');assert.ok(car.distance>=410);
  assert.ok(r.time>9);assert.equal(won,420);assert.ok(car.traffic.length>5);
 }finally{Math.random=random}
});
