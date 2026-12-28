import { clamp } from "./vehicle.ts";

// A single pointer owns the camera. Touch controls can still be held with
// another finger, and releasing outside the canvas does not stick the view.
export class Look {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  private pointer = -1;
  private x = 0;
  private y = 0;
  private hold = 0;
  constructor(canvas: HTMLElement, dirty: () => void) {
    canvas.onpointerdown = (e) => {
      if (this.pointer !== -1) return;
      this.pointer = e.pointerId;
      canvas.setPointerCapture(this.pointer);
      this.x = e.clientX;
      this.y = e.clientY;
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.pointer) return;
      this.yaw -= (e.clientX - this.x) * 0.005;
      this.pitch = clamp(
        this.pitch + (e.clientY - this.y) * 0.003,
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
