import { Vehicle, clamp } from "./vehicle.ts";
import {
  population,
  plan,
  moveTraffic,
  closestLane,
  type Driver,
} from "./traffic.ts";
import { laneCentersAt, roadLimitsAt } from "./route.ts";
export type ImpactZone = "front" | "side" | "rear";
export type RaceEvent =
  | { type: "pass"; close: boolean; speed: number }
  | { type: "drift"; seconds: number; angle: number }
  | {
      type: "impact";
      severity: number;
      side: number;
      zone: ImpactZone;
      trafficIndex?: number;
      trafficZone?: ImpactZone;
      trafficSide?: number;
    };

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
  private driftSeconds = 0;
  private driftAngleSum = 0;
  private driftGap = 0;
  private driftStreak = 0;
  private outbox: RaceEvent[] = [];
  drainEvents(): RaceEvent[] {
    const result = this.outbox;
    if (result.length) this.outbox = [];
    return result;
  }
  private emit(e: RaceEvent) {
    if (this.outbox.length === 96) this.outbox.shift();
    this.outbox.push(e);
  }
  private clearDrift() {
    this.driftSeconds =
      this.driftAngleSum =
      this.driftStreak =
      this.driftGap =
        0;
  }
  event(message: string) {
    this.message = message;
    this.timer = 1.6;
  }
  // Convert road-space contact direction to the struck region of the
  // player's body. Road +X is right, +longitudinal is forward.
  private impactZone(
    nx: number,
    nz: number,
  ): { zone: ImpactZone; side: number } {
    const front = nx * Math.sin(this.yaw) + nz * Math.cos(this.yaw);
    const lateral = nx * Math.cos(this.yaw) - nz * Math.sin(this.yaw);
    return Math.abs(front) > Math.abs(lateral)
      ? { zone: front >= 0 ? "front" : "rear", side: 0 }
      : { zone: "side", side: Math.sign(lateral) || 1 };
  }
  hit(
    message: string,
    closing = 1.5,
    side = 0,
    zone: ImpactZone = side ? "side" : "front",
    trafficIndex?: number,
    trafficZone?: ImpactZone,
    trafficSide?: number,
  ) {
    if (this.impact > 0) return;
    this.clearDrift();
    this.emit({
      type: "impact",
      severity: clamp((Math.abs(closing) - 0.6) / 21, 0, 1),
      side,
      zone,
      trafficIndex,
      trafficZone,
      trafficSide,
    });
    this.combo = 1;
    this.remaining = 0;
    this.impact = 0.38;
    this.event(message);
  }
  reset(parking = this.parking) {
    const fresh = new Race();
    fresh.parking = parking;
    fresh.setTuning(this.tuning);
    Object.assign(this, fresh);
  }
  step(dt: number, keys: Set<string>) {
    this.timer -= dt;
    this.impact = Math.max(0, this.impact - dt);
    this.remaining -= dt;
    if (this.remaining <= 0) this.combo = 1;
    const old = this.distance;
    this.drive(dt, keys);
    if (
      !this.parking &&
      this.impact === 0 &&
      this.forward > 6 &&
      this.speed > 7 &&
      Math.abs(this.slip) > 0.19 &&
      Math.abs(this.slip) < 1.0
    ) {
      this.driftGap = 0;
      this.driftSeconds += dt;
      this.driftAngleSum += Math.abs(this.slip) * dt;
      if (this.driftSeconds >= 0.65) {
        this.emit({
          type: "drift",
          seconds: this.driftSeconds,
          angle:
            (Math.sign(this.slip) * this.driftAngleSum) / this.driftSeconds,
        });
        this.driftSeconds = this.driftAngleSum = 0;
        if (++this.driftStreak % 2 === 0) {
          this.combo = Math.min(15, this.combo + 1);
          this.remaining = 8;
        }
      }
      this.drift += Math.abs(this.slip) * this.magnitude * dt * 9 * this.combo;
      this.event(
        "Занос  " + Math.round((Math.abs(this.slip) * 180) / Math.PI) + "°",
      );
      if (this.drift > 1) {
        this.points += Math.floor(this.drift);
        this.drift %= 1;
      }
    } else if ((this.driftGap += dt) > 0.24) this.clearDrift();
    const width =
      0.94 * Math.abs(Math.cos(this.yaw)) + 2.32 * Math.abs(Math.sin(this.yaw));
    const length =
      0.94 * Math.abs(Math.sin(this.yaw)) + 2.32 * Math.abs(Math.cos(this.yaw));
    const limits = this.parking
      ? { left: -32, right: 32 }
      : roadLimitsAt(this.distance);
    const left = limits.left + width,
      right = limits.right - width;
    if (this.x < left || this.x > right) {
      const side = this.x < left ? -1 : 1;
      this.x = clamp(this.x, left, right);
      const closing = this.vx * side;
      if (closing > 1.3) {
        const contact = this.impactZone(side, 0);
        this.hit("Касание отбойника", closing, contact.side, contact.zone);
      }
      this.rebound(-side, 0);
    }
    if (this.parking) {
      if (
        this.distance > 43 &&
        Math.abs(this.x) < 7 &&
        Math.cos(this.yaw) > 0.86
      ) {
        this.parking = false;
        this.distance = 0;
        // Keep velocity, body attitude and spinning wheels continuous across
        // the connection. Only the scenery's longitudinal origin changes.
        this.event("МКАД · внешний круг");
      } else if (this.distance > 46 - length || this.distance < -24 + length) {
        this.distance = clamp(this.distance, -24 + length, 46 - length);
        this.rebound(0, this.distance > 0 ? -1 : 1);
      }
      return;
    }
    this.trafficStep(dt, old, width, length, left, right, false);
  }
  // Walking/coffee screens can continue the same living highway without
  // moving the parked car, generating a pass, or running its rigid body.
  stepParkedTraffic(dt: number) {
    if (this.parking || !(dt > 0)) return;
    const c = Math.abs(Math.cos(this.yaw)),
      s = Math.abs(Math.sin(this.yaw));
    const width = 0.94 * c + 2.32 * s,
      length = 0.94 * s + 2.32 * c;
    const limits = roadLimitsAt(this.distance);
    this.trafficStep(
      dt,
      this.distance,
      width,
      length,
      limits.left + width,
      limits.right - width,
      true,
    );
  }
  private trafficStep(
    dt: number,
    old: number,
    width: number,
    length: number,
    left: number,
    right: number,
    parked: boolean,
  ) {
    const playerSpeed = parked ? 0 : this.forward;
    this.planning -= dt;
    if (this.planning <= 0) {
      plan(this.traffic, this.x, playerSpeed, old);
      this.planning = 0.2;
    }
    moveTraffic(this.traffic, dt, this.x, playerSpeed, old);
    for (const [trafficIndex, v] of this.traffic.entries()) {
      const before = v.z;
      v.z += this.distance - old - v.speed * dt;
      const gap = Math.abs(v.x - this.x);
      const overlapX = width + 0.91 - gap,
        overlapZ = length + 2.18 - Math.abs(v.z);
      if (parked && overlapX > 0 && overlapZ > 0 && v.z >= 0) {
        v.z = length + 2.18;
        v.speed = 0;
        v.brake = true;
        v.passed = true;
      }
      if (!parked && overlapX > 0 && overlapZ > 0) {
        const lateralHit = overlapX < overlapZ;
        const closing = lateralHit
          ? Math.abs(this.vx - (v.vx ?? 0))
          : Math.abs(this.forward - v.speed);
        const nx = lateralHit ? Math.sign(v.x - this.x) || 1 : 0;
        const nz = lateralHit ? 0 : v.z <= 0 ? 1 : -1;
        const contact = this.impactZone(nx, nz);
        // NPCs' rear/front is opposite the road-space contact normal, not
        // opposite the player's body zone (the player can be in a slide).
        this.hit(
          "Столкновение · серия сброшена",
          closing,
          contact.side,
          contact.zone,
          trafficIndex,
          nx ? "side" : nz > 0 ? "rear" : "front",
          -nx,
        );

        if (overlapX < overlapZ) {
          const side = Math.sign(this.x - v.x) || 1;
          this.x = clamp(this.x + side * overlapX, left, right);
          this.rebound(side, 0);
          v.goal = closestLane(laneCentersAt(this.distance - v.z), v.x);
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
      if (!parked && before <= 0 && v.z > 0 && !v.passed && this.impact === 0) {
        v.passed = true;
        if (this.forward > v.speed + 2) {
          const close = gap < 3.6;
          this.emit({ type: "pass", close, speed: this.forward });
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
      v.recycleWait = Math.max(0, (v.recycleWait ?? 0) - dt);
      if ((v.z > 110 || v.z < -540) && v.recycleWait === 0) {
        const behind = v.z < 0;
        const z = behind ? 84 : -470;
        v.recycleWait = 0.4;
        const lane = [...laneCentersAt(this.distance - z)]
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
          v.wait = 1;
          v.signalLead = v.vx = v.sense = 0;
        }
      }
    }
  }
}
