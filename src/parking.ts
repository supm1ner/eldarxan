import type { Look } from "./look";
import * as T from "three";
import { clamp } from "./vehicle.ts";
import { ground } from "./world";

// The BMW faces -Z with its driver door on the left at x=1.05.
export function parking(
  scene: T.Scene,
  driver: T.Group,
  car: T.Group,
  bmw: T.Group,
  look: Look,
) {
  const hinge = new T.Group();
  hinge.position.set(0.9, 0.48, 0.84);
  car.add(hinge);
  const doors: T.Object3D[] = [];
  bmw.traverse((m) => {
    if (m instanceof T.Mesh && /left_door/i.test(m.name)) doors.push(m);
  });
  for (const door of doors) hinge.attach(door);
  const shadow = ground(scene, 0, 0, 1.48, 1.08, 0, 1);
  const phaseAngle = { value: 0 },
    stride = { value: 0 },
    bend = { value: 0 };
  driver.traverse((m) => {
    if (!(m instanceof T.Mesh)) return;
    m.frustumCulled = false;
    m.material.onBeforeCompile = (
      shader: T.WebGLProgramParametersWithUniforms,
    ) => {
      shader.vertexShader =
        `uniform float stride,bend,phaseAngle;
      vec2 joint(vec2 point,vec2 pivot,float angle){
        float s=sin(angle),c=cos(angle);
        return pivot+mat2(c,s,-s,c)*(point-pivot);
      }
      ` +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
      #include <begin_vertex>
      float signX=sign(position.x);
      float a=phaseAngle+(signX<0.?3.141593:0.);
      float swing=cos(a)*stride;
      float thigh=-.49*swing-.09*stride-bend*1.36;
      float knee=(.1+.94*pow(max(0.,-sin(a)),1.6))*stride+bend*1.25;
      float arm=smoothstep(.19,.235,abs(position.x))*smoothstep(.69,.75,position.y);
      vec2 limb=position.yz;
      float ankle=-(thigh+knee)*.84;
      limb=joint(limb,vec2(.13,0.),ankle*(1.-smoothstep(.10,.19,position.y)));
      limb=joint(limb,vec2(.49,.024),knee*(1.-smoothstep(.42,.54,position.y)));
      limb=joint(limb,vec2(.88,0.),thigh);
      vec2 sleeve=joint(position.yz,vec2(1.12,0.),-.36*stride-.53*bend);
      sleeve=joint(sleeve,vec2(1.41,0.),.49*swing-.5*bend);
      transformed.yz=mix(transformed.yz,limb,(1.-arm)*(1.-smoothstep(.77,.91,position.y)));
      transformed.yz=mix(transformed.yz,sleeve,arm*(1.-smoothstep(1.35,1.49,position.y)));
      float torso=smoothstep(.86,1.4,position.y);
      transformed.z+=torso*(.065*stride+.11*swing*abs(position.x));
      transformed.x+=.021*stride*sin(phaseAngle)*torso-.14*bend*torso;
      transformed.y+=.32*bend*(1.-smoothstep(.1,.45,position.y))*(1.-arm);
     `,
        );
      shader.uniforms.phaseAngle = phaseAngle;
      shader.uniforms.stride = stride;
      shader.uniforms.bend = bend;
    };
  });
  let lift = 0,
    phase = 0,
    entry = 0,
    near = false;
  const velocity = new T.Vector2();
  const origin = new T.Vector3();
  function reset() {
    velocity.set(0, 0);
    lift = 0;
    near = false;
    phase = 0;
    driver.position.set(0.38, 0, 3.9);
    driver.rotation.y = Math.PI;
    car.position.set(2, 0, 0);
    car.rotation.set(0, Math.PI, 0);
    stride.value = bend.value = entry = hinge.rotation.y = 0;
    driver.visible = shadow.visible = true;
  }
  function enter() {
    if (near && !entry) {
      entry = 0.001;
      origin.copy(driver.position);
    }
  }
  function update(dt: number, keys: Set<string>, camera: T.PerspectiveCamera) {
    const p = driver.position;
    const x =
      Number(keys.has("KeyD") || keys.has("ArrowRight")) -
      Number(keys.has("KeyA") || keys.has("ArrowLeft"));
    const z =
      Number(keys.has("KeyS") || keys.has("ArrowDown")) -
      Number(keys.has("KeyW") || keys.has("ArrowUp"));
    const speed = keys.has("ShiftLeft") ? 4.7 : 1.88;
    const c = Math.cos(look.yaw),
      s = Math.sin(look.yaw);
    if (!entry) {
      const scale = speed / Math.max(1, Math.hypot(x, z));
      const weight = 1 - Math.exp(-dt * (x || z ? 13 : 20));
      velocity.x += ((x * c - z * s) * scale - velocity.x) * weight;
      velocity.y += ((x * s + z * c) * scale - velocity.y) * weight;
      const oldX = p.x,
        oldZ = p.z;
      const nx = clamp(p.x + velocity.x * dt, -29, 29),
        nz = clamp(p.z + velocity.y * dt, -42, 21);
      if (Math.abs(nx - 2) > 1.24 || Math.abs(p.z) > 2.64) p.x = nx;
      if (Math.abs(p.x - 2) > 1.24 || Math.abs(nz) > 2.64) p.z = nz;
      const distance = Math.hypot(p.x - oldX, p.z - oldZ);
      if (distance > 0.0002) {
        const delta = Math.atan2(p.x - oldX, p.z - oldZ) - driver.rotation.y;
        driver.rotation.y +=
          Math.atan2(Math.sin(delta), Math.cos(delta)) *
          (1 - Math.exp(-dt * 16));
      }
      phase += distance * (speed > 3 ? 3.13 : 4.26);
      phaseAngle.value = phase;
      stride.value +=
        (Math.min(1.28, distance / Math.max(0.0001, dt * 1.95)) -
          stride.value) *
        (1 - Math.exp(-dt * 16));
      p.y = 0.032 * Math.sin(phase) ** 2 * stride.value;
      near = Math.hypot(p.x - 0.55, p.z) < 1.53;
    } else {
      entry += dt;
      const a = T.MathUtils.smoothstep(entry, 0, 0.53),
        b = T.MathUtils.smoothstep(entry, 0.49, 1.27);
      hinge.rotation.y =
        -(a - T.MathUtils.smoothstep(entry, 1.21, 1.74)) * 1.12;
      p.set(
        T.MathUtils.lerp(origin.x, 0.22, a) + 1.4 * b,
        0,
        T.MathUtils.lerp(origin.z, 0.41, a) - 0.5 * b,
      );
      const facing = Math.PI / 2 + (b * Math.PI) / 2;
      const diff = facing - driver.rotation.y;
      driver.rotation.y +=
        Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 10));
      phaseAngle.value = phase + entry * 9;
      stride.value = (1 - b) * 0.42;
      bend.value = b;
      p.y = -0.48 * b;
      driver.visible = b < 0.96;
    }
    shadow.position.set(p.x, 0.02, p.z);
    shadow.visible = driver.visible;
    const tilt = 0.235 + look.pitch;
    const radius = 4.3 * look.zoom;
    const shoulder = 0.38;
    const cx = p.x + shoulder * c,
      cz = p.z + shoulder * s;
    const cx2 = cx - s * radius * Math.cos(tilt),
      cz2 = cz + c * radius * Math.cos(tilt);
    const crosses = Array.from({ length: 10 }, (_, i) => (i + 1) / 10).some(
      (t) =>
        Math.abs(cx + (cx2 - cx) * t - 2) < 1.17 &&
        Math.abs(cz + (cz2 - cz) * t) < 2.57,
    );
    lift += ((crosses ? 1.16 : 0) - lift) * (1 - Math.exp(-dt * 9));
    const height = 1.05 + radius * Math.sin(tilt) + lift;
    camera.position.set(cx2, height, cz2);
    camera.lookAt(cx, 1.05, cz);
    camera.fov = 52 + Math.max(0, 1 - camera.aspect) * 38;
    camera.updateProjectionMatrix();
    const action = document.getElementById("enter") as HTMLButtonElement;
    action.disabled = !near || !!entry;
    action.textContent = entry
      ? "Посадка…"
      : near
        ? "E  ·  Сесть за руль"
        : "Подойди к левой двери · " +
          Math.ceil(Math.hypot(p.x - 0.55, p.z)) +
          " м";
    return entry >= 1.78;
  }
  return {
    reset,
    enter,
    update,
    hide() {
      shadow.visible = driver.visible = false;
      hinge.rotation.y = 0;
      bend.value = stride.value = 0;
    },
  };
}
