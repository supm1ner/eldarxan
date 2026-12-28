import {test} from "node:test";
import assert from "node:assert/strict";
import {readProgress, carKey, freshRun, maneuver, price, purchase, tuning, level, credit, prepareDay, chart, answer, DAILY_LAB_LIMIT} from "../src/economy.ts";
const fresh=()=>readProgress(null);
test("old profile scores do not become coins; broken/unknown saves safely start empty",()=>{
  for(const text of [null,"{","null","[]",'{"best":999,"name":"Имя"}','{"v":58,"coins":9}']) assert.equal(readProgress(text).coins,0);
});
test("persisted balances, levels and challenge progress are bounds-checked",()=>{
  const s=readProgress('{"v":1,"coins":2.7,"earned":-2,"cars":{"sport":{"engine":900,"handling":-1},"__proto__":{"brakes":4}},"lab":{"day":"2026-12-28","round":-2,"bonus":200}}');
  assert.equal(s.coins,2);assert.equal(s.earned,2);assert.deepEqual(s.cars.sport,{engine:4,handling:0,brakes:0});assert.ok(!Object.hasOwn(s.cars,"__proto__"));
  assert.equal(carKey("constructor"),"default");assert.equal(s.lab.bonus,DAILY_LAB_LIMIT);assert.equal(s.lab.round,0);
});
test("normal, near and sustained drift use fixed skill awards; repeated drift sample is rate-limited",()=>{
  const s=fresh(),r=freshRun();
  assert.equal(maneuver(s,r,"pass",.25,0).coins,2);
  assert.equal(maneuver(s,r,"pass",1,1).coins,6);
  assert.equal(maneuver(s,r,"drift",.8,2).coins,3);
  assert.equal(maneuver(s,r,"drift",.8,2.65),null);
  assert.equal(maneuver(s,r,"drift",.8,3.3).coins,6);assert.equal(s.slides,2);assert.equal(s.passes,2);
});
test("streak increases every three actions up to ×4, expires on a gap or impact",()=>{
  const s=fresh(),r=freshRun();let m;
  for(let i=0;i<21;i++)m=maneuver(s,r,"pass",1,i);
  assert.equal(m.multiplier,4);assert.equal(m.coins,24);assert.equal(s.bestSeries,21);
  assert.equal(maneuver(s,r,"pass",1,26).multiplier,1);
  assert.equal(maneuver(s,r,"crash",1,26.1).coins,0);
  assert.equal(maneuver(s,r,"pass",1,26.2),null);
  assert.equal(maneuver(s,r,"pass",1,26.7).series,1);
});
test("invalid and stale samples cannot credit progress; collision doesn't take banked coins",()=>{
  const s=fresh(),r=freshRun();maneuver(s,r,"pass",1,1);const bal=s.coins;
  for(const [k,q,t] of [["pass",1,-2],["pass",NaN,2],["other",1,2],["drift",1,Infinity],["pass",1,0.1]])assert.equal(maneuver(s,r,k,q,t),null);
  maneuver(s,r,"crash",1,2);assert.equal(s.coins,bal);
});
test("upgrade purchase is atomic, meaningful per-car and bounded at four levels",()=>{
  const s=fresh();assert.equal(purchase(s,"bmw","engine"),false);credit(s,1000);
  for(let i=0;i<4;i++){const before=s.coins;assert.equal(purchase(s,"bmw","engine"),true);assert.equal(s.coins,before-price("engine",i));}
  const final=s.coins;assert.equal(price("engine",4),null);assert.equal(purchase(s,"bmw","engine"),false);assert.equal(s.coins,final);
  assert.equal(level(s,"wagon","engine"),0);assert.ok(tuning(s,"bmw").engine>1.2);assert.equal(tuning(s,"bmw").brakes,1);
  assert.equal(purchase(s,"wagon","brakes"),true);assert.ok(tuning(s,"wagon").brakes>1);
  assert.equal(purchase(s,"wagon","handling"),true);assert.ok(tuning(s,"wagon").handling>1);
  const restored=readProgress(JSON.stringify(s));assert.equal(restored.coins,s.coins);assert.deepEqual(tuning(restored,"wagon"),tuning(s,"wagon"));
});
test("lesson outcome follows a learnable trend; both directions occur without market data",()=>{
  const s=fresh();prepareDay(s,"2026-12-28");const signs=new Set();
  for(let i=0;i<60;i++){
    const lesson=chart(s), y=lesson.values;assert.deepEqual(lesson,chart(s));assert.equal(y.length,17);
    signs.add(lesson.answer);
    const direction=y.at(-1)>y.at(-5)?"up":"down";
    assert.equal(lesson.answer,direction);assert.equal(lesson.next>y.at(-1)?"up":"down",direction);
    answer(s,lesson.id,direction);
  }
  assert.equal(signs.size,2);
});
test("wrong chart answer costs nothing, each lesson resolves once, daily bonus persists, practise remains available",()=>{
  const s=fresh();credit(s,2);prepareDay(s,"2026-12-28");const a=chart(s);
  assert.deepEqual(answer(s,a.id,a.answer==="up"?"down":"up"),{correct:false,coins:0});assert.equal(s.coins,2);
  assert.equal(answer(s,a.id,a.answer),null);
  for(let i=0;i<5;i++){const b=chart(s);answer(s,b.id,b.answer)}
  assert.equal(s.coins,2+DAILY_LAB_LIMIT);
  const restored=readProgress(JSON.stringify(s));const b=chart(restored);assert.deepEqual(answer(restored,b.id,b.answer),{correct:true,coins:0});
  prepareDay(restored,"2026-12-26");assert.equal(restored.lab.bonus,DAILY_LAB_LIMIT);
  prepareDay(restored,"2026-12-29");assert.equal(restored.lab.bonus,0);assert.equal(restored.lab.round,0);
  assert.equal(answer(restored,b.id,b.answer),null);
});
