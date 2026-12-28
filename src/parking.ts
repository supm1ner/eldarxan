import * as T from "three";
import { clamp } from "./vehicle.ts";
import { ground } from "./world";

// The BMW faces -Z with its driver door on the left at x=1.05.
export function parking(
  scene: T.Scene,
  driver: T.Group,
  car: T.Group,
  bmw: T.Group,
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
  const stride = { value: 0 },
    bend = { value: 0 };
  driver.traverse((m) => {
    if (!(m instanceof T.Mesh)) return;
    m.frustumCulled = false;
    m.material.onBeforeCompile = (
      shader: T.WebGLProgramParametersWithUniforms,
    ) => {
      shader.vertexShader =
        "uniform float stride,bend;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
      #include <begin_vertex>
      float leg=clamp((.9-position.y)/.76,0.,1.);
      float arm=smoothstep(.195,.256,abs(position.x))*smoothstep(.72,.86,position.y)*clamp((1.44-position.y)*2.,0.,1.);
      float stepAngle=sign(position.x)*stride;
      transformed.z+=stepAngle*(leg*.32-arm*.21);
      transformed.y+=leg*max(0.,-stepAngle)*.083;
      transformed.z+=bend*(leg*.47+arm*.26);
      transformed.y+=bend*leg*.48;
      transformed.x-=bend*.16*smoothstep(1.,1.83,position.y);
     `,
        );
      shader.uniforms.stride = stride;
      shader.uniforms.bend = bend;
    };
  });
  let phase = 0,
    entry = 0,
    near = false;
  const origin = new T.Vector3();
  function reset() {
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
    const speed = keys.has("ShiftLeft") ? 4.7 : 2.55;
    if (!entry) {
      if (x || z) {
        const scale = (dt * speed) / Math.hypot(x, z);
        const nx = clamp(p.x + x * scale, -29, 29),
          nz = clamp(p.z + z * scale, -42, 21);
        if (Math.abs(nx - 2) > 1.24 || Math.abs(p.z) > 2.64) p.x = nx;
        if (Math.abs(p.x - 2) > 1.24 || Math.abs(nz) > 2.64) p.z = nz;
        driver.rotation.y = Math.atan2(x, z);
        phase += dt * speed * 3.94;
        stride.value = Math.sin(phase);
        p.y = 0.042 * Math.abs(stride.value);
      } else {
        stride.value *= Math.exp(-dt * 17);
        p.y = 0;
      }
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
      driver.rotation.y = Math.PI / 2 + (b * Math.PI) / 2;
      stride.value = Math.sin(entry * 10) * (1 - b) * 0.52;
      bend.value = b;
      p.y = -0.48 * b;
      driver.visible = b < 0.96;
    }
    shadow.position.set(p.x, 0.02, p.z);
    shadow.visible = driver.visible;
    const focus = clamp(1 - Math.hypot(p.x - 2, p.z) / 10, 0, 1);
    camera.position.set(p.x - 1.42 * focus, 2.18, p.z + 4.4);
    camera.lookAt(p.x + focus * 0.85, 1.02, p.z - 0.9);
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
