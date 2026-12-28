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
test("braking, barriers and traffic recycling", () => {
  const r = new Race();
  const keys = new Set(["KeyW", "KeyD"]);
  for (let i = 0; i < 12000; i++) r.step(1 / 120, keys);
  assert.ok(r.x <= 7 && r.distance > 0);
  assert.ok(r.traffic.every((v) => v.z >= -292 && v.z <= 24));
  for (let i = 0; i < 800; i++) r.step(1 / 120, new Set(["KeyS"]));
  assert.equal(r.speed, 0);
});
test("tap, lane change and steering release at motorway speed", () => {
  function drive(ticks) {
    const r = new Race();
    r.traffic = [];
    r.speed = 35;
    for (let i = 0; i < ticks + 40; i++)
      r.step(1 / 120, new Set(i < ticks ? ["KeyA"] : []));
    assert.ok(Math.abs(r.lateral) < 0.01);
    return 2 - r.x;
  }
  assert.ok(drive(12) > 0.1 && drive(12) < 0.5);
  assert.ok(Math.abs(drive(98) - 4) < 0.35);
});
