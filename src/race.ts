import { Vehicle, clamp } from "./vehicle.ts";
import { population, plan, moveTraffic, type Driver } from "./traffic.ts";
export class Race extends Vehicle {
  points = 0;
  combo = 1;
  remaining = 0;
  message = "";
  timer = 0;
  impact = 0;
  traffic: Driver[] = population();
  planning = 0;
  parking = false;
  drift = 0;
  event(message: string) {
    this.message = message;
    this.timer = 1.6;
  }
  hit(message: string) {
    if (this.impact > 0) return;
    this.combo = 1;
    this.remaining = 0;
    this.impact = 0.38;
    this.event(message);
  }
  reset(parking = this.parking) {
    const fresh = new Race();
    fresh.parking = parking;
    Object.assign(this, fresh);
  }
  step(dt: number, keys: Set<string>) {
    this.timer -= dt;
    this.impact = Math.max(0, this.impact - dt);
    this.remaining -= dt;
    if (this.remaining <= 0) this.combo = 1;
    const old = this.distance;
    this.drive(dt, keys);
    if (this.magnitude > 7 && Math.abs(this.slip) > 0.21) {
      this.drift += Math.abs(this.slip) * this.magnitude * dt * 9;
      this.event(
        "Занос  " + Math.round((Math.abs(this.slip) * 180) / Math.PI) + "°",
      );
      if (this.drift > 1) {
        this.points += Math.floor(this.drift);
        this.drift %= 1;
      }
    }
    const width =
      0.94 * Math.abs(Math.cos(this.yaw)) + 2.32 * Math.abs(Math.sin(this.yaw));
    const length =
      0.94 * Math.abs(Math.sin(this.yaw)) + 2.32 * Math.abs(Math.cos(this.yaw));
    const wall = (this.parking ? 32 : 8) - width;
    if (Math.abs(this.x) > wall) {
      this.x = Math.sign(this.x) * wall;
      if (Math.abs(this.vx) > 1.3) this.hit("Касание отбойника");
      this.rebound(-Math.sign(this.x), 0);
    }
    if (this.parking) {
      if (
        this.distance > 43 &&
        Math.abs(this.x) < 7 &&
        Math.cos(this.yaw) > 0.86
      ) {
        this.parking = false;
        this.distance = 0;
        this.yaw = this.rate = this.lateral = 0;
        this.event("МКАД · внешний круг");
      } else if (this.distance > 46 - length || this.distance < -24 + length) {
        this.distance = clamp(this.distance, -24 + length, 46 - length);
        this.rebound(0, this.distance > 0 ? -1 : 1);
      }
      return;
    }
    this.planning -= dt;
    if (this.planning <= 0) {
      plan(this.traffic, this.x, this.forward);
      this.planning = 0.2;
    }
    moveTraffic(this.traffic, dt, this.x, this.forward);
    for (const v of this.traffic) {
      v.z += this.distance - old - v.speed * dt;
      const gap = Math.abs(v.x - this.x);
      const overlapX = width + 0.91 - gap,
        overlapZ = length + 2.18 - Math.abs(v.z);
      if (overlapX > 0 && overlapZ > 0) {
        this.hit("Столкновение · серия сброшена");
        if (overlapX < overlapZ) {
          const side = Math.sign(this.x - v.x) || 1;
          this.x = clamp(this.x + side * overlapX, -wall, wall);
          this.rebound(side, 0);
          v.goal = clamp(Math.round((v.x + 6) / 4) * 4 - 6, -6, 6);
        } else {
          const dir = v.z <= 0 ? -1 : 1;
          v.z += dir * overlapZ;
          const delta = (v.speed - this.forward) * 1.12;
          if (delta * dir > 0) {
            this.speed += delta * Math.cos(this.yaw);
            this.lateral -= delta * Math.sin(this.yaw);
          }
        }
        v.passed = true;
      }
      if (v.z > 0 && !v.passed) {
        v.passed = true;
        if (this.forward > v.speed + 2) {
          const close = gap < 3.6;
          const gain = (close ? 250 : 50) * this.combo;
          this.points += gain;
          if (close) {
            this.combo = Math.min(15, this.combo + 1);
            this.remaining = 8;
          }
          this.event((close ? "Впритирку" : "Обгон") + "  +" + gain);
        }
      }
      if (v.z < -15) v.passed = false;
      if (v.z > 55 || v.z < -390) {
        const behind = v.z < 0;
        const z = behind ? 46 : -315;
        const lane = [-6, -2, 2, 6]
          .sort((a, b) => Math.abs(a - v.x) - Math.abs(b - v.x))
          .find((l) =>
            this.traffic.every(
              (o) =>
                o === v ||
                Math.abs(o.z - z) > 26 ||
                Math.min(Math.abs(o.x - l), Math.abs((o.goal ?? o.x) - l)) > 2,
            ),
          );
        if (lane !== undefined) {
          v.x = v.goal = lane;
          v.z = z;
          v.passed = behind;
          v.indicator = 0;
          v.speed = v.desired ?? 22;
          v.wait = 2;
        }
      }
    }
  }
}
