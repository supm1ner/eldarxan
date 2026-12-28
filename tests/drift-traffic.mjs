import { test } from "node:test";
import assert from "node:assert/strict";
import { Race } from "../src/race.ts";
import { Vehicle } from "../src/vehicle.ts";
import { population, plan, moveTraffic } from "../src/traffic.ts";
import { roadRightAt } from "../src/route.ts";
const dt = 1 / 120;
function drive(v, frames, ...keys) {
  const input = new Set(keys);
  for (let n = 0; n < frames; n++) v.drive(dt, input);
}
function step(r, frames, ...keys) {
  const input = new Set(keys);
  for (let n = 0; n < frames; n++) r.step(dt, input);
}
function scalar(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test("timed handbrake tap sets up a powered slide; countersteer catches it in either direction", () => {
  for (const speed of [15, 24, 40, 60])
    for (const right of [false, true]) {
      const v = new Vehicle();
      v.speed = speed;
      const turn = right ? "KeyD" : "KeyA",
        recover = right ? "KeyA" : "KeyD",
        sign = right ? -1 : 1;
      drive(v, 48, "KeyW", turn, "Space");
      drive(v, 72, "KeyW", turn);
      assert.ok(v.slip * sign > 0.19 && v.slip * sign < 0.7);
      assert.ok(v.speed > speed * 0.72 && Math.abs(v.rate) < 1.2);
      drive(v, 42, "KeyW", recover);
      drive(v, 90, "KeyW");
      assert.ok(Math.abs(v.slip) < 0.04 && Math.abs(v.rate) < 0.1);
    }
});
test("sustained slide pays discrete distance-time events, never for parking or standing burnouts", () => {
  const r = new Race();
  r.traffic = [];
  r.speed = 18;
  r.distance = 120;
  r.x = -2;
  r.yaw = 0.19;
  step(r, 40, "Space", "KeyA", "KeyW");
  assert.deepEqual(r.drainEvents(), []);
  step(r, 75, "KeyA", "KeyW");
  const out = r.drainEvents();
  assert.equal(out.length, 1);
  assert.equal(out[0].type, "drift");
  assert.ok(out[0].seconds >= 0.65 && Math.abs(out[0].angle) > 0.19);
  assert.deepEqual(r.drainEvents(), []);
  const parked = new Race();
  parked.parking = true;
  step(parked, 240, "Space", "KeyA");
  assert.deepEqual(parked.drainEvents(), []);
});
test("pass requires crossing the player's longitudinal position; crash emits severity once", () => {
  const r = new Race();
  r.speed = 36;
  r.traffic = [{ x: 4.6, z: 2, speed: 10, passed: false }];
  step(r, 1);
  assert.deepEqual(r.drainEvents(), []);
  r.traffic = [{ x: 4.6, z: -0.05, speed: 10, passed: false }];
  step(r, 25);
  const passes = r.drainEvents();
  assert.equal(passes.length, 1);
  assert.equal(passes[0].type, "pass");
  assert.equal(passes[0].close, true);
  r.traffic = [{ x: 2, z: -4.49, speed: 12, passed: false }];
  step(r, 12);
  const hits = r.drainEvents();
  assert.equal(hits.length, 1);
  assert.equal(hits[0].type, "impact");
  assert.ok(hits[0].severity > 0.8 && hits[0].severity <= 1);
  assert.equal(hits[0].side, 0);
  assert.equal(hits[0].zone, "front");
  assert.equal(hits[0].trafficIndex, 0);
  assert.equal(hits[0].trafficZone, "rear");
  assert.equal(r.combo, 1);
});
test("tuning applies relative to stock once and survives a reset", () => {
  const stock = new Vehicle(),
    tuned = new Race();
  tuned.setTuning({ power: 1.45, brakes: 1.3 });
  tuned.setTuning({ power: 1.45, brakes: 1.3 });
  tuned.reset();
  assert.equal(tuned.tuning.power, 1.45);
  stock.speed = tuned.speed = 25;
  drive(stock, 120, "KeyW");
  drive(tuned, 120, "KeyW");
  assert.ok(tuned.speed > stock.speed + 0.3);
  stock.speed = tuned.speed = 25;
  drive(stock, 66, "KeyS");
  drive(tuned, 66, "KeyS");
  assert.ok(tuned.speed < stock.speed);
  tuned.setTuning({ power: NaN, steer: Infinity });
  assert.equal(tuned.tuning.power, 1);
  assert.equal(tuned.tuning.steer, 1);
});
test("seeded population has four distinct driving styles and visibly different cruise speeds", () => {
  const a = population(scalar(42)),
    b = population(scalar(42));
  assert.deepEqual(a, b);
  const styles = new Set(a.map((v) => v.personality));
  assert.equal(styles.size, 4);
  for (const v of a) assert.ok(Number.isFinite(v.desired) && v.speed > 0);
  const careful = a.filter((v) => v.personality === "careful"),
    express = a.filter((v) => v.personality === "express");
  assert.ok(
    Math.min(...express.map((v) => v.speed)) >
      Math.max(...careful.map((v) => v.speed)) + 12,
  );
  assert.ok(careful[0].headway > express[0].headway);
});
test("NPCs signal and merge before their lane ends; café apron belongs to player, not NPCs", () => {
  const v = {
    x: 6,
    goal: 6,
    z: 0,
    desired: 30,
    headway: 1,
    speed: 30,
    passed: false,
    wait: 0,
  };
  let d = 1700,
    merged = false,
    signaled = false;
  for (let i = 0; i < 1600; i++) {
    if (i % 20 === 0) plan([v], -6, 0, d);
    signaled ||= v.indicator === -1;
    moveTraffic([v], dt, -6, 0, d);
    d += v.speed * dt;
    assert.ok(v.x + 0.91 <= roadRightAt(d) + 0.001);
    if (v.x < 2.12) merged = true;
    if (d > 1940) break;
  }
  assert.ok(signaled && merged && d > 1940);
  const r = new Race();
  r.distance = 260;
  r.x = 15.5;
  r.traffic = [];
  step(r, 1);
  assert.equal(r.x, 15.5);
  r.distance = 50;
  step(r, 1);
  assert.ok(r.x <= 7.061);
});
test("garage-to-road handoff keeps body heading and speed continuous", () => {
  const r = new Race();
  r.parking = true;
  r.speed = 18;
  r.distance = 42.94;
  r.yaw = 0.18;
  r.traffic = [];
  step(r, 1);
  assert.equal(r.parking, false);
  assert.ok(r.yaw > 0.15 && r.speed > 17.6);
});
test("the road stays alive on foot without moving the parked car or awarding coins", () => {
  const r = new Race();
  r.speed = 11;
  r.distance = 200;
  r.traffic = [{ x: -6, z: -10, speed: 18, passed: false }];
  for (let i = 0; i < 120; i++) r.stepParkedTraffic(dt);
  assert.equal(r.distance, 200);
  assert.equal(r.x, 2);
  assert.ok(Math.abs(r.traffic[0].z + 28) < 1e-7);
  assert.deepEqual(r.drainEvents(), []);
});

test("rear and oblique wall impacts identify struck body region without an NPC index", () => {
  const r = new Race();
  r.traffic = [{ x: 2, z: 4.3, speed: 28, passed: false }];
  step(r, 1);
  const e = r.drainEvents()[0];
  assert.equal(e.type, "impact");
  assert.equal(e.zone, "rear");
  assert.equal(e.trafficIndex, 0);
  assert.equal(e.trafficZone, "front");
  const wall = new Race();
  wall.yaw = Math.PI / 2;
  wall.x = 7;
  wall.speed = 12;
  wall.traffic = [];
  step(wall, 1);
  const w = wall.drainEvents()[0];
  assert.equal(w.type, "impact");
  assert.equal(w.zone, "front");
  assert.equal(w.trafficIndex, undefined);
});
