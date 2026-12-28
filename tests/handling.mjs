import { test } from "node:test";
import assert from "node:assert/strict";
import { Vehicle } from "../src/vehicle.ts";
import { Race } from "../src/race.ts";

const dt = 1 / 120;
function drive(vehicle, seconds, ...buttons) {
  const keys = new Set(buttons);
  for (let i = 0; i < Math.round(seconds / dt); i++) vehicle.drive(dt, keys);
}
function raceStep(race, seconds, ...buttons) {
  const keys = new Set(buttons);
  for (let i = 0; i < Math.round(seconds / dt); i++) race.step(dt, keys);
}

test("highway lane shift follows input and settles without snapping or continuing into a barrier", () => {
  for (const speed of [25, 40, 60]) {
    const a = new Vehicle(), b = new Vehicle();
    a.speed = b.speed = speed;
    a.roadAssist = b.roadAssist = true;
    let maximumJump = 0;
    for (let n = 0; n < 96; n++) {
      const before = a.x;
      a.drive(dt, new Set(["KeyD"]));
      b.drive(dt, new Set(["KeyA"]));
      maximumJump = Math.max(maximumJump, Math.abs(a.x - before));
    }
    drive(a, 1.1); drive(b, 1.1);
    assert.ok(a.x - 2 > 3 && a.x - 2 < 4.4);
    assert.ok(Math.abs(a.x + b.x - 4) < 1e-8);
    assert.ok(Math.abs(a.yaw) < .025 && Math.abs(a.rate) < .07);
    assert.ok(maximumJump < .08);
  }
});

test("powered highway drift holds a visible slip angle for several seconds without looping around", () => {
  for (const initialSpeed of [15, 25, 40, 60]) {
    const v = new Vehicle();
    v.speed = initialSpeed;
    v.roadAssist = true;
    drive(v, .4, "KeyW", "KeyA", "Space");
    drive(v, 3, "KeyW", "KeyA");
    assert.ok(v.driftAmount > .7 && v.slip > .19 && v.slip < .45);
    assert.ok(Math.abs(v.yaw) < .6 && Math.abs(v.rate) < .12);
    assert.ok(v.forward > initialSpeed * .65);
  }
});

test("steer-and-throttle catch recovers on the actual highway and earns one drift event either way", () => {
  for (const speed of [15, 25, 40, 60]) for (const direction of [-1, 1]) {
    const r = new Race();
    r.x = -2 * direction;
    r.distance = 350;
    r.traffic = [];
    r.speed = speed;
    const turn = direction < 0 ? "KeyA" : "KeyD";
    const opposite = direction < 0 ? "KeyD" : "KeyA";
    raceStep(r, .35, "KeyW", turn, "Space");
    raceStep(r, .65, "KeyW", turn);
    const events = r.drainEvents();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "drift");
    assert.ok(events[0].angle * -direction > .29);
    raceStep(r, .35, "KeyW", opposite);
    raceStep(r, 1, "KeyW");
    assert.ok(Math.abs(r.x) < 6 && Math.abs(r.yaw) < .025);
    assert.ok(Math.abs(r.slip) < .02 && Math.abs(r.rate) < .06);
    assert.deepEqual(r.drainEvents(), []);
  }
});

test("opposing steering during a held handbrake catches the existing slide before starting another", () => {
  const v = new Vehicle();
  v.speed = 40;
  v.roadAssist = true;
  drive(v, .55, "KeyW", "KeyA", "Space");
  assert.ok(v.driftAmount > .9 && v.slip > .3);
  drive(v, .22, "KeyW", "KeyD", "Space");
  assert.ok(v.driftAmount < .35 && v.yaw < 0);
  drive(v, 1.3, "KeyW");
  assert.ok(Math.abs(v.yaw) < .07 && Math.abs(v.slip) < .025);
});

test("vehicle character tuning affects physical steering response and drift, and survives reset", () => {
  const calmer = new Race(), nimble = new Race();
  calmer.setTuning({ response: .76, steer: .88, drift: .72 });
  nimble.setTuning({ response: 1.29, steer: 1.12, drift: 1.25 });
  calmer.reset(); nimble.reset();
  assert.equal(nimble.tuning.response, 1.29);
  assert.equal(calmer.tuning.drift, .72);
  for (const v of [calmer, nimble]) {
    v.speed = 25; v.roadAssist = true;
    drive(v, 22 / 120, "KeyD");
  }
  assert.ok(nimble.steering > calmer.steering * 1.5);
  calmer.reset(); nimble.reset();
  for (const v of [calmer, nimble]) {
    v.speed = 25; v.roadAssist = true;
    drive(v, .4, "KeyW", "KeyA", "Space");
    drive(v, 1.5, "KeyW", "KeyA");
  }
  assert.ok(nimble.slip > calmer.slip + .1);
  assert.ok(Math.abs(nimble.yaw) < .7);
});

test("short steering taps remain responsive, and low-speed garage steering stays unrestricted", () => {
  const high = new Vehicle(), low = new Vehicle();
  high.speed = 50; high.roadAssist = true;
  drive(high, .075, "KeyD");
  const steer = high.steering;
  assert.ok(steer > 0 && steer < .08);
  drive(high, .3);
  assert.ok(Math.abs(high.steering) < steer);
  low.speed = 7;
  drive(low, 1.2, "KeyW", "KeyA");
  assert.ok(low.yaw < -.6);
});
