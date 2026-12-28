import { pavement } from "./asphalt";
import { winter } from "./winter";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d")!;
}
function texture(ctx: CanvasRenderingContext2D) {
  const t = new T.CanvasTexture(ctx.canvas);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function environment() {
  const c = canvas(1024, 512);
  const g = c.createLinearGradient(0, 0, 0, 512);
  for (const [i, col] of [
    "#444c83",
    "#798acf",
    "#b9ceff",
    "#252338",
    "#171932",
  ].entries())
    g.addColorStop(i / 4, col);
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 64; i++) {
    c.fillStyle = ["#ffffff", "#ffa281", "#77acff"][i % 3];
    c.fillRect(
      Math.random() * 1024,
      150 + Math.random() * 110,
      2 + Math.random() * 12,
      Math.random() * 75,
    );
  }
  c.fillStyle = "white";
  c.fillRect(300, 75, 260, 36);
  c.fillRect(720, 100, 170, 25);
  const t = texture(c);
  t.mapping = T.EquirectangularReflectionMapping;
  return t;
}
function skyline() {
  const c = canvas(3072, 1536);
  let seed = 13;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = c.createLinearGradient(0, 0, 0, 1180);
  ["#05091b", "#07142f", "#152948", "#44547e", "#cc9394"].forEach((col, i) =>
    g.addColorStop(i / 4, col),
  );
  c.fillStyle = g;
  c.fillRect(0, 0, 3072, 1536);
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = "rgba(230,240,255," + rand() + ")";
    c.fillRect(rand() * 3072, rand() * 950, 1.7, 1.7);
  }
  const glow = c.createRadialGradient(1950, 683, 0, 1950, 683, 210);
  glow.addColorStop(0, "#ffecff80");
  glow.addColorStop(1, "#eedafa00");
  c.fillStyle = glow;
  c.fillRect(1740, 473, 420, 420);
  c.fillStyle = "#ffedde";
  c.beginPath();
  c.arc(1950, 683, 47, 0, Math.PI * 2);
  c.fill();
  for (let layer = 0; layer < 3; layer++) {
    for (let x = 0; x < 3072;) {
      const w = Math.floor(rand() * 36 + 20);
      const tower =
        layer === 1 && ((x > 830 && x < 1330) || (x > 2050 && x < 2300));
      const h = tower ? 160 + rand() * 196 : 75 + rand() * (134 - layer * 32);
      const y = 1220 - h;
      c.fillStyle = ["#524574", "#232747", "#12172e"][layer];
      c.fillRect(x, y, w, h + 340);
      c.fillStyle = "#0a123368";
      c.fillRect(x, y, w * 0.27, h);
      if (tower) {
        c.fillStyle = rand() > 0.42 ? "#89dcff" : "#ff829c";
        c.fillRect(x, y, w, 4);
        c.fillRect(x + w * 0.74, y, 3, h);
        c.fillRect(x + 5, y, 2, h);
        c.fillRect(x + w / 2, y - 36, 2, 36);
        c.fillStyle = "#ff344c";
        c.fillRect(x + w / 2 - 1, y - 38, 5, 5);
      }
      for (let j = 8; j < h; j += 10) {
        for (let i = 5; i < w - 6; i += 8) {
          if (rand() < 0.63) continue;
          c.fillStyle = ["#ffd699", "#ffc5ae", "#a3daff", "#659fff"][
            Math.floor(rand() * 4)
          ];
          c.globalAlpha = rand() * 0.82;
          c.fillRect(x + i, y + j, rand() > 0.75 ? 7 : 4, 5);
        }
      }
      c.globalAlpha = 1;
      x += w + Math.floor(rand() * 9);
    }
  }
  return texture(c);
}
const plane = new T.PlaneGeometry();
export function glow(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  color: number,
  opacity: number,
) {
  const mesh = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: halo,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, 1);
  parent.add(mesh);
  return mesh;
}
const halo = (() => {
  const c = canvas(128, 128),
    g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "white");
  g.addColorStop(0.24, "#ffffff68");
  g.addColorStop(1, "#ffffff00");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return texture(c);
})();
export function ground(
  parent: T.Object3D,
  x: number,
  z: number,
  w: number,
  h: number,
  color: number,
  opacity: number,
) {
  const mesh = glow(parent, x, 0.024, z, w, h, color, opacity);
  mesh.rotation.x = -Math.PI / 2;
  if (!color) mesh.material.blending = T.NormalBlending;
  return mesh;
}
function paving(road: boolean) {
  const c = canvas(1024, 1024);
  c.fillStyle = "#21253b";
  c.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 125000; i++) {
    c.fillStyle = Math.random() > 0.5 ? "#9099c529" : "#04071759";
    c.fillRect(
      Math.random() * 1024,
      Math.random() * 1024,
      Math.random() * 6,
      1 + Math.random(),
    );
  }
  for (let i = 0; i < 4; i++) {
    const x = road ? 128 + i * 256 : 64 + i * 288;
    const g = c.createLinearGradient(x - 105, 0, x + 105, 0);
    g.addColorStop(0, "#7489c200");
    g.addColorStop(0.5, "#91aeff3a");
    g.addColorStop(1, "#7489c200");
    c.fillStyle = g;
    c.fillRect(x - 105, 0, 210, 1024);
    if (road && i > 0) {
      c.fillStyle = "#dadcee";
      c.fillRect(i * 256 - 4, 0, 8, 194);
      c.fillRect(i * 256 - 4, 512, 8, 194);
    }
    if (!road) {
      c.fillStyle = "#ababbd99";
      c.fillRect(i * 288 + 64, 0, 6, 412);
    }
  }
  if (road) {
    c.fillStyle = "#ffce78";
    c.fillRect(6, 0, 7, 1024);
    c.fillRect(1011, 0, 7, 1024);
  }
  // Accumulation thins towards the tyre tracks.
  const pixels = c.getImageData(0, 0, 1024, 1024);
  for (let y = 0; y < 1024; y++)
    for (let x = 0; x < 1024; x++) {
      const edge = Math.min(x, 1024 - x);
      const lane = (x + Math.sin(y * 0.012) * 1.5) % 256;
      const rut = Math.abs(Math.abs(lane - 128) - 53);
      const noise =
        Math.sin(x * 0.15 + Math.sin(y * 0.05)) * 0.016 +
        Math.sin(y * 0.021 + x * 0.034) * 0.025 +
        Math.random() * 0.27;
      const depth = road
        ? 0.09 +
          0.075 * Math.min(1, rut / 27) +
          0.68 * Math.max(0, 1 - edge / 60)
        : 0.09 + 0.68 * Math.max(0, 1 - edge / 228);
      const a = Math.max(0, Math.min(0.95, depth + noise - 0.23));
      const offset = (y * 1024 + x) * 4;
      for (let k = 0; k < 3; k++)
        pixels.data[offset + k] += (164 + k * 22 - pixels.data[offset + k]) * a;
    }
  c.putImageData(pixels, 0, 0);
  const t = texture(c);
  t.wrapT = t.wrapS = T.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export function world(scene: T.Scene, kit: T.Group, software: boolean) {
  scene.environment = environment();
  scene.environmentIntensity = 1.15;
  const sky = skyline();
  scene.background = sky;
  const garage = new T.Group(),
    road = new T.Group();
  scene.add(garage, road);
  const light = new T.DirectionalLight(0xffe6da, 1.85);
  light.position.set(4, 6, 3);
  const rim = new T.DirectionalLight(0x9cadff, 2.8);
  rim.position.set(-5, 3, -3);
  scene.add(light, rim, new T.HemisphereLight(0xfffaff, 0x927c91, 1.1));
  const lot = pavement(paving(false), true, software),
    wet = pavement(paving(true), false, software);
  garage.add(lot.plane);
  road.add(wet.plane);
  const lamp = new T.PointLight(0xffc48a, 105, 19, 2);
  const blue = new T.PointLight(0x78baff, 90, 17, 2);
  lamp.position.set(-4, 5, 1);
  blue.position.set(6, 4, -3);
  garage.add(lamp, blue);
  const parts = new Map<number, T.BufferGeometry[]>();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
  ) {
    if (!parts.has(col)) parts.set(col, []);
    parts.get(col)!.push(new T.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function finish(parent: T.Group) {
    for (const [color, list] of parts)
      parent.add(
        new T.Mesh(mergeGeometries(list), new T.MeshBasicMaterial({ color })),
      );
    parts.clear();
  }
  const exit = canvas(1024, 176);
  exit.fillStyle = "#063959";
  exit.fillRect(0, 0, 1024, 176);
  exit.strokeStyle = "white";
  exit.lineWidth = 7;
  exit.strokeRect(6, 6, 1012, 164);
  exit.fillStyle = "white";
  exit.font = "bold 92px sans-serif";
  exit.textAlign = "center";
  exit.fillText("↑   ВЫЕЗД   МКАД   ↑", 512, 121);
  const sign = new T.Mesh(
    new T.PlaneGeometry(14, 2.4),
    new T.MeshBasicMaterial({ map: texture(exit) }),
  );
  sign.position.set(0, 5.6, -44);
  garage.add(sign);
  for (const s of [-1, 1]) {
    box(s * 19.7, 0.58, -46, 24.6, 1.16, 0.5, 0x354261);
    box(s * 19.7, 1.19, -46, 24.6, 0.09, 0.55, 0xbbd8e6);
    box(s * 7.1, 3, -44, 0.26, 6, 0.22, 0x344764);
    box(s * 32, 0.56, -11, 0.5, 1.12, 70, 0x384867);
    for (let i = 0; i < 5; i++) {
      const z = 21 - i * 16;
      box(s * 32, 4, z, 0.18, 8, 0.18, 0x161b2c);
      box(s * 31.4, 8, z, 1.4, 0.15, 0.24, 0xffeee0);
      glow(garage, s * 31.4, 8, z + 0.1, 7, 5, 0xffc47a, 0.96);
      ground(garage, s * 29, z, 13, 16, 0xffbf76, 0.31);
    }
  }
  box(0, 0.58, 24, 64, 1.16, 0.45, 0x314265);
  finish(garage);
  const poles = new T.Group();
  road.add(poles);
  for (const s of [-1, 1]) {
    box(s * 8.2, 0.52, -140, 0.42, 1.04, 320, 0x2b3549);
    box(s * 8.2, 1.07, -140, 0.45, 0.065, 320, 0x8397b3);
    box(s * 15, 0, -140, 14, 0.01, 320, 0x465577);
    for (let i = -1; i < 12; i++) {
      const z = -i * 24;
      box(s * 8.36, 4.5, z, 0.15, 9, 0.15, 0x171a2c);
      box(s * 7, 9, z, 2.86, 0.13, 0.2, 0x444662);
      box(s * 6, 8.9, z, 1.1, 0.08, 0.23, 0xffeecc);
      glow(poles, s * 6, 8.85, z + 0.08, 7, 5, 0xffad59, 0.93);
      ground(poles, s * 6, z, 5, 16, 0xffa346, 0.14);
      for (let j = 0; j < 4; j++)
        box(s * 7.97, 0.65, z - j * 6, 0.06, 0.15, 0.25, 0xff7c43);
    }
  }
  finish(poles);
  const signs = new T.Group();
  road.add(signs);
  const c = canvas(2048, 320);
  c.fillStyle = "#063356";
  c.fillRect(0, 0, 2048, 320);
  c.strokeStyle = "#c6e8fa";
  c.lineWidth = 7;
  c.strokeRect(9, 9, 2030, 302);
  c.fillStyle = "#f1fbff";
  c.textAlign = "center";
  c.font = "bold 80px sans-serif";
  c.fillText("МКАД", 490, 109);
  c.fillText("МОСКВА-СИТИ", 1536, 109);
  c.fillRect(1021, 8, 6, 304);
  c.font = "bold 36px sans-serif";
  c.fillText("RING ROAD", 490, 162);
  c.fillText("MOSCOW CITY", 1536, 162);
  c.font = "bold 109px sans-serif";
  for (let i = 0; i < 4; i++) c.fillText("↓", 256 + i * 512, 275);
  const panels = new T.MeshBasicMaterial({ map: texture(c) });
  for (const z of [-35, -227]) {
    const panel = new T.Mesh(new T.PlaneGeometry(14, 2.18), panels);
    panel.position.set(0, 6.8, z);
    signs.add(panel);
    for (const side of [-1, 1])
      box(side * 8.5, 4, z - 0.28, 0.26, 8, 0.35, 0x263346);
    for (const h of [6.15, 7.53]) box(0, h, z - 0.22, 17, 0.21, 0.23, 0x435369);
    box(0, 7.91, z, 14.2, 0.09, 0.38, 0xc0d0e7);
    for (const sx of [-5.4, -1.8, 1.8, 5.4]) {
      box(sx, 7.85, z + 0.24, 0.86, 0.06, 0.25, 0xf5faff);
      glow(signs, sx, 7.85, z + 0.4, 2.4, 0.84, 0x87caff, 0.9);
    }
  }
  finish(signs);
  const fog = new T.FogExp2(0x283958, 0.0105);
  const haze = new T.FogExp2(0x34436a, 0.0058);
  const snowfall = winter(scene, garage, road, kit, software);
  return {
    resize(aspect: number) {
      const w = Math.min(1, aspect / 2),
        h = Math.min(1, 2 / aspect);
      sky.repeat.set(w, h);
      sky.offset.set((1 - w) / 2, 0.19 - 0.5 * h);
    },
    update(
      driving: boolean,
      distance: number,
      dt: number,
      speed: number,
      x: number,
      yaw: number,
      running: boolean,
    ) {
      wet.update(x, 0, yaw, distance, running);
      lot.update(x, -distance, yaw, 0, running);
      const pool = 0.5 + 0.5 * Math.cos((distance * Math.PI) / 12);
      light.intensity = driving ? 0.42 + pool * 1.6 : 1.75;
      light.position.set(
        driving ? 6 - x : 4,
        7,
        driving ? 8 * Math.sin((distance * Math.PI) / 12) : 3,
      );
      rim.intensity = driving ? 1.42 : 2.55;
      scene.environmentIntensity = driving ? 0.58 + 0.23 * pool : 1.05;
      scene.environmentRotation.y = driving
        ? 0.23 * Math.sin(distance * 0.13) + x * 0.065
        : 0;
      signs.position.z = distance % 192;
      snowfall(dt, driving ? distance : 0, speed);
      garage.visible = !driving;
      road.visible = driving;
      scene.fog = driving ? fog : haze;
      poles.position.z = distance % 24;
    },
  };
}
