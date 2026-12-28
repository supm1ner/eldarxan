import { World, Vec2 } from "planck";
// Planar rigid body. Body axes are forward and right. SI units, positive yaw right.
const mass = 1660,
  inertia = 2720,
  wheelbase = 2.85,
  track = 1.58,
  cg = 0.52,
  gravity = 9.81;
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
// Dimensionless ratios; each selected model and its installed parts are applied
// once against the base car, not multiplied into the previous selection.
export type VehicleTuning = {
  power?: number;
  grip?: number;
  brakes?: number;
  steer?: number;
};
const ratio = (value: number | undefined, lo: number, hi: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? clamp(value, lo, hi)
    : 1;

export class Vehicle {
  private world = new World(Vec2(0, 0));
  private chassis = this.world.createDynamicBody({ allowSleep: false });
  constructor() {
    this.chassis.setMassData({ mass, center: Vec2(0, 0), I: inertia });
  }
  x = 2;
  distance = 0;
  speed = 0;
  lateral = 0;
  yaw = 0;
  rate = 0;
  steering = 0;
  roll = 0;
  pitch = 0;
  braking = false;
  handbrake = false;
  slip = 0;
  wheels = [0, 0, 0, 0];
  tuning = { power: 1, grip: 1, brakes: 1, steer: 1 };
  setTuning(t: VehicleTuning = {}) {
    this.tuning = {
      power: ratio(t.power, 0.65, 1.75),
      grip: ratio(t.grip, 0.78, 1.35),
      brakes: ratio(t.brakes, 0.7, 1.55),
      steer: ratio(t.steer, 0.78, 1.3),
    };
  }
  // Grip is restored progressively instead of switching the instant Space lifts.
  private slide = 0;
  private slideSide = 0;
  private ax = 0;
  private ay = 0;
  private reverseDelay = 0;
  get forward() {
    return this.speed * Math.cos(this.yaw) - this.lateral * Math.sin(this.yaw);
  }
  get vx() {
    return this.speed * Math.sin(this.yaw) + this.lateral * Math.cos(this.yaw);
  }
  get magnitude() {
    return Math.hypot(this.speed, this.lateral);
  }
  drive(dt: number, keys: Set<string>) {
    const gas = keys.has("KeyW") || keys.has("ArrowUp");
    const stop = keys.has("KeyS") || keys.has("ArrowDown");
    this.handbrake = keys.has("Space");
    const turn =
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft"));
    const u = this.speed,
      v = this.lateral,
      r = this.rate;
    const abs = Math.abs(u);
    this.reverseDelay = stop && !gas && u < 0.12 ? this.reverseDelay + dt : 0;
    const reverse = this.reverseDelay > 0.38;
    this.braking = (stop && !reverse) || (gas && u < -0.25);
    const power = this.braking
      ? 0
      : reverse
        ? -Math.max(0, 4800 - abs * 490)
        : gas
          ? Math.min(9900, 183000 / Math.max(1, abs))
          : 0;
    const speedGate = clamp((u - 5.5) / 4, 0, 1);
    const initiating = this.handbrake && !!turn && speedGate > 0;
    if (initiating) this.slideSide = turn;
    const maintaining =
      !this.braking &&
      gas &&
      !!turn &&
      turn === this.slideSide &&
      this.slide > 0.16 &&
      Math.abs(this.slip) > 0.072;
    const desiredSlide = (initiating ? 1 : maintaining ? 0.85 : 0) * speedGate;
    this.slide +=
      (desiredSlide - this.slide) *
      (1 - Math.exp(-dt * (initiating ? 9 : maintaining ? 4 : 5.7)));
    const maxAngle =
      (0.565 / (1 + 0.0078 * u * u) + 0.009 + this.slide * 0.095) *
      this.tuning.steer;
    const sideslip = Math.atan2(v, Math.max(3, abs));
    const assist =
      !this.handbrake && u > 2
        ? clamp(sideslip * (0.66 - 0.28 * this.slide) - r * 0.045, -0.36, 0.36)
        : 0;
    const target = clamp(turn * maxAngle + assist, -0.58, 0.58);
    this.steering +=
      (target - this.steering) * (1 - Math.exp(-dt * (turn ? 10 : 17)));
    // Friction circles at four contact patches. Load shifts with measured acceleration.
    let fx = -0.43 * u * abs - 195 * Math.tanh(u * 2),
      fy = 0,
      resistance = fx;
    // Planck integrates one step in the current body frame. Resetting the origin
    // keeps precision on long runs. The track resolves contacts between steps.
    const body = this.chassis;
    body.setTransform(Vec2(0, 0), 0);
    body.setLinearVelocity(Vec2(u, v));
    body.setAngularVelocity(r);
    body.applyForceToCenter(Vec2(resistance, 0));
    const frontLoad = (mass * (gravity * 1.48 - this.ax * cg)) / wheelbase;
    for (let i = 0; i < 4; i++) {
      const front = i < 2,
        side = i % 2 ? 1 : -1;
      const a = front ? 1.37 : -1.48,
        b = side * track * 0.5;
      const normal = Math.max(
        300,
        (front ? frontLoad : mass * gravity - frontLoad) * 0.5 -
          (side * mass * this.ay * cg) / (2 * track),
      );
      const angle = front
        ? Math.atan2(
            wheelbase * Math.sin(this.steering),
            wheelbase * Math.cos(this.steering) - b * Math.sin(this.steering),
          )
        : 0;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const longitudinal = (u - r * b) * c + (v + r * a) * s;
      const transverse = (v + r * a) * c - (u - r * b) * s;
      const slip = Math.atan2(
        transverse,
        Math.max(2.4, Math.abs(longitudinal)),
      );
      const locked = this.handbrake && !front;
      const grip =
        normal *
        this.tuning.grip *
        (locked ? 0.61 : front ? 0.96 : 0.96 - this.slide * 0.34);
      let drive =
        power *
          this.tuning.power *
          (front ? 0.19 - this.slide * 0.08 : 0.31 + this.slide * 0.08) -
        (this.braking
          ? (front ? 5600 : 3350) *
            this.tuning.brakes *
            Math.tanh(longitudinal * 3)
          : 0);
      let corner = -grip * Math.tanh((front ? 10 : 12) * slip);
      if (locked) {
        const scale = grip / Math.max(1, Math.hypot(longitudinal, transverse));
        drive = -longitudinal * scale;
        corner = -transverse * scale;
      } else this.wheels[i] += (longitudinal * dt) / 0.338;
      const saturation = Math.max(1, Math.hypot(drive, corner) / grip);
      const f = (drive * c - corner * s) / saturation,
        t = (drive * s + corner * c) / saturation;
      fx += f;
      fy += t;
      body.applyForce(Vec2(f, t), Vec2(a, b));
    }
    this.ax += (fx / mass - this.ax) * dt * 10;
    this.ay += (fy / mass - this.ay) * dt * 10;
    this.roll = -this.ay * 0.006;
    this.pitch = this.ax * 0.004;
    // ESC damps excess yaw relative to the curvature requested by the driver.
    const wanted =
      turn *
      clamp(
        (u * maxAngle) / wheelbase,
        -8 / Math.max(5, abs),
        8 / Math.max(5, abs),
      );
    const catchAngle = clamp(sideslip * 2.6, -1.45, 1.45) * clamp(u / 8, 0, 1);
    // A bounded yaw target follows the requested slip angle. As slip approaches
    // the target this assist backs off; releasing steer restores neutral grip.
    const driftYaw =
      this.slideSide *
      this.slide *
      clamp((0.37 - Math.abs(sideslip)) * 2.85, -0.7, 0.85);
    const excess =
      r -
      wanted -
      driftYaw -
      (this.handbrake ? 0 : catchAngle * (1 - this.slide * 0.72));
    const damping = this.handbrake
      ? 1.5 + clamp((Math.abs(sideslip) - 0.34) * 16, 0, 7)
      : turn === 0
        ? 6.8
        : 3.1;
    body.applyTorque(-inertia * clamp(excess * damping, -8, 8));
    if (!this.handbrake && u > 0) {
      const lost = clamp((Math.abs(sideslip) - 0.04) * 4, 0, 1);
      body.applyForceToCenter(
        Vec2(
          0,
          -mass * clamp(v * (1.9 + lost * 2) * (1 - 0.8 * this.slide), -7, 7),
        ),
      );
    }
    this.world.step(dt);
    const delta = body.getAngle(),
      c = Math.cos(delta),
      s = Math.sin(delta);
    const velocity = body.getLinearVelocity();
    this.speed = velocity.x * c + velocity.y * s;
    this.lateral = velocity.y * c - velocity.x * s;
    this.rate = body.getAngularVelocity();
    if (!power && this.magnitude < 0.075)
      this.speed = this.lateral = this.rate = 0;
    const displacement = body.getPosition();
    this.x +=
      displacement.x * Math.sin(this.yaw) + displacement.y * Math.cos(this.yaw);
    this.distance +=
      displacement.x * Math.cos(this.yaw) - displacement.y * Math.sin(this.yaw);
    this.yaw += delta;
    this.slip = Math.atan2(
      this.lateral - 1.48 * this.rate,
      Math.max(1, Math.abs(this.speed)),
    );
  }
  // Resolve a wall impulse in world coordinates before returning to body axes.
  rebound(nx: number, nz: number) {
    const closing = this.vx * nx + this.forward * nz;
    if (closing >= 0) return;
    this.speed -=
      1.12 * closing * (nx * Math.sin(this.yaw) + nz * Math.cos(this.yaw));
    this.lateral -=
      1.12 * closing * (nx * Math.cos(this.yaw) - nz * Math.sin(this.yaw));
    this.rate *= 0.35;
  }
}
