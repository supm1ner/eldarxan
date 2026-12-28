import { clamp } from "./vehicle.ts";

// A single pointer owns the camera. Touch controls can still be held with
// another finger, and releasing outside the canvas does not stick the view.
export class Look {
  yaw = 0;
  pitch = 0;
  zoom = 1;
  invertX = false;
  invertY = false;
  autoCenter = true;
  freeLook = false;
  private pointer = -1;
  private x = 0;
  private y = 0;
  private hold = 0;
  constructor(canvas: HTMLElement, dirty: () => void, mode: () => string = () => "menu") {
    try {
      const axes = JSON.parse(localStorage.getItem("eldarhanka-look-v1") || "{}");
      this.invertX = axes?.x === true;
      this.invertY = axes?.y === true;
      this.autoCenter = axes?.center !== false;
      this.freeLook = axes?.free === true;
    } catch { /* file:// can run with storage blocked */ }
    canvas.onpointerdown = (e) => {
      if (this.pointer !== -1 || e.button===1) return;
      this.pointer = e.pointerId;
      canvas.setPointerCapture(this.pointer);
      this.x = e.clientX;
      this.y = e.clientY;
    };
    canvas.onpointermove = (e) => {
      if (e.pointerId !== this.pointer) {
        if (this.pointer !== -1 || !this.freeLook || mode() !== "drive" || e.pointerType !== "mouse") return;
        this.move(e.movementX, e.movementY);
        dirty();
        return;
      }
      this.move(e.clientX - this.x, e.clientY - this.y);
      this.x = e.clientX;
      this.y = e.clientY;
      dirty();
    };
    canvas.onlostpointercapture = () => {
      this.pointer = -1;
      this.hold = 2.0;
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0009), 0.73, 1.5);
      dirty();
    };
    canvas.ondblclick = () => {
      this.reset();
      dirty();
    };
    canvas.oncontextmenu = (e) => e.preventDefault();
  }
  private move(dx: number, dy: number) {
    if(!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.yaw += clamp(dx,-120,120) * (this.invertX ? -.0042 : .0042);
    this.yaw = Math.atan2(Math.sin(this.yaw),Math.cos(this.yaw));
    this.pitch = clamp(this.pitch + clamp(dy,-120,120) * (this.invertY ? -.0034 : .0034),-.44,.70);
    this.hold=2.0;
  }
  private saveSettings() {
    try {
      localStorage.setItem("eldarhanka-look-v1", JSON.stringify({ x:this.invertX,y:this.invertY,center:this.autoCenter,free:this.freeLook }));
    } catch { /* still applied for this session */ }
  }
  setInverted(axis: "x" | "y", enabled: boolean) {
    if (axis === "x") this.invertX = enabled;
    else this.invertY = enabled;
    this.saveSettings();
  }
  setOption(option: "center" | "free", enabled: boolean) {
    if(option==="center") this.autoCenter=enabled;
    else this.freeLook=enabled;
    this.saveSettings();
  }
  reset() {
    this.yaw = this.pitch = this.hold = 0;
    this.zoom = 1;
  }
  update(dt: number, keys: Set<string>, moving: boolean) {
    const axis = Number(keys.has("KeyL")) - Number(keys.has("KeyJ"));
    if (axis) {
      this.yaw += axis * dt * 2;
      this.hold = 2.0;
    }
    if (this.pointer !== -1) return;
    this.hold -= dt;
    if (moving && this.autoCenter && !keys.has("KeyQ") && this.hold <= 0) {
      this.yaw =
        Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * Math.exp(-dt * 2.4);
      this.pitch *= Math.exp(-dt * 2.4);
    }
  }
}
