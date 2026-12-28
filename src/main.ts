import { Look } from "./look";
import { showroom } from "./showroom";
import { skids } from "./skids";
import { parking } from "./parking";
import "./style.css";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { world, ground, glow, environment } from "./world";
import { Race } from "./race";
import { Engine } from "./audio";

const $ = (id: string) => document.getElementById(id)!;
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const names = [
  "Эльдархан",
  "Амирхан",
  "Темирхан",
  "Кофехан",
  "Долгхан",
  "Криптохан",
  "Мерсхан",
  "Эмирхан",
  "Барсхан",
  "Бекхан",
  "Биткоинхан",
  "Мурадхан",
  "Хасанхан",
];
const colors = [
  "#335bef",
  "#7132cd",
  "#ca3245",
  "#e68e27",
  "#1d9873",
  "#258cae",
];
const profile = JSON.parse(localStorage.getItem("eldarhanka-01") || "null") ?? {
  name: pick(names),
  shirt: pick(colors),
  best: 0,
  mute: false,
};
const save = () =>
  localStorage.setItem("eldarhanka-01", JSON.stringify(profile));
const engine = new Engine();
const keys = new Set<string>();
let state: "menu" | "walk" | "drive" | "paused" = "menu";
let race = new Race(),
  view = 0,
  dirty = true;
const renderer = new T.WebGLRenderer({
  canvas: $("view"),
  antialias: true,
  alpha: false,
});
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(36, 1, 0.04, 380);

const loader = new GLTFLoader();
const embedded = (window as Window & { models?: Record<string, string> })
  .models;
async function load(name: string) {
  const url = "./models/" + name + ".glb";
  const data = embedded?.[url];
  if (!data) return (await loader.loadAsync(url)).scene;
  // Decode the embedded GLB directly, avoiding a second copy through fetch.
  const base64 = data.slice(data.indexOf(",") + 1);
  const convert = (
    Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }
  ).fromBase64;
  const bytes = convert
    ? convert(base64)
    : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  delete embedded![url];
  return (await loader.parseAsync(bytes.buffer as ArrayBuffer, "")).scene;
}
async function init() {
  const [bmw, plates, driver, sedan, kit, wagon, van] = await Promise.all(
    [
      "2025_bmw_330i_xdrive",
      "plates",
      "player",
      "traffic",
      "winter",
      "wagon",
      "van",
    ].map(load),
  );
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    !!debug &&
    /swiftshader|llvmpipe|software rasterizer/i.test(
      gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
    );
  const look = new Look($("view"), () => (dirty = true));
  const outside = new T.Scene();
  let city: ReturnType<typeof world> | undefined;
  scene.environment = software ? null : environment();
  const studio = new T.Group();
  scene.add(studio, outside);
  showroom(studio);
  const car = new T.Group();
  bmw.scale.setScalar(100);
  car.add(bmw, plates);
  const tails = new Set<T.MeshStandardMaterial>();
  const wheels: T.Group[] = [];
  bmw.updateMatrixWorld(true);
  const moving: T.Mesh[] = [];
  bmw.traverse((m) => {
    if (!(m instanceof T.Mesh)) return;
    const mat = m.material as T.MeshStandardMaterial;
    if (/body1|hood1|bodykit1/.test(mat.name)) {
      mat.roughness = 0.21;
      mat.metalness = 0.53;
    }
    if (mat.name === "red_glass") {
      mat.emissive.set(0xff0011);
      tails.add(mat);
      mat.emissiveIntensity = 1.15;
    }
    if (mat.name === "bmwcar_glass1") {
      mat.color.set(0x161b2c);
      mat.opacity = 0.85;
      mat.roughness = 0.14;
    }
    if (/Tyre|Rim|Caliper_012/.test(mat.name)) moving.push(m);
  });
  for (const tire of moving.filter(
    (m) => (m.material as T.Material).name === "MI_Tyre",
  )) {
    const pivot = new T.Group();
    new T.Box3().setFromObject(tire).getCenter(pivot.position);
    wheels.push(pivot);
    car.add(pivot);
  }
  for (const m of moving) {
    const center = new T.Box3().setFromObject(m).getCenter(new T.Vector3());
    wheels.find((w) => w.position.distanceTo(center) < 0.4)?.attach(m);
  }
  let shirt!: T.MeshStandardMaterial;
  driver.traverse((m) => {
    if (m instanceof T.Mesh && m.material.name.startsWith("Eldarhanka"))
      shirt = m.material;
  });
  const source = shirt.map!;
  const plaid = document.createElement("canvas");
  plaid.width = plaid.height = 128;
  const ctx = plaid.getContext("2d")!;
  const pattern = new T.CanvasTexture(plaid);
  pattern.flipY = false;
  pattern.wrapS = pattern.wrapT = T.RepeatWrapping;
  pattern.colorSpace = T.SRGBColorSpace;
  pattern.anisotropy = 4;
  shirt.map = pattern;
  let prev = "";
  function dye(color: string) {
    if (color === prev) return;
    prev = color;
    const angle = [0, 37, 129, 169, 276, 330][colors.indexOf(color)] ?? 0;
    ctx.filter = "hue-rotate(" + angle + "deg)";
    ctx.drawImage(source.image, 0, 0, 128, 128);
    pattern.needsUpdate = true;
  }
  const signals: T.Mesh[][] = [];
  const stops: T.MeshStandardMaterial[] = [];
  const traffic = race.traffic.map((_, i) => {
    const v = (i % 7 === 0 ? van : i % 3 === 0 ? wagon : sedan).clone();
    v.rotation.y = Math.PI;

    signals.push(
      [-1, 1].map((side) => {
        const indicator = glow(
          v,
          side * 0.82,
          0.79,
          2.35,
          0.86,
          0.54,
          0xff9200,
          1,
        );
        indicator.rotation.y = Math.PI;
        return indicator;
      }),
    );
    v.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      if (m.material.name === "Paint") {
        m.material = m.material.clone();
        m.material.color.set(
          pick([0x394252, 0x535363, 0x9ca1b3, 0x262730, 0x8c2833, 0x1d4372]),
        );
      }
      if (m.material.name === "Tail") {
        m.material = m.material.clone();
        stops[i] = m.material;
        m.material.emissive.set(0xff1111);
      }
    });
    for (const s of [-1, 1])
      glow(v, s * 0.606, 0.79, 2.3, 1.9, 1, 0xff1423, 0.73).rotation.y =
        Math.PI;
    ground(v, 0, 0, 3.8, 7.3, 0, 0.98);
    for (const side of [-1, 1])
      ground(v, side * 0.6, 3, 0.94, 4, 0xff1216, 0.68);
    scene.add(v);
    return v;
  });
  const display = new T.Group();
  scene.add(display, car, driver);
  const tracks = skids(scene);
  const walk = parking(scene, driver, car, bmw, look);
  const headlights = new T.Group();
  car.add(headlights);
  for (const s of [-1, 1]) {
    const lamp = new T.SpotLight(0xe4f6ff, 330, 43, 0.41, 0.61, 1.4);
    lamp.position.set(s * 0.65, 0.72, 2.3);
    lamp.target.position.set(s * 1.35, 0.14, 18);
    headlights.add(lamp, lamp.target);
  }
  ground(car, 0, 0, 3.9, 7.8, 0, 0.98);
  ground(car, 0, 0, 3, 6, 0, 1);
  ground(display, 2.09, 0.4, 1.45, 1.2, 0, 1);
  for (const s of [-1, 1]) {
    ground(car, 0.62 * s, -2.62, 1.6, 3.4, 0xff0015, 0.6);
    ground(car, 0.72 * s, 5.75, 4.7, 11, 0xc0ddff, 0.53);
    glow(car, 0.64 * s, 0.81, -2.28, 1.55, 0.65, 0xff0011, 0.48).rotation.y =
      Math.PI;
  }
  // Avoid PBR texture lookups on CPU-only WebGL implementations.
  function lighten(group: T.Object3D) {
    if (!software) return;
    group.traverse((m) => {
      if (
        !(m instanceof T.Mesh) ||
        !m.material.isMeshStandardMaterial ||
        m.material === shirt ||
        tails.has(m.material) ||
        stops.includes(m.material)
      )
        return;
      const old = m.material;
      m.material = new T.MeshPhongMaterial({
        map: old.map,
        color: old.color,
        emissive: old.emissive,
        emissiveMap: old.emissiveMap,
        vertexColors: old.vertexColors,
        transparent: old.transparent,
        opacity: old.opacity,
        side: old.side,
        specular: 0x313344,
        shininess: 32,
      });
    });
  }
  lighten(scene);
  function prepare() {
    if (city) return;
    city = world(outside, kit, software);
    lighten(outside);
    $("start").removeAttribute("disabled");
    $("start").textContent = "На парковку";
  }
  function ui() {
    dirty = true;
    $("name").textContent = profile.name;
    $("style").style.color = profile.shirt;
    dye(profile.shirt);
    $("record").textContent = profile.best.toLocaleString("ru");
    document
      .querySelector("#sound use")!
      .setAttribute("href", profile.mute ? "#off" : "#audio");
    save();
  }
  $("reroll").onclick = () => {
    profile.name = pick(names.filter((n) => n !== profile.name));
    ui();
  };
  $("style").onclick = () => {
    profile.shirt = pick(colors.filter((c) => c !== profile.shirt));
    ui();
  };
  $("sound").onclick = () => {
    profile.mute = !profile.mute;
    if (!profile.mute) engine.start();
    ui();
  };
  ui();
  let renderScale = software ? 0.74 : 1,
    slowFrames = 0;
  function resize() {
    dirty = true;
    camera.aspect = innerWidth / innerHeight;
    renderer.setPixelRatio(
      Math.min(1.5, devicePixelRatio, (software ? 1024 : 1800) / innerWidth) *
        renderScale,
    );
    renderer.setSize(innerWidth, innerHeight, false);

    if (state === "menu") {
      car.position.set(-0.56, 0, 0);
      car.rotation.set(0, Math.PI + 0.95, 0);
      driver.position.set(2.09, 0, 0.4);
      driver.rotation.y = -0.32;
    }
    camera.updateProjectionMatrix();
  }
  // Integrate up to each event before changing the controls. Both edges of
  // a tap may arrive between the same two animation frames.
  let simulatedAt = performance.now();
  function advance(time: number) {
    if (state !== "drive" || time <= simulatedAt) return;
    for (
      let left = Math.min(0.14, (time - simulatedAt) / 1000);
      left > 1e-8;
      left -= 1 / 120
    )
      race.step(Math.min(left, 1 / 120), keys);
    simulatedAt = time;
  }
  function change(next: typeof state) {
    simulatedAt = performance.now();
    keys.clear();
    if (next !== state && next !== "paused" && state !== "paused") look.reset();
    state = next;
    studio.visible = state === "menu";
    outside.visible = !studio.visible;
    scene.fog = studio.visible ? null : outside.fog;
    camera.clearViewOffset();
    if (next !== "drive") engine.update(0, false, false);
    document.body.dataset.state = state;
    display.visible = driver.visible = state === "menu";
    if (state === "walk") walk.reset();
    else {
      walk.hide();
      driver.visible = state === "menu";
    }
    headlights.visible = state === "drive" || state === "paused";
    traffic.forEach((v) => (v.visible = false));
    if (state === "drive" && !profile.mute) engine.start();
    if (state === "paused")
      $("result").textContent =
        race.points + " очков  ·  " + (race.distance / 1000).toFixed(2) + " км";
    car.visible = true;
    resize();
  }
  function pause() {
    if (state === "walk") change("menu");
    else if (state !== "menu") change(state === "drive" ? "paused" : "drive");
  }
  $("start").onclick = () => {
    prepare();
    race = new Race();
    view = 0;
    race.parking = true;
    change("walk");
  };
  $("hold").onclick = pause;
  $("resume").onclick = () => change("drive");
  $("back").onclick = () => change("menu");
  $("cam").onclick = () => {
    view = (view + 1) % 3;
  };
  $("enter").onclick = walk.enter;

  window.addEventListener("resize", resize);
  window.addEventListener("blur", () => {
    keys.clear();
    if (state === "drive") pause();
  });
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    advance(e.timeStamp);
    if (e.code === "KeyR" && state === "drive") {
      tracks(race, false);
      race.reset();
      followYaw = 0;
      look.reset();
      return;
    }
    if (
      [
        "Space",
        "Enter",
        "ArrowLeft",
        "ArrowUp",
        "ArrowDown",
        "ArrowRight",
      ].includes(e.code)
    )
      e.preventDefault();
    if (e.code === "KeyV") {
      look.reset();
      dirty = true;
    }
    if (e.code === "Escape") pause();
    if (e.code === "KeyC" && state === "drive") $("cam").click();
    if (e.code === "KeyM") $("sound").click();
    if (e.code === "Enter" && state === "menu") $("start").click();
    if (state === "walk" && e.code === "KeyE") walk.enter();
    if (state === "menu" && ["KeyW", "KeyS", "KeyA", "KeyD"].includes(e.code))
      $("start").click();
    if (state === "drive" || state === "walk") keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => {
    advance(e.timeStamp);
    keys.delete(e.code);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-key]").forEach((btn) => {
    btn.onpointerdown = (e) => {
      advance(e.timeStamp);
      btn.setPointerCapture(e.pointerId);
      keys.add(btn.dataset.key!);
    };
    btn.onlostpointercapture = (e) => {
      advance(e.timeStamp);
      keys.delete(btn.dataset.key!);
    };
  });
  change("menu");
  let last = performance.now(),
    followYaw = 0;
  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state === "walk") followYaw = 0;
    const rev = engine.update(
      race.magnitude,
      keys.has("KeyW") || keys.has("ArrowUp"),
      state === "drive" && !profile.mute,
      race.handbrake ? 1 : Math.abs(race.slip) * 2.5,
    );
    if (state === "menu" && !dirty) {
      requestAnimationFrame(frame);
      return;
    }
    look.update(dt, keys, state === "drive" && race.magnitude > 1);
    if (state === "menu") {
      const wide = camera.aspect > 1.3 && innerWidth > 760;
      camera.fov = 33;
      const d = Math.max(6.6, (wide ? 16.8 : 11.2) / camera.aspect) * look.zoom;
      const y = 0.11 + look.pitch;
      camera.position.set(
        -Math.sin(look.yaw) * d,
        0.88 + Math.max(0.035, Math.sin(y)) * d,
        Math.cos(look.yaw) * d,
      );
      camera.lookAt(0, 0.88, 0);
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        wide ? -innerWidth * 0.144 : 0,
        wide ? 0 : innerHeight * 0.05,
        innerWidth,
        innerHeight,
      );
      camera.updateProjectionMatrix();
    }
    if (state === "walk" || state === "drive") {
      if (dt > 0.034) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames > 15 && renderScale > 0.62) {
        renderScale *= 0.82;
        slowFrames = 0;
        resize();
      }
    }
    if (state === "walk" && walk.update(dt, keys, camera)) change("drive");
    if (state === "drive") {
      advance(now);
      const yaw = race.yaw;
      tails.forEach(
        (mat) => (mat.emissiveIntensity = race.braking ? 3.4 : 1.15),
      );
      car.rotation.set(race.pitch, Math.PI - yaw, race.roll, "YXZ");
      const cz = race.parking ? -race.distance : 0;
      car.position.set(race.x, 0, cz);
      wheels.forEach((w) => {
        const front = w.position.z > 0;
        w.rotation.set(
          race.wheels[(front ? 0 : 2) + (w.position.x > 0 ? 0 : 1)],
          front ? -race.steering : 0,
          0,
          "YXZ",
        );
      });
      traffic.forEach((v, i) => {
        const other = race.traffic[i];
        v.visible = !race.parking && other.z > -179 && other.z < 15;
        v.rotation.y =
          Math.PI - Math.atan2(other.vx ?? 0, Math.max(5, other.speed));
        stops[i].emissiveIntensity = other.brake ? 3 : 0.45;
        signals[i].forEach(
          (m, j) =>
            (m.visible = other.indicator === (j ? -1 : 1) && now % 710 < 350),
        );
        v.position.set(other.x, 0, other.z);
      });
      const [y, z] = [
        [1.88, 6.95 + race.speed * 0.009],
        [3.18, 8.9],
        [1.16, -1.34],
      ][view];
      const shake = race.impact * 0.09;
      car.visible = true;
      const heading =
        yaw + Math.atan2(race.lateral, Math.max(5, race.speed)) * 0.64;
      const diff = heading - followYaw;
      followYaw +=
        Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-dt * 9));
      const follow = (view === 2 ? yaw : followYaw) + look.yaw;
      const dirX = Math.sin(follow),
        dirZ = Math.cos(follow);
      camera.position.set(
        race.x -
          (view === 2 ? Math.sin(yaw) : dirX) *
            z *
            (view === 2 ? 1 : look.zoom) +
          Math.sin(now * 0.08) * shake,
        y + (view === 2 ? 0 : look.pitch * z) + Math.cos(now * 0.11) * shake,
        cz +
          (view === 2 ? Math.cos(yaw) : dirZ) *
            z *
            (view === 2 ? 1 : look.zoom),
      );
      camera.lookAt(
        race.x + dirX * 10,
        view === 2 ? 1 - look.pitch * 10 : view === 1 ? 0.62 : 0.72,
        cz - dirZ * 10,
      );
      $("place").textContent = race.handbrake
        ? "РУЧНИК"
        : race.speed < -0.1
          ? "ЗАДНИЙ ХОД"
          : race.parking
            ? "ПАРКОВКА  ·  ВЫЕЗД ↑"
            : "МКАД";
      camera.fov =
        (view === 2 ? 64 : 49) +
        race.speed * 0.18 +
        Math.max(0, 1 - camera.aspect) * 30;
      camera.updateProjectionMatrix();
      $("points").textContent = race.points.toLocaleString("ru");
      $("kmh").textContent = String(Math.round(race.magnitude * 3.6)).padStart(
        3,
        "0",
      );
      $("combo").textContent = "×" + race.combo;
      $("event").textContent = race.timer > 0 ? race.message : "";
      $("rpm").style.width = rev * 100 + "%";
      if (race.points > profile.best) {
        profile.best = race.points;
        ui();
      }
    }
    tracks(race, state === "drive" || state === "paused");
    const seated = state === "drive" || state === "paused";
    if (state !== "menu" && city) {
      city.update(
        seated && !race.parking,
        seated ? race.distance : 0,
        state === "paused" ? 0 : dt,
        seated ? race.magnitude : 0,
        race.x,
        race.yaw,
        seated,
      );
      scene.fog = outside.fog;
      scene.environmentIntensity = outside.environmentIntensity;
    } else scene.environmentIntensity = 1;
    if (dirty || state !== "paused") {
      renderer.render(scene, camera);
      if (!city) setTimeout(prepare, 0);
      dirty = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
init().catch((e) => {
  console.error(e);
  $("start").textContent = "Ошибка загрузки · обновить";
  $("start").removeAttribute("disabled");
  $("start").onclick = () => location.reload();
});
