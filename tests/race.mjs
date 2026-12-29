import { test } from "node:test";
import assert from "node:assert/strict";
import { Race } from "../src/race.ts";
import { roadLimitsAt, roadRightAt } from "../src/route.ts";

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
  // The struck van now absorbs momentum: separation is relative, not an
  // artificial bounce below the van's pre-impact speed.
  assert.ok(r.speed < 40 && r.traffic[0].speed > 14);
  assert.ok(r.forward < r.traffic[0].speed);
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
test("handbrake suppresses rear wheel rotation; progressive pressure relief and countersteering recover traction", () => {
  const drift = new Race(),
    normal = new Race();
  for (const r of [drift, normal]) {
    r.parking = true;
    r.speed = 15;
  }
  step(normal, 60, "KeyA");
  step(drift, 60, "KeyA", "Space");
  assert.ok(Math.abs(drift.slip) > 3 * Math.abs(normal.slip));
  // The actual rear tyre is nearly locked, not forcibly frozen by a key.
  // Some rotation during pressure ramp and subsequent relief is real.
  assert.ok(drift.wheels[2]>=0&&drift.wheels[2]<normal.wheels[2]*.20);
  assert.ok(drift.wheels[3]>=0&&drift.wheels[3]<normal.wheels[3]*.20);
  assert.ok(drift.wheels[0]>normal.wheels[0]*.8);
  const rearBeforeCatch=drift.wheels[2];
  step(drift, 60, "KeyD");
  step(drift, 60);
  assert.ok(drift.wheels[2]-rearBeforeCatch>10);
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
          Number.isFinite(v.speed) &&
          v.speed >= 0 &&
          v.x >= -7.09 &&
          v.x + 0.91 <= roadRightAt(r.distance - v.z) + 0.01,
      ),
    );
    const { left, right } = roadLimitsAt(r.distance);
    assert.ok(r.x >= left + 0.94 - 0.01 && r.x <= right - 0.94 + 0.01);
  }
});
import { Vehicle } from "../src/vehicle.ts";
test("release handbrake without countersteer: slip and yaw settle under power", () => {
  for (const speed of [15, 25, 40, 60])
    for (const ticks of [60, 100, 150]) {
      const v = new Vehicle();
      v.speed = speed;
      const turn = new Set(["KeyW", "KeyA", "Space"]);
      for (let i = 0; i < ticks; i++) v.drive(1 / 120, turn);
      assert.ok(Math.abs(v.slip) > 0.1);
      const gas = new Set(["KeyW"]);
      for (let i = 0; i < 144; i++) v.drive(1 / 120, gas);
      assert.ok(
        Math.abs(v.slip) < 0.035 && Math.abs(v.rate) < 0.1 && v.speed > 5,
      );
    }
});
