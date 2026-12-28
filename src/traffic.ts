import { clamp } from "./vehicle.ts";
import { laneCentersAt } from "./route.ts";
export type Temperament = "careful" | "commuter" | "touring" | "express";
type Profile = {
  kind: Temperament;
  pace: number;
  spread: number;
  headway: number;
  accel: number;
  courtesy: number;
  passAhead: number;
  traverse: number;
  rhythm: number;
};
const profiles: readonly Profile[] = [
  {
    kind: "careful",
    pace: 16,
    spread: 4,
    headway: 1.65,
    accel: 1.25,
    courtesy: 1.15,
    passAhead: 1.55,
    traverse: 1.55,
    rhythm: 0.5,
  },
  {
    kind: "commuter",
    pace: 24,
    spread: 5,
    headway: 1.25,
    accel: 2.05,
    courtesy: 1.0,
    passAhead: 2.0,
    traverse: 2.1,
    rhythm: 1.2,
  },
  {
    kind: "touring",
    pace: 30,
    spread: 5,
    headway: 1.1,
    accel: 2.5,
    courtesy: 0.95,
    passAhead: 2.3,
    traverse: 2.45,
    rhythm: 0.9,
  },
  {
    kind: "express",
    pace: 39,
    spread: 7,
    headway: 0.88,
    accel: 3.3,
    courtesy: 0.88,
    passAhead: 2.65,
    traverse: 2.85,
    rhythm: 1.9,
  },
];
export type Driver = {
  x: number;
  z: number;
  speed: number;
  passed: boolean;
  goal?: number;
  desired?: number;
  wait?: number;
  headway?: number;
  brake?: boolean;
  indicator?: number;
  vx?: number;
  personality?: Temperament;
  profile?: number;
  rhythm?: number;
  signalLead?: number;
  sense?: number;
  accel?: number;
  recycleWait?: number;
};
export function closestLane(centers: readonly number[], x: number) {
  let best = centers[0];
  for (const c of centers) if (Math.abs(c - x) < Math.abs(best - x)) best = c;
  return best;
}
export function population(random: () => number = Math.random): Driver[] {
  // Let initial left and right lanes have different neighbours. The order is
  // not coupled to lane number; a given lane can contain any temperament.
  return Array.from({ length: 28 }, (_, i) => {
    const z = -42 - i * 16 - random() * 7;
    const lanes = laneCentersAt(-z);
    const lane = lanes[(i * 3 + Math.floor(i / 8)) % lanes.length];
    const profile =
      (i + Math.floor(i / 3) + Math.floor(i / 7)) % profiles.length;
    const p = profiles[profile],
      desired = p.pace + p.spread * random();
    return {
      x: lane,
      goal: lane,
      z,
      speed: desired * (0.9 + 0.1 * random()),
      desired,
      passed: false,
      personality: p.kind,
      profile,
      rhythm: random() * 6.28,
      headway: p.headway * (0.94 + 0.12 * random()),
      wait: random() * 2.8,
      sense: random() * 0.12,
      accel: 0,
      vx: 0,
    };
  });
}
// Relative z is negative ahead; sample both the current and intended future
// section. A fifth lane isn't a passing opportunity if it ends during the move.
export function plan(cars: Driver[], x: number, speed: number, distance = 0) {
  const player = { x, z: 0, speed, passed: false };
  const all: Driver[] = [...cars, player];
  for (const car of cars) {
    if (!car.desired) continue;
    const p = profiles[car.profile ?? 1],
      d = distance - car.z;
    const current = laneCentersAt(d),
      future = laneCentersAt(d + Math.max(28, car.speed * 3.0));
    const usable = current.filter((l) => future.includes(l));
    if (!usable.length) continue;
    function scan(lane: number) {
      let front = 500,
        back = 500,
        leader = car.desired!,
        follower = 0;
      for (const other of all) {
        if (
          other === car ||
          Math.min(
            Math.abs(other.x - lane),
            Math.abs((other.goal ?? other.x) - lane),
          ) > 2.05
        )
          continue;
        const dz = car.z - other.z;
        if (dz >= 0 && dz < front) {
          front = dz;
          leader = other.speed;
        }
        if (dz < 0 && -dz < back) {
          back = -dz;
          follower = other.speed;
        }
      }
      return { front, back, leader, follower };
    }
    const lane = car.goal ?? car.x,
      ending = !usable.includes(lane);
    if (!ending && ((car.wait ?? 0) > 0 || Math.abs(lane - car.x) > 0.12))
      continue;
    const g = scan(lane),
      blocked = g.front < car.speed * p.passAhead && g.leader < car.desired - 1;
    const preferred = ending
      ? [closestLane(usable, lane)]
      : blocked
        ? [lane - 4, lane + 4]
        : [lane + 4];
    for (const to of preferred) {
      if (!usable.includes(to) || Math.abs(to - lane) > 4.01) continue;
      const q = scan(to);
      if (
        q.front <
          (11 + car.speed * 0.55 + Math.max(0, car.speed - q.leader) * 1.8) *
            p.courtesy ||
        q.back <
          (10 +
            q.follower * 0.54 +
            Math.max(0, q.follower - car.speed) * 2.45) *
            p.courtesy
      )
        continue;
      if (
        !ending &&
        (blocked
          ? q.front < g.front + 5
          : q.front < 80 || q.back < 45 || car.desired > 31)
      )
        continue;
      car.goal = to;
      car.indicator = Math.sign(to - car.x);
      car.signalLead = ending ? 0.18 : 0.55 * p.courtesy;
      car.wait = 4.9 * p.courtesy; // cooldown is separate from blinker lead time
      car.sense = 0;
      break;
    }
  }
}
export function moveTraffic(
  cars: Driver[],
  dt: number,
  x: number,
  speed: number,
  distance = 0,
) {
  for (const car of cars) {
    if (!car.desired) continue;
    const p = profiles[car.profile ?? 1],
      goal = car.goal ?? car.x,
      diff = goal - car.x;
    car.wait = Math.max(0, (car.wait ?? 0) - dt);
    car.signalLead = Math.max(0, (car.signalLead ?? 0) - dt);
    car.vx =
      car.signalLead > 0 ? 0 : clamp(diff * 2.9, -p.traverse, p.traverse);
    car.x += car.vx * dt;
    if (Math.abs(diff) < 0.1) car.indicator = 0;
    const d = distance - car.z;
    // Stagger perception; smoothly integrate commands each fixed physics step.
    // 28 traffic cars shouldn't perform a complete neighbour scan at 120 Hz.
    car.sense = (car.sense ?? 0) - dt;
    if (car.sense <= 0 || car.accel === undefined) {
      car.sense = 0.095 + 0.025 * (car.profile ?? 1);
      let gap = 500,
        lead = car.desired;
      for (const other of cars) {
        if (other === car || other.z >= car.z) continue;
        const lateralGap = Math.min(
          Math.abs(car.x - other.x),
          Math.abs(goal - other.x),
          Math.abs(goal - (other.goal ?? other.x)),
        );
        if (lateralGap < 1.99 && car.z - other.z < gap) {
          gap = car.z - other.z;
          lead = other.speed;
        }
      }
      if (
        car.z > 0 &&
        car.z < gap &&
        Math.min(Math.abs(x - car.x), Math.abs(x - goal)) < 2
      ) {
        gap = car.z;
        lead = speed;
      }
      const cruise =
        car.desired + Math.sin(d * 0.012 + (car.rhythm ?? 0)) * p.rhythm;
      const spacing =
        2.3 +
        Math.max(
          0,
          car.speed * (car.headway ?? p.headway) +
            (car.speed * (car.speed - lead)) / (2 * Math.sqrt(p.accel * 3.2)),
        );
      const ending = !laneCentersAt(d + Math.max(18, car.speed * 2)).includes(
        goal,
      );
      car.accel = clamp(
        p.accel *
          (1 -
            (car.speed / cruise) ** 4 -
            (spacing / Math.max(0.5, gap - 4.7)) ** 2),
        -9,
        p.accel,
      );
      if (ending && car.speed > 8) car.accel = Math.min(car.accel, -3.5);
      car.brake = car.accel < -0.8;
    }
    car.speed = Math.max(0, car.speed + car.accel * dt);
    // Stop before a lane disappears when no safe opening was found. Creep
    // only until its edge, never teleport laterally into occupied traffic.
    if (
      !laneCentersAt(d + 3.2 + car.speed * dt).includes(goal) &&
      Math.abs(diff) < 0.2
    ) {
      car.speed = 0;
      car.brake = true;
    }
  }
}
