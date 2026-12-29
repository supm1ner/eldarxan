import * as T from "three";
import { clamp } from "./vehicle.ts";

// All angles use the same convention as the simulation: yaw=0 means -Z,
// positive yaw looks toward world-right; positive pitch looks downward.
export function wrapAngle(x: number) { return Math.atan2(Math.sin(x), Math.cos(x)); }
export function dampAngle(a: number, b: number, dt: number, rate: number) {
  return a + wrapAngle(b-a) * (1-Math.exp(-dt*rate));
}
function damp(a: number, b: number, dt: number, rate: number) {
  return b + (a-b)*Math.exp(-dt*rate);
}
export function gameplayFov(view: number, aspect: number, speed: number) {
  const base = [47, 48, 60][view] ?? 48;
  const horizontal = [56, 57, 75][view] ?? 60;
  const byAspect = T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(horizontal*.5))/Math.max(.1,aspect)));
  // Gentle and bounded: a speed change cannot produce a fisheye effect.
  return clamp(Math.max(base,byAspect)+clamp(Math.abs(speed)*.075,0,5),base,88);
}
type DriveCameraFrame = {
  x: number; z: number; yaw: number; speed: number; lateral: number;
  parking: boolean; view: number; rear: boolean;
  height: number; compactHud?: boolean;
  lookYaw: number; lookPitch: number; zoom: number;
};
export class DriverView {
  private initialized = false;
  private mode = -1;
  private parking = true;
  private anchorX = 0;
  private anchorZ = 0;
  private heading = 0;
  private orbitYaw = 0;
  private elevation = 0;
  private radius = 0;
  private fov = 0;
  private eyeYaw = 0;
  private eyePitch = 0;
  private aim = new T.Vector3();
  reset() { this.initialized = false; }
  step(camera:T.PerspectiveCamera, dt:number, f:DriveCameraFrame) {
    dt=clamp(dt,0,.1);
    const mode = f.view === 2 && !f.rear ? 2 : f.view === 1 ? 1 : 0;
    const snap = !this.initialized || this.mode!==mode || this.parking!==f.parking
      || Math.abs(f.x-this.anchorX)>8 || Math.abs(f.z-this.anchorZ)>12;
    this.initialized=true; this.mode=mode; this.parking=f.parking;
    // Chase the actual direction of travel during a controlled slide,
    // rather than swinging the entire horizon with the spinning body.
    // The cockpit is still physically attached to the driver's seat.
    const slip=Math.atan2(f.lateral,Math.max(5,Math.abs(f.speed)));
    const slide=clamp((Math.abs(slip)-.12)/.33,0,1)*clamp((f.speed-7)/8,0,1);
    const heading=f.yaw+clamp(slip*(.25+.49*slide),-.43,.43);
    this.anchorX=snap?f.x:damp(this.anchorX,f.x,dt,22);
    this.anchorZ=snap?f.z:damp(this.anchorZ,f.z,dt,22);
    this.heading=snap?heading:dampAngle(this.heading,heading,dt,9);
    this.eyeYaw=snap?wrapAngle(f.lookYaw):dampAngle(this.eyeYaw,wrapAngle(f.lookYaw),dt,24);
    this.eyePitch=snap?f.lookPitch:damp(this.eyePitch,f.lookPitch,dt,24);
    const vfov=gameplayFov(mode,camera.aspect,f.speed) - (mode===2 ? clamp((1-f.zoom)*18,-5,6):0);
    this.fov=snap?vfov:damp(this.fov,vfov,dt,8);
    camera.fov=this.fov;
    if(mode===2) {
      // The real interior rig places the camera, preserving the steering wheel
      // and vehicle-dependent seat height. Do not orbit the camera through bodywork.
      return {cockpit:true, yaw:clamp(wrapAngle(this.eyeYaw),-1.1,1.1),pitch:clamp(this.eyePitch,-.28,.38)};
    }
    const high=mode===1, tall=f.height>1.8?0.5:0;
    const yaw=this.heading+(f.rear?Math.PI:f.lookYaw);
    this.orbitYaw=snap?yaw:dampAngle(this.orbitYaw,yaw,dt,f.rear?17:15);
    const rest=high?.44:.27;
    const angle=clamp(rest+(f.rear?0:f.lookPitch),high?.26:.10,1.02);
    const dist=(high?9.4:6.9)+tall + Math.min(1.1,Math.abs(f.speed)*.018)+(f.compactHud?.55:0);
    const radius=Math.max(high?7.4:5.1,dist*f.zoom);
    this.elevation=snap?angle:damp(this.elevation,angle,dt,14);
    this.radius=snap?radius:damp(this.radius,radius,dt,12);
    const fx=Math.sin(this.orbitYaw),fz=Math.cos(this.orbitYaw);
    const groundRadius=this.radius*Math.cos(this.elevation);
    // The center remains visible at every orbit angle, unlike a forward-only
    // look target. The small bias gives ample road ahead without losing the car.
    const focusY=1.03+tall*.30;
    const ahead=(high?3.1:3.75)*(f.compactHud?.40:1)*clamp(Math.cos(this.elevation)*1.2,.25,1)*clamp((this.radius-4)/2.6,.38,1);
    this.aim.set(this.anchorX+fx*ahead,focusY,this.anchorZ-fz*ahead);
    camera.position.set(this.anchorX-fx*groundRadius,
      Math.max(f.height+.30, focusY+this.radius*Math.sin(this.elevation)),
      this.anchorZ+fz*groundRadius);
    camera.up.set(0,1,0);
    camera.lookAt(this.aim);
    return {cockpit:false,yaw:0,pitch:0};
  }
}
