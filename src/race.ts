export type Vehicle = { x: number; z: number; speed: number; passed: boolean };
const lanes = [-6, -2, 2, 6];
export class Race {
  speed = 0;
  steering = 0;
  lateral = 0;
  roll = 0;
  braking = false;
  private rubbing = false;
  private held = 0;
  private previous = 0;
  private throttle = 0;
  x = 2;
  distance = 0;
  points = 0;
  combo = 1;
  remaining = 0;
  message = "";
  timer = 0;
  impact = 0;
  traffic: Vehicle[] = [];
  constructor() {
    for (let i = 0; i < 16; i++) {
      const lane = i % 4;
      this.traffic.push({
        x: lanes[lane],
        z: -24 - i * 17,
        speed: [23, 19, 17, 14][lane],
        passed: false,
      });
    }
  }
  event(message: string) {
    this.message = message;
    this.timer = 1.6;
  }
  hit() {
    this.speed *= 0.44;
    this.combo = 1;
    this.remaining = 0;
    this.impact = 0.5;
    this.event("Столкновение · серия сброшена");
  }
  step(dt: number, keys: Set<string>) {
    const gas = keys.has("KeyW") || keys.has("ArrowUp");
    const brake =
      keys.has("KeyS") || keys.has("ArrowDown") || keys.has("Space");
    const steer =
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft"));
    this.remaining -= dt;
    this.timer -= dt;
    this.impact = Math.max(0, this.impact - dt);
    if (this.remaining <= 0) this.combo = 1;
    this.braking = brake;
    this.throttle +=
      (Number(gas && !brake) - this.throttle) * (1 - Math.exp(-dt * 14));
    const drag = 0.48 + 0.0011 * this.speed ** 2;
    const power = this.throttle * (7.4 - 0.023 * this.speed);
    this.speed = Math.max(0, this.speed + dt * ((brake ? -12 : power) - drag));

    // A short tap is a correction. A held key progressively opens up the turn.
    this.held = steer && steer === this.previous ? this.held + dt : 0;
    this.previous = steer;
    const demand = steer * (0.48 + 0.52 * Math.min(1, this.held / 0.32));
    const response = steer === 0 ? 21 : this.lateral * steer < 0 ? 19 : 12;
    this.steering += (demand - this.steering) * (1 - Math.exp(-dt * response));
    const limit = Math.min(this.speed * 0.34, 6.6 - 0.024 * this.speed);
    const before = this.lateral;
    this.lateral = this.steering * limit;
    this.x += (before + this.lateral) * dt * 0.5;
    const tilt = Math.max(
      -0.043,
      Math.min(0.043, ((this.lateral - before) / dt) * 0.002),
    );
    this.roll += (tilt - this.roll) * (1 - Math.exp(-dt * 9));
    if (Math.abs(this.x) >= 7) {
      this.x = Math.sign(this.x) * 7;
      if (!this.rubbing && Math.abs(this.lateral) > 1.3) {
        this.speed *= 0.85;
        this.combo = 1;
        this.remaining = 0;
        this.impact = 0.22;
        this.event("Касание отбойника");
      }
      this.rubbing = true;
      this.lateral = 0;
      this.steering = 0;
    } else this.rubbing = false;
    this.distance += this.speed * dt;
    for (const v of this.traffic) {
      v.z += (this.speed - v.speed) * dt;
      const gap = Math.abs(v.x - this.x);
      if (
        Math.abs(v.z) < 4.5 &&
        gap < 1.86 &&
        (v.z > 0 || Math.abs(v.z) < 4.2)
      ) {
        // Resolve a side scrape without teleporting the other car ahead.
        const side = Math.sign(this.x - v.x) || 1;
        this.x = Math.max(-7, Math.min(7, v.x + side * 1.87));
        this.lateral = 0;
        this.steering = 0;
        if (!this.impact) {
          this.speed *= 0.87;
          this.impact = 0.32;
          this.combo = 1;
          this.remaining = 0;
          this.event("Боковой контакт");
        }
        v.passed = true;
      } else if (Math.abs(v.z) < 4.5 && gap < 1.86 && v.z <= 0) {
        this.hit();
        v.passed = false;
        this.speed = Math.min(this.speed, v.speed * 0.8);
        v.z = -4.55;
      }
      if (v.z > 0 && !v.passed) {
        v.passed = true;
        if (this.speed > v.speed + 2) {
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
      if (v.passed && v.z < -15) v.passed = false;
      // Four cars per lane, spaced 68 m apart on a repeating track.
      if (v.z > 24) {
        v.z -= 272;
        v.passed = false;
      }
      if (v.z < -292) {
        v.z += 272;
        v.passed = false;
      }
    }
  }
}
