import { test } from "node:test";
import assert from "node:assert/strict";
import { Race } from "../src/race.ts";

test("close pass scores once and a collision cancels the multiplier", () => {
  const r = new Race();
  r.speed = 40;
  r.traffic = [{ x: 4.5, z: -0.05, speed: 14, passed: false }];
  for (let i = 0; i < 60; i++) r.step(1 / 120, new Set());
  assert.equal(r.points, 250);
  assert.equal(r.combo, 2);
  r.traffic = [{ x: 2, z: -4.51, speed: 14, passed: false }];
  r.step(1 / 120, new Set());
  assert.equal(r.combo, 1);
  assert.ok(r.speed < 14);
});
import { plan, moveTraffic } from "../src/traffic.ts";
function step(r, n, ...inputs) {
  const keys = new Set(inputs);
  for (let i = 0; i < n; i++) r.step(1 / 120, keys);
}
test("steering cannot translate or rotate a parked car", () => {
  const r = new Race();
  r.parking = true;
  step(r, 300, "KeyA");
  assert.deepEqual([r.speed, r.x, r.distance, r.yaw], [0, 2, 0, 0]);
  step(r, 120, "KeyW", "KeyA");
  assert.ok(r.distance > 0 && r.x < 2 && r.yaw < 0);
});
test("brake to standstill, then engage reverse", () => {
  const r = new Race();
  r.speed = 10;
  r.parking = true;
  step(r, 144, "KeyS");
  assert.equal(r.speed, 0);
  step(r, 120, "KeyS");
  assert.ok(r.speed < 0);
});
test("handbrake locks rear wheels; countersteering recovers traction", () => {
  const drift = new Race(),
    normal = new Race();
  for (const r of [drift, normal]) {
    r.parking = true;
    r.speed = 15;
  }
  step(normal, 60, "KeyA");
  step(drift, 60, "KeyA", "Space");
  assert.ok(Math.abs(drift.slip) > 3 * Math.abs(normal.slip));
  assert.equal(drift.wheels[2], 0);
  assert.ok(drift.wheels[0] > 0);
  step(drift, 60, "KeyD");
  step(drift, 60);
  assert.ok(
    Math.abs(drift.slip) < 0.04 &&
      Math.abs(drift.rate) < 0.1 &&
      drift.speed > 10,
  );
});
test("parking exit opens on the straight approach", () => {
  const r = new Race();
  r.parking = true;
  step(r, 520, "KeyW");
  assert.equal(r.parking, false);
  assert.ok(r.speed > 20);
});
const driver = (x, z, speed) => ({
  x,
  z,
  speed,
  goal: x,
  desired: 34,
  headway: 1,
  wait: 0,
  passed: false,
});
test("driver avoids fast follower then signals and overtakes slower leader", () => {
  const car = driver(6, -30, 25),
    leader = driver(6, -53, 13),
    fast = driver(2, -5, 42);
  plan([car, leader, fast], -6, 0);
  assert.equal(car.goal, 6);
  moveTraffic([car, leader, fast], 0.05, -6, 0);
  assert.ok(car.brake && car.speed < 25);
  plan([car, leader], -6, 0);
  assert.equal(car.indicator, -1);
  assert.equal(car.goal, 2);
  moveTraffic([car, leader], 0.1, -6, 0);
  assert.equal(car.x, 6);
  for (let i = 0; i < 80; i++) moveTraffic([car, leader], 0.05, -6, 0);
  assert.ok(Math.abs(car.x - 2) < 0.1);
});
test("traffic brakes behind player and does not teleport into player lane", () => {
  const a = driver(2, 17, 30);
  moveTraffic([a], 0.1, 2, 7);
  assert.ok(a.brake && a.speed < 30);
  const r = new Race();
  for (let n = 0; n < 60; n++) {
    step(r, 120, "KeyW");
    assert.ok(
      r.traffic.every(
        (v) =>
          Number.isFinite(v.speed) && v.speed >= 0 && Math.abs(v.x) <= 6.01,
      ),
    );
    assert.ok(Math.abs(r.x) <= 7.06);
  }
});
