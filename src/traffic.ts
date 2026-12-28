import { clamp } from "./vehicle.ts";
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
};
const lanes = [-6, -2, 2, 6];
export function population() {
  return Array.from({ length: 28 }, (_, i) => {
    const lane = i % 4,
      x = lanes[lane];
    const desired =
      (i % 7 === 0 ? 17 : 21) + (3 - lane) * 3 + Math.random() * 9;
    return {
      x,
      z: -32 - i * 12 - Math.random() * 8,
      speed: desired * 0.78,
      passed: false,
      goal: x,
      desired,
      headway: 0.83 + Math.random() * 0.69,
      wait: Math.random() * 4,
    };
  });
}
// Relative z is negative ahead. Reserve the destination lane throughout a lane change.
export function plan(cars: Driver[], x: number, speed: number) {
  const player = { x, z: 0, speed, passed: false };
  const all: Driver[] = [...cars, player];
  for (const car of cars) {
    if (!car.desired) continue;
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
    const lane = car.goal ?? car.x;
    const cur = scan(lane);
    if ((car.wait ?? 0) > 0 || Math.abs(lane - car.x) > 0.1) continue;
    const blocked =
      cur.front < car.speed * 2.15 && cur.leader < car.desired - 1;
    for (const to of blocked ? [lane - 4, lane + 4] : [lane + 4]) {
      if (!lanes.includes(to)) continue;
      const g = scan(to);
      if (
        g.front <
          12 + car.speed * 0.63 + Math.max(0, car.speed - g.leader) * 2 ||
        g.back <
          11 + g.follower * 0.58 + Math.max(0, g.follower - car.speed) * 2.5
      )
        continue;
      if (
        blocked
          ? g.front < cur.front + 6
          : g.front < 80 || g.back < 45 || car.desired > 31
      )
        continue;
      car.goal = to;
      car.indicator = Math.sign(to - lane);
      car.wait = 5.6;
      break;
    }
  }
}
export function moveTraffic(
  cars: Driver[],
  dt: number,
  x: number,
  speed: number,
) {
  for (const car of cars) {
    if (!car.desired) continue;
    car.wait = (car.wait ?? 0) - dt;
    const diff = car.goal! - car.x;
    car.vx = car.wait > 5 ? 0 : clamp(diff * 2.6, -2.35, 2.35);
    car.x += car.vx * dt;
    if (Math.abs(diff) < 0.12) car.indicator = 0;
    let gap = 500,
      lead = car.desired;
    for (const other of cars) {
      if (
        other === car ||
        other.z >= car.z ||
        Math.min(Math.abs(car.x - other.x), Math.abs(car.goal! - other.x)) >
          1.99
      )
        continue;
      if (car.z - other.z < gap) {
        gap = car.z - other.z;
        lead = other.speed;
      }
    }
    if (
      car.z > 0 &&
      car.z < gap &&
      Math.min(Math.abs(x - car.x), Math.abs(x - car.goal!)) < 2
    ) {
      gap = car.z;
      lead = speed;
    }
    const desiredGap =
      2 +
      Math.max(
        0,
        car.speed * car.headway! + (car.speed * (car.speed - lead)) / 6.7,
      );
    const accel = clamp(
      2.25 *
        (1 -
          (car.speed / car.desired) ** 4 -
          (desiredGap / Math.max(0.5, gap - 4.7)) ** 2),
      -10,
      2.25,
    );
    car.brake = accel < -0.8;
    car.speed = Math.max(
      0,
      Math.min(car.speed + accel * dt, lead + Math.max(0, gap - 5) * 2),
    );
  }
}
