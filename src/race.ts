export type Vehicle = { x: number; z: number; speed: number; passed: boolean };
const lanes = [-6, -2, 2, 6];
export class Race {
  speed = 0;
  steering = 0;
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
    this.speed = Math.max(
      0,
      this.speed +
        dt * ((brake ? -15 : gas ? 8.7 : -1.6) - 0.00165 * this.speed ** 2),
    );
    this.steering += (steer - this.steering) * (1 - Math.exp(-dt * 7));
    this.x += this.steering * Math.min(9, this.speed * 0.48) * dt;
    if (Math.abs(this.x) > 7) {
      this.x = Math.sign(this.x) * 6.92;
      if (!this.impact && this.speed > 4) this.hit();
    }
    this.distance += this.speed * dt;
    for (const v of this.traffic) {
      v.z += (this.speed - v.speed) * dt;
      const gap = Math.abs(v.x - this.x);
      if (Math.abs(v.z) < 4.5 && gap < 1.86 && v.z <= 0) {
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
