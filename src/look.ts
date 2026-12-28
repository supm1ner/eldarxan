import { clamp } from "./vehicle.ts";

// A single pointer owns the camera. Touch controls can still be held with
// another finger, and releasing outside the canvas does not stick the view.
export class Look {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  invertX = false;
  invertY = false;
  private pointer = -1;
  private x = 0;
  private y = 0;
  private hold = 0;
  constructor(canvas: HTMLElement, dirty: () => void) {
    try {
      const axes = JSON.parse(localStorage.getItem("eldarhanka-look-v1") || "{}");
      this.invertX = axes?.x === true;
      this.invertY = axes?.y === true;
    } catch { /* file:// can run with storage blocked */ }
    canvas.onpointerdown = (e) => {
      if (this.pointer !== -1) return;
      this.pointer = e.pointerId;
      canvas.setPointerCapture(this.pointer);
      this.x = e.clientX;
      this.y = e.clientY;
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.pointer) return;
      // Positive yaw turns the gaze right in cockpit/foot; a leftward drag looks left.
      this.yaw += (e.clientX - this.x) * (this.invertX ? -0.005 : 0.005);
      this.pitch = clamp(
        this.pitch + (e.clientY - this.y) * (this.invertY ? -0.003 : 0.003),
        -0.12,
        0.67,
      );
      this.x = e.clientX;
      this.y = e.clientY;
      dirty();
    };
    canvas.onlostpointercapture = () => {
      this.pointer = -1;
      this.hold = 1.1;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0009), 0.67, 1.58);
      dirty();
    };
    canvas.ondblclick = () => {
      this.reset();
      dirty();
    };
    canvas.oncontextmenu = (e) => e.preventDefault();
  }
  setInverted(axis: "x" | "y", enabled: boolean) {
    if (axis === "x") this.invertX = enabled;
    else this.invertY = enabled;
    try {
      localStorage.setItem("eldarhanka-look-v1", JSON.stringify({ x: this.invertX, y: this.invertY }));
    } catch { /* still applied for this session */ }
  }
  reset() {
    this.yaw = this.pitch = this.hold = 0;
    this.zoom = 1;
  }
  update(dt: number, keys: Set<string>, moving: boolean) {
    const axis = Number(keys.has("KeyL")) - Number(keys.has("KeyJ"));
    if (axis) {
      this.yaw += axis * dt * 2;
      this.hold = 1.1;
    }
    if (this.pointer !== -1) return;
    this.hold -= dt;
    if (moving && this.hold <= 0) {
      this.yaw =
        Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * Math.exp(-dt * 5);
      this.pitch *= Math.exp(-dt * 5);
    }
  }
}
