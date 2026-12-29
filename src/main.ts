import { Look } from "./look";
import { contactShadows, footprint } from "./contact-shadows";
import { rearView } from "./rearview";
import { DriverView } from "./camera";
import { showroom } from "./showroom";
import { TRAFFIC_LAMPS } from "./vehiclelamps";
import { setupDisplay, paintProbes, cameraResponse, makeBudget, mountBudget, headlampOptics, cabinExposure } from "./rendering";
import { skids } from "./skids";
import { parking } from "./parking";
import "./style.css";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { prepareWorld, ground } from "./world";
import { nearestCafe } from "./route";
import { CAR_CATALOG, createCarFX, trafficFinish } from "./carfx";
import { roadVehicle } from "./roadcar";
import { mountProgression } from "./progression";
import { interactions } from "./interaction";
import { mountInfotainment } from "./infotainment";
import { mountSpeedFX } from "./speedfx";
import { CityRace,cityDepartureRun,type CityDeparture } from "./cityrace";
import { CITY_MAP, cityRoad, projectRoad, insideCityWalkable, canRideCity, findCityDismount } from "./citymap";
import { prepareCityWorld, cityCafeAccess, walkableCityExterior } from "./cityworld";
import { makeCityWalkContext, cityFootStepClear, localCityWalkContext } from "./city-walk";
import { mountCityMapUI } from "./citymap-ui";
import { MobilityRide, MOBILITY_SPECS, type MobilityId } from "./mobility";
import { createMobilityVisual } from "./mobility-visual";
import { mountMobilityUI } from "./mobility-ui";
import { mobilityAvoidsVehicle, findMobilityMountPoint, type MobilityObstacle } from "./mobility-collisions";
import type { CityPoint } from "./citymap";
import { Race, carContact } from "./race";
import {StreetRace,nearestStart,sample} from "./street-races";
import {mountRoadEvents} from "./street-race-view";
import { Engine } from "./audio";
import {onlineEntry} from "./online-entry";
import {mountRemoteDrivers,sourceAvatar} from "./online-avatars";
import type {DrivePose} from "./drive-network";
const online=onlineEntry();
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
type CarId = (typeof CAR_CATALOG)[number]["id"];
type MapMode = "highway" | "city";
type Profile = {
  name: string;
  shirt: string;
  best: number;
  mute: boolean;
  car: CarId;
  map: MapMode;
  paints: Record<string, string>;
};
const profile: Profile = { name: pick(names), shirt: pick(colors), best: 0, mute: false, car: "bmw", map: "highway", paints: {} };
try {
  const old = JSON.parse(localStorage.getItem("eldarhanka-01") || "null");
  if (old && typeof old === "object") {
    if (typeof old.name === "string")
      profile.name = old.name;
    if (colors.includes(old.shirt))
      profile.shirt = old.shirt;
    if (Number.isFinite(old.best))
      profile.best = Math.max(0, old.best);
    profile.mute = old.mute === true;
    if(old.map==="city"||old.map==="highway") profile.map=old.map;
    if (CAR_CATALOG.some(c => c.id === old.car))
      profile.car = old.car;
    if (old.paints && typeof old.paints === "object")
      for (const c of CAR_CATALOG)
        if (/^#[a-f0-9]{6}$/i.test(old.paints[c.id]))
          profile.paints[c.id] = old.paints[c.id];
  }
}
catch { /* Private browsing or an old incomplete save. */ }
const save = () => { try {
  localStorage.setItem("eldarhanka-01", JSON.stringify(profile));
}
catch { } };
const engine = new Engine(), keys = new Set<string>();
type Mode = "menu" | "walk" | "drive" | "paused" | "foot" | "photo" | "mobility";
let state: Mode = "menu", race = new Race(), view = 0, dirty = true;
const renderer = new T.WebGLRenderer({
  canvas: $("view"),
  antialias: true,
  alpha: false,
});
setupDisplay(renderer);
const scene = new T.Scene(), camera = new T.PerspectiveCamera(36, 1, 0.04, 380);
const loader = new GLTFLoader();
const embedded = (window as Window & {
  models?: Record<string, string>;
})
  .models;
async function load(name: string) {
  const url = "./models/" + name + ".glb";
  const data = embedded?.[url];
  if (!data)
    return (await loader.loadAsync(url)).scene;
  // Decode the embedded GLB directly, avoiding a second copy through fetch.
  const base64 = data.slice(data.indexOf(",") + 1);
  const convert = (Uint8Array as unknown as {
    fromBase64?: (s: string) => Uint8Array;
  }).fromBase64;
  const bytes = convert
    ? convert(base64)
    : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  delete embedded![url];
  return (await loader.parseAsync(bytes.buffer as ArrayBuffer, "")).scene;
}
async function init() {
  const [bmw, plates, driver, sedan, kit, wagon, van, civic] = await Promise.all([
    "2025_bmw_330i_xdrive",
    "plates",
    "player",
    "traffic",
    "winter",
    "wagon",
    "van",
    "honda-civic-eg",
  ].map(load));
  const gl = renderer.getContext();
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const software = !!debug &&
    /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  const look = new Look($("view"), () => (dirty = true), () => state);
  const driverView = new DriverView();
  const outside = new T.Scene(), cityOutside = new T.Scene();
  let highwayWorld: Awaited<ReturnType<typeof prepareWorld>> | undefined;
  let cityWorld: Awaited<ReturnType<typeof prepareCityWorld>> | undefined;
  let requestedMap:MapMode=profile.map, activeMap:MapMode="highway", citySceneDistance=0;
  let cityDeparture:CityDeparture="mkad",stagedDeparture:CityDeparture="mkad",launchingCity=false;
  const cityWalkContext=makeCityWalkContext(CITY_MAP,cityCafeAccess,insideCityWalkable,walkableCityExterior);
  let ride:MobilityRide|undefined, rideVisual:ReturnType<typeof createMobilityVisual>|undefined;
  const cityActive=()=>activeMap==="city"&&state!=="menu";
  const liveWorld=()=>activeMap==="city"?cityWorld:highwayWorld;
  const liveOutside=()=>activeMap==="city"?cityOutside:outside;
  const clearRide=()=>{rideVisual?.dispose();rideVisual=undefined;ride=undefined;};
  const probes=paintProbes(scene,software);
  const studio = new T.Group();
  scene.add(studio, outside, cityOutside);
  cityOutside.visible=false;
  const updateShowroomDecor=showroom(studio);
  const car = new T.Group();
  bmw.scale.setScalar(100);
  // Freeze the remote models before the local car acquires hinges, cabin
  // animations or damage. Clones retain native model shapes and wheel positions.
  const remoteView=mountRemoteDrivers(scene,online.net,sourceAvatar(bmw),sourceAvatar(civic),sourceAvatar(driver));
  car.add(bmw, plates);
  const tails = new Set<T.MeshStandardMaterial>();
  const wheels: T.Group[] = [];
  bmw.updateMatrixWorld(true);
  const moving: T.Mesh[] = [];
  bmw.traverse((m) => {
    if (!(m instanceof T.Mesh))
      return;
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
    if (/Tyre|Rim|Caliper_012/.test(mat.name))
      moving.push(m);
  });
  for (const tire of moving.filter((m) => (m.material as T.Material).name === "MI_Tyre")) {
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
    if (color === prev)
      return;
    prev = color;
    const angle = [0, 37, 129, 169, 276, 330][colors.indexOf(color)] ?? 0;
    ctx.filter = "hue-rotate(" + angle + "deg)";
    ctx.drawImage(source.image, 0, 0, 128, 128);
    pattern.needsUpdate = true;
  }
  const signals: { left?: T.MeshStandardMaterial; right?: T.MeshStandardMaterial }[] = [];
  const stops: T.MeshStandardMaterial[] = [];
  const traffic = race.traffic.map((_, i) => {
    const v = roadVehicle(i % 7 === 0 ? "van" : i % 3 === 0 ? "wagon" : "sedan", false).model;
    v.rotation.y = Math.PI;
    signals.push({});
    v.traverse((m) => {
      if (!(m instanceof T.Mesh))
        return;
      if (m.material.name === "Paint") {
        m.material = m.material.clone();
        m.material.color.set(pick([0x394252, 0x535363, 0x9ca1b3, 0x262730, 0x8c2833, 0x1d4372]));
      }
      if (m.material.name === "Tail") {
        m.material = m.material.clone();
        stops[i] = m.material;
        m.material.emissive.set(0xff1111);
      }
      if (m.material.name === "SignalLeft" || m.material.name === "SignalRight") {
        const side = m.material.name === "SignalLeft" ? "left" : "right";
        m.material = m.material.clone();
        signals[i][side] = m.material;
        m.material.emissiveIntensity = 0;
      }
    });
    scene.add(v);
    return v;
  });
  const npcfx = traffic.map((v, i) => trafficFinish(v, i, software));
  const lastTrafficZ: number[] = traffic.map(() => NaN), lastNpcGeneration:number[]=traffic.map(()=>-1);
  function clearTrafficFX() { lastTrafficZ.fill(NaN);lastNpcGeneration.fill(-1); npcfx.forEach(f => f.reset()); }
  const display = new T.Group();
  scene.add(display, car, driver);
  const street=new StreetRace();
  const streetPose=()=>({x:race.x,z:-race.distance,yaw:race.yaw,speed:race.speed});
  const streetBody=()=>!race.parking&&state==="drive";
  const tryStart=()=>{if(!streetBody())return;
    const p=streetPose();if(street.start(nearestStart(p,activeMap==="city"),p)){
      race.speed=race.lateral=race.rate=0;race.braking=race.handbrake=false;streetContactAt.fill(-1);
    }
  };
  const streetContactAt=[-1,-1];
  const streetView=mountRoadEvents(scene,street,tryStart,()=>street.reset());
  const nearbyTraffic=()=>race instanceof CityRace?race.cityTraffic.filter(a=>a.active).map(a=>({x:a.x,z:a.z,speed:a.speed})):race.traffic.map(a=>({x:a.x,z:a.z-race.distance,speed:a.speed}));
  function stepSprint(step:number){
    if(street.phase==="idle"||!streetBody())return;
    const p=streetPose();street.step(step,p,nearbyTraffic);
    race.points+=street.takeAward();
    if(street.phase!=="racing")return;
    for(const [i,r] of street.rivals.entries()){
      if(r.finish!==Infinity)continue;
      const q=sample(street.course!,r.distance,r.lane);
      if(Math.abs(q.x-p.x)>5||Math.abs(q.z-p.z)>5)continue;
      const contact=carContact(profile.car==="civic"?[.88,2.05,.2,.18]:profile.car,p.x,-p.z,p.yaw,i?"wagon":"sedan",q.x,-q.z,q.yaw);
      if(!contact)continue;
      const along=contact.nx*q.tx-contact.nz*q.tz,side=-contact.nx*q.tz-contact.nz*q.tx;
      r.distance+=along*(contact.depth+.005);r.lane+=side*(contact.depth+.005);
      if(street.time<streetContactAt[i])continue;
      const v1=race.vx*contact.nx+race.forward*contact.nz,v2=r.speed*along,closing=Math.max(0,v1-v2);
      if(closing>1){race.speed-=closing*.42*(Math.sin(p.yaw)*contact.nx+Math.cos(p.yaw)*contact.nz);
        race.lateral-=closing*.42*(Math.cos(p.yaw)*contact.nx-Math.sin(p.yaw)*contact.nz);r.speed=Math.max(0,r.speed+closing*.45*along);
        race.hit("Контакт с соперником",closing,Math.sign(side),Math.abs(along)>.62?"front":"side",undefined,undefined,undefined,"rival:"+i);streetContactAt[i]=street.time+.35;}
    }
  }
  const tracks = skids(scene);
  const carfx = createCarFX({ car, bmw, plates, wheels, sedan, wagon, van, civic, software });
  const walk = parking(scene, driver, car, bmw, look);
  const hinge = car.getObjectByName("bmw-door-hinge");
  const progression = mountProgression(() => applyTuning());
  const headlights=headlampOptics();
  car.add(headlights);
  ground(display, 2.09, 0.4, 1.45, 1.2, 0, 1);
  const contacts=contactShadows(scene,traffic.length+1),cabinLight=cabinExposure(car),mirror=rearView(scene,car);
  const ownContact={root:car,spec:footprint("bmw"),rear:0};
  const fleetContact=traffic.map((root,i)=>({root,spec:footprint(i%7===0?"van":i%3===0?"wagon":"sedan"),rear:.23,head:.82}));
  const contactActors=[ownContact,...fleetContact];
  // Avoid PBR texture lookups on CPU-only WebGL implementations.
  const converted=new WeakMap<T.Material,T.MeshPhongMaterial>();
  function lighten(group: T.Object3D) {
    if (!software)
      return;
    group.traverse((m) => {
      if (!(m instanceof T.Mesh) ||
        !m.material.isMeshStandardMaterial || m.userData.carFx ||
        m.material === shirt ||
        tails.has(m.material) ||
        stops.includes(m.material) ||
        signals.some(signal => signal.left === m.material || signal.right === m.material))
        return;
      const old = m.material;
      const prior=converted.get(old);
      if(prior){m.material=prior;return;}
      const material = new T.MeshPhongMaterial({
        map: old.map,
        color: old.color,
        emissive: old.emissive,
        emissiveMap: old.emissiveMap,
        vertexColors: old.vertexColors,
        transparent: old.transparent,
        opacity: old.opacity,
        side: old.side,
        specular: new T.Color(0x42464c).multiplyScalar(1-.8*(old.roughness??.6)),
        shininess: Math.max(4,Math.min(96,2/Math.pow(Math.max(.14,old.roughness??.5),2)-2)),
        alphaTest:old.alphaTest, depthWrite:old.depthWrite, depthTest:old.depthTest,
        emissiveIntensity:old.emissiveIntensity, blending:old.blending,
      });
      material.name=old.name;converted.set(old,material);m.material=material;
    });
  }
  lighten(scene);
  probes.collect(car);traffic.forEach(probes.collect);mirror.collect(car);
  cameraResponse(scene);
  // The road by itself has different lights than the full scene with the car.
  // Prime the player/traffic draw lists too: no GL uploads on the highway gate.
  function warmActors(ready: Awaited<ReturnType<typeof prepareWorld>>) {
    const target = new T.WebGLRenderTarget(32, 24, { stencilBuffer: false });
    const dest = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), lod = renderer.getActiveMipmapLevel();
    const cam = new T.PerspectiveCamera(62, 1.3, .08, 120);
    cam.position.set(2, 2, 8);
    cam.lookAt(1, 1, -12);
    const fog = scene.fog, env = scene.environmentIntensity;
    const exterior = outside.visible, show = studio.visible, lights = headlights.visible;
    try {
      studio.visible = false;
      probes.select(false); // Prime the outdoor hardware probe before leaving the lobby.
      outside.visible = true;
      headlights.visible = true;
      for (let i = 0; i < traffic.length; i++) {
        traffic[i].visible = i < 7;
        traffic[i].position.set((i % 3 - 1) * 3, 0, -5 - i * 4);
      }
      ready.update(true, 0, 0, 0, 2, 0, true);
      scene.fog = outside.fog;
      scene.environmentIntensity = outside.environmentIntensity;
      // Canvas and offscreen targets can use different output shader variants.
      renderer.setRenderTarget(null);
      renderer.compile(car,cam,scene);
      renderer.compile(traffic[0],cam,scene);
      renderer.compile(driver,cam,scene);
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
    }
    finally {
      renderer.setRenderTarget(dest, face, lod);
      target.dispose();
      ready.update(false, 0, 0, 0, 2, 0, false);
      traffic.forEach(v => v.visible = false);
      scene.fog = fog;
      scene.environmentIntensity = env;
      studio.visible = show;
      probes.select(show);
      outside.visible = exterior;
      headlights.visible = lights;

    }
  }
  const preparations:Partial<Record<MapMode,Promise<void>>>={};
  let queue:Promise<void>=Promise.resolve();
  const failures=new Set<MapMode>();
  const isPrepared=(mode:MapMode)=>mode==="city"?!!cityWorld:!!highwayWorld;
  function updateStart(){
    const start=$("start") as HTMLButtonElement;
    start.disabled=launchingCity||(!isPrepared(requestedMap)&&!failures.has(requestedMap));
    start.textContent=launchingCity?"Готовим точку старта…":failures.has(requestedMap)?"Повторить загрузку":isPrepared(requestedMap)?
      (requestedMap==="city"?"Выехать в город":"На парковку"):"Загрузка…";
  }
  function selectMap(mode:MapMode){
    requestedMap=mode;profile.map=mode;save();
    document.querySelectorAll<HTMLButtonElement>("[data-map-mode]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.mapMode===mode)));
    $("map-mode-hint").textContent=mode==="city"?"Свободная езда · город по мотивам Москвы":"Кольцевая трасса";
    $("map-mode-hint").hidden=mode==="city";
    $("city-departure").hidden=mode!=="city";
    dirty=true;updateStart();
  }
  document.querySelectorAll<HTMLButtonElement>("[data-map-mode]").forEach(b=>b.onclick=()=>{
    if(state!=="menu")return;selectMap(b.dataset.mapMode==="city"?"city":"highway");
    void prepare(requestedMap);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-city-departure]").forEach(b=>b.onclick=()=>{
    if(state!=="menu"||requestedMap!=="city")return;
    cityDeparture=b.dataset.cityDeparture==="rassvet-office"?"rassvet-office":b.dataset.cityDeparture==="univermag"?"univermag":"mkad";
    document.querySelectorAll<HTMLButtonElement>("[data-city-departure]").forEach(q=>q.setAttribute("aria-pressed",String(q.dataset.cityDeparture===cityDeparture)));
  });
  selectMap(requestedMap);
  function warmCityActors(ready:Awaited<ReturnType<typeof prepareCityWorld>>){
    // Prime the vehicle and driver with the city's own light count only once.
    const saved={studio:studio.visible,highway:outside.visible,city:cityOutside.visible,
      fog:scene.fog,light:headlights.visible};
    try{
      studio.visible=false;probes.select(false);outside.visible=false;cityOutside.visible=true;
      headlights.visible=true;scene.fog=cityOutside.fog;
      renderer.compile(car,camera,scene);renderer.compile(driver,camera,scene);renderer.compile(traffic[0],camera,scene);
    }finally{
      studio.visible=saved.studio;probes.select(saved.studio);outside.visible=saved.highway;cityOutside.visible=saved.city;
      scene.fog=saved.fog;headlights.visible=saved.light;
    }
  }
  function prepare(mode:MapMode=requestedMap){
    if(!preparations[mode]){
      const task=queue.then(async()=>{
        if(mode==="highway"){
          const ready=await prepareWorld(outside,kit,software);
          lighten(outside);cameraResponse(outside);mirror.world(outside);await ready.prewarm(renderer,camera);
          await new Promise<void>(r=>requestAnimationFrame(()=>r()));warmActors(ready);
          highwayWorld=ready;
        }else{
          const landmark=await load("univermag-kostroma-night-batched");
          const ready=await prepareCityWorld(cityOutside,kit,landmark,software);
          lighten(cityOutside);cameraResponse(cityOutside);mirror.world(cityOutside);await ready.prewarm(renderer,camera);
          await new Promise<void>(r=>requestAnimationFrame(()=>r()));warmCityActors(ready);
          cityWorld=ready;
        }
        dirty=true;
      }).catch(e=>{console.error("World preparation",e);failures.add(mode)}).finally(updateStart);
      preparations[mode]=task;queue=task;
    }
    return preparations[mode]!;
  }
  const baseTune: Record<string, readonly [
    number,
    number,
    number
  ]> = {
    bmw: [1, 1, 1], sedan: [.94, 1.05, 1.02], wagon: [.98, .96, 1.04], van: [.80, .92, 1.07], civic: [.88, 1.08, 1.02]
  };
  const handlingProfiles: Record<CarId, {response:number; drift:number; steer:number}> = {
    bmw: {response:1, drift:1, steer:1},
    sedan: {response:1.12, drift:.94, steer:1.02},
    wagon: {response:.92, drift:.90, steer:.97},
    van: {response:.82, drift:.78, steer:.91},
    civic: {response:1.25, drift:1.15, steer:1.10},
  };
  function applyTuning() {
    race.setCarModel(profile.car, profile.car === "civic" ? {halfWidth:.88,halfLength:2.05} : undefined);
    const t = progression.getTune(), base = baseTune[profile.car] ?? [1, 1, 1];
    race.setTuning({ power: t.engine * base[0], grip: t.handling * base[1], brakes: t.brakes * base[2], ...handlingProfiles[profile.car] });
  }
  const defaults: Record<string, string> = { bmw: "#2858ad", sedan: "#8e1e38", wagon: "#c3cbd4", van: "#344238", civic: "#344238" };
  const paintInput = $("paint-picker") as HTMLInputElement;
  function paint(color: string, persist = true) {
    if (!/^#[0-9a-f]{6}$/i.test(color))
      return;
    color = color.toLowerCase();
    carfx.paint(color);
    paintInput.value = color;
    document.querySelectorAll<HTMLElement>("[data-paint]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.paint === color)));
    if (persist) {
      profile.paints[profile.car] = color;
      save();
    }
    dirty = true;
  }
  function selectCar(id: CarId) {
    const idx = CAR_CATALOG.findIndex(c => c.id === id), spec = CAR_CATALOG[Math.max(0, idx)];
    profile.car = spec.id;
    carfx.select(spec.id);
    headlights.position.z = spec.id === "civic" ? -.25 : 0;
    ownContact.spec=footprint(spec.id);
    if (hinge)
      hinge.visible = spec.id === "bmw";
    paint(profile.paints[spec.id] || defaults[spec.id] || "#2858ad", false);
    progression.selectCar(spec.id, spec.name);
    applyTuning();
    $("garage-name").textContent = spec.name;
    $("garage-spec").textContent = spec.subtitle;
    $("garage-index").textContent = String(idx + 1).padStart(2, "0") + " / " + String(CAR_CATALOG.length).padStart(2, "0");
    dirty = true;
    save();
  }
  function cycle(d: number) {
    const idx = CAR_CATALOG.findIndex(c => c.id === profile.car);
    selectCar(CAR_CATALOG[(idx + d + CAR_CATALOG.length) % CAR_CATALOG.length].id);
  }
  $("car-prev").onclick = () => cycle(-1);
  $("car-next").onclick = () => cycle(1);
  document.querySelectorAll<HTMLButtonElement>("[data-paint]").forEach(b => b.onclick = () => paint(b.dataset.paint!));
  paintInput.oninput = () => paint(paintInput.value);
  $("workshop").onclick = $("paused-workshop").onclick = () => { keys.clear(); progression.open(); };
  selectCar(profile.car);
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
    if(online.online){online.show();return;}
    profile.name = pick(names.filter((n) => n !== profile.name));
    ui();
  };
  $("style").onclick = () => {
    profile.shirt = pick(colors.filter((c) => c !== profile.shirt));
    ui();
  };
  $("sound").onclick = () => {
    profile.mute = !profile.mute;
    if (!profile.mute)
      engine.start();
    ui();
  };
  ui();
  const budget=makeBudget(software);
  function resize() {
    dirty = true;
    camera.aspect = innerWidth / innerHeight;
    renderer.setPixelRatio(budget.pixelRatio(innerWidth,innerHeight,devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
    if (state === "menu") {
      car.position.set(-0.56, 0, 0);
      car.rotation.set(0, Math.PI + 0.95, 0);
      driver.position.set(2.09, 0, 0.4);
      driver.rotation.y = -0.32;
    }
    camera.updateProjectionMatrix();
  }
  // Integrate to the input edge; short taps must not vanish between paint frames.
  let simulatedAt = performance.now(), simSeconds = 0, lastSave = 0;
  function advance(time: number) {
    if (state !== "drive" || time <= simulatedAt)
      return;
    let left = Math.min(.14, (time - simulatedAt) / 1000);
    simulatedAt = time;
    while (left > 1e-8) {
      const step = Math.min(left, 1 / 120);
      if(street.locked)race.stepParkedTraffic(step);else race.step(step, keys);
      stepSprint(step);
      simSeconds += step;
      left -= step;
    }
    drainRaceEvents(true);
  }
  function drainRaceEvents(driving:boolean) {
    for (const e of race.drainEvents()) {
      if (e.type === "pass") {
        if(driving)progression.event("pass", e.close ? 1 : .25, simSeconds);
      } else if (e.type === "drift") {
        if(driving)progression.event("drift", Math.min(1, Math.abs(e.angle) / .75), simSeconds);
      } else {
        progression.event("crash", e.severity, simSeconds);
        carfx.impact(e.side, e.severity, e.zone);
        if (e.trafficIndex !== undefined) {
          npcfx[e.trafficIndex]?.impact(e.trafficSide ?? 0, e.severity, e.trafficZone ?? "front");
        }
      }
    }
  }
  let pausedFrom: "drive" | "foot" | "mobility" = "drive", photoFrom: "drive" | "walk" | "foot" = "drive", freezeTime = 0, frozenCockpit = false;
  function syncMode() {
    document.body.dataset.state = state;
    studio.visible = state === "menu";
    probes.select(studio.visible);
    outside.visible = !studio.visible && activeMap==="highway";
    cityOutside.visible = !studio.visible && activeMap==="city";
    display.visible = studio.visible;
    scene.fog = studio.visible ? null : liveOutside().fog;
    simulatedAt = performance.now();
    keys.clear();
    dirty = true;
    if (state !== "drive")
      engine.update(0, false, false);
    controls.modeChanged();
    mobilityUI.sync();
    if(state==="menu")maps.update(null);
  }
  function syncCarPose() {
    const yaw = race.yaw, cz = activeMap==="city"?citySceneDistance-race.distance:(race.parking?-race.distance:0);
      car.rotation.set(race.pitch, Math.PI - yaw, race.roll, "YXZ");
      car.position.set(race.x, 0, cz);
      wheels.forEach(w => { const front = w.position.z > 0; w.rotation.set(race.wheels[(front ? 0 : 2) + (w.position.x > 0 ? 0 : 1)], front ? -race.steering : 0, 0, "YXZ"); });
  }
  function syncTrafficPose(dt:number, now:number) {
    if(race instanceof CityRace&&activeMap==="city"){
      const focus=state==="mobility"&&ride?ride.point:state==="foot"?walk.worldPoint:race.worldPoint;
      traffic.forEach((v,i)=>{
        const other=race instanceof CityRace?race.cityTraffic[i]:undefined;
        if(!other?.active){v.visible=false;return;}
        if(lastNpcGeneration[i]!==other.generation){lastNpcGeneration[i]=other.generation;npcfx[i].reset();}
        const z=other.z+citySceneDistance;
        v.visible=Math.abs(z)<260&&Math.abs(other.x-focus.x)<260;
        npcfx[i].update(dt,true,other.speed);
        if(!v.visible)return;
        v.position.set(other.x,0,z);v.rotation.y=Math.PI-other.yaw;
        if(stops[i])stops[i].emissiveIntensity=other.brake?TRAFFIC_LAMPS.stop:TRAFFIC_LAMPS.tail;
        const blink=now%710<350;
        if(signals[i].left)signals[i].left!.emissiveIntensity=blink&&other.indicator===-1?TRAFFIC_LAMPS.turn:0;
        if(signals[i].right)signals[i].right!.emissiveIntensity=blink&&other.indicator===1?TRAFFIC_LAMPS.turn:0;
      });
      return;
    }
    traffic.forEach((v,i)=>{
      const other=race.traffic[i];if(!other){v.visible=false;return;}
      if(Math.abs(other.z-lastTrafficZ[i])>90)npcfx[i].reset();
      lastTrafficZ[i]=other.z;npcfx[i].update(dt,!race.parking,other.speed);
      v.visible=!race.parking&&other.z> -215&&other.z<80;if(!v.visible)return;
      v.rotation.y=Math.PI-(other.heading??Math.atan2(other.vx??0,Math.max(5,other.speed)));
      if(stops[i])stops[i].emissiveIntensity=other.brake?TRAFFIC_LAMPS.stop:TRAFFIC_LAMPS.tail;
      const blink=now%710<350;
      if(signals[i].left)signals[i].left!.emissiveIntensity=blink&&other.indicator===-1?TRAFFIC_LAMPS.turn:0;
      if(signals[i].right)signals[i].right!.emissiveIntensity=blink&&other.indicator===1?TRAFFIC_LAMPS.turn:0;
      v.position.set(other.x,0,other.z);
    });
  }
  function change(next: Mode, at = performance.now()) {
    const prev = state;
    if (prev === "drive"){advance(at);if(activeMap==="city")citySceneDistance=race.distance;}
    if (prev === "mobility"){advanceMobility(at);ride?.cancelManual();}
    if (next === "paused" || next === "photo") {
      freezeTime = at;
      frozenCockpit = prev==="drive" && view===2 && !keys.has("KeyQ");
      if(prev==="drive"){syncCarPose();syncTrafficPose(0,at);}
    }
    if(next==="menu"||next==="walk"||next==="foot"||next==="mobility")street.reset();
    state = next;
    syncMode();
    if (prev === "photo" || state === "photo")
      return; // photograph the exact scene, including pedestrian and door pose
    const restoring = prev === "paused";
    if (state === "paused") {
      $("result").textContent = race.points + " очков  ·  " + ((race instanceof CityRace?race.travelled:race.distance)/1000).toFixed(2) + " км";
      save();
      return;
    }
    if (!restoring) {
      look.reset();
      driverView.reset();
    }
    camera.clearViewOffset();
    car.visible = true;
    if (state === "menu") {
      clearRide();mobilityUI.setActive(null);maps.setDestination(null);
      walk.hide();
      driver.visible = true;
      traffic.forEach(v => v.visible = false);
      tracks(race, false);
      carfx.reset();
      save();
      car.position.set(-.56, 0, 0);
      car.rotation.set(0, Math.PI + .95, 0);
      driver.position.set(2.09, 0, .4);
      driver.rotation.y = -.32;
    }
    else if (state === "walk" && !restoring) {
      walk.reset();
      driverView.reset();
      traffic.forEach(v => v.visible = false);
    }
    else if (state === "drive") {
      if(activeMap==="city"){citySceneDistance=race.distance;syncCarPose();if(race instanceof CityRace)race.setTrafficFocus(null);}
      walk.hide();
      if(rideVisual)rideVisual.root.visible=false;
      if (!profile.mute)
        engine.start();
    }else if(state==="mobility"){
      walk.hide();if(rideVisual)rideVisual.root.visible=true;
    }
  }
  function pause() {
    if (state === "walk") {
      change("menu");
      return;
    }
    if (state === "drive" || state === "foot" || state === "mobility") {
      pausedFrom = state;
      change("paused");
    }
    else if (state === "paused")
      change(pausedFrom);
  }
  const controls = interactions(look, {
    getMode: () => state,
    exitCar: () => {
      if (state !== "drive")
        return false;
      const at = performance.now();
      advance(at);
      if (race.magnitude > .55)
        return false;
      race.speed = race.lateral = race.rate = 0;
      race.braking = race.handbrake = false;
      car.position.set(race.x, 0, race.parking ? -race.distance : 0);
      car.rotation.set(race.pitch, Math.PI - race.yaw, race.roll, "YXZ");
      change("foot", at);
      if(activeMap==="city"){
        tracks(race,false);
        if(!walk.exitCity(citySceneDistance,cityWalkContext)){change("drive");return false;}
      } else walk.exit(race.distance, race.parking ? undefined : nearestCafe(race.distance));
      return true;
    },
    togglePhoto: () => {
      if (state === "photo") {
        controls.endPhoto();
        driverView.reset();
        change(photoFrom);
        return;
      }
      if (state !== "drive" && state !== "foot" && state !== "walk")
        return;
      photoFrom = state;
      if(state==="drive"){ advance(performance.now());syncCarPose(); }
      controls.beginPhoto(camera, state === "foot" ? driver.position : car.position);
      change("photo");
    },
    snapshot: () => {
      // Render one native-detail exposure, even if Auto dropped resolution.
      // Copy before restoring the draw buffer; keep camera and physics frozen.
      const prior=renderer.getPixelRatio(),photo=budget.pixelRatio(innerWidth,innerHeight,devicePixelRatio,true);
      try {
        if(prior!==photo)renderer.setPixelRatio(photo);
        renderer.render(scene,camera);
        const dst=document.createElement("canvas");dst.width=renderer.domElement.width;dst.height=renderer.domElement.height;
        dst.getContext("2d")!.drawImage(renderer.domElement,0,0);return dst;
      } finally {if(prior!==photo)renderer.setPixelRatio(prior);dirty=true;}
    },
    dirty: () => { dirty = true; }
  });
  mountBudget(budget,resize);
  let mapPaused=false;
  const maps=mountCityMapUI({
    getMode:()=>cityActive()?"city":"highway",
    onOpenChange(open){
      if(open){
        keys.clear();
        if(state==="drive"||state==="foot"||state==="mobility"){
          mapPaused=true;pausedFrom=state;change("paused");
        }
      }else if(mapPaused){
        mapPaused=false;
        if(state==="paused"&&cityActive())change(pausedFrom);
      }
    },
    onDestinationChange:()=>{dirty=true;}
  });
  function avoidsTraffic(from:CityPoint,to:CityPoint,radius:number){
    if(!(race instanceof CityRace))return false;
    const parked:MobilityObstacle={...race.worldPoint,yaw:race.yaw,
      halfWidth:profile.car==="civic"?.88:profile.car==="van"?.99:.95,
      halfLength:profile.car==="civic"?2.05:profile.car==="bmw"?2.36:2.30};
    if(!mobilityAvoidsVehicle(from,to,radius,parked))return false;
    // Only close moving NPCs matter; their positions remain graph-derived.
    for(const npc of race.cityTraffic){
      if(!npc.active||Math.abs(npc.x-from.x)>8||Math.abs(npc.z-from.z)>8)continue;
      if(!mobilityAvoidsVehicle(from,to,radius,{...npc,halfWidth:npc.id%7===0?.99:.94,halfLength:2.30}))return false;
    }
    return true;
  }
  const canMobilityMove=(from:CityPoint,to:CityPoint,radius:number)=>
    canRideCity(from,to,radius)&&walkableCityExterior(from,radius)&&walkableCityExterior(to,radius)&&avoidsTraffic(from,to,radius);
  function advanceMobility(time:number){
    if(state!=="mobility"||!ride||time<=simulatedAt)return;
    const delta=Math.min(.14,(time-simulatedAt)/1000);simulatedAt=time;
    for(let left=delta;left>1e-8;left-=1/120)ride.step(Math.min(left,1/120),keys,canMobilityMove);
  }
  const mobilityUI=mountMobilityUI({
    getMode:()=>cityActive()?"city":"highway",
    canSelect:()=>cityActive()&&state==="foot"&&walk.officeLevel===0,
    onSelect(id:MobilityId){
      if(!cityActive()||state!=="foot")return false;
      const at=walk.worldPoint,radius=MOBILITY_SPECS[id].radius,local=localCityWalkContext(cityWalkContext,at,3);
      const p=findMobilityMountPoint(at,candidate=>canMobilityMove(candidate,candidate,radius),
        (from,to)=>cityFootStepClear(from,to,local)&&avoidsTraffic(from,to,.24));
      if(!p)return false;
      clearRide();ride=new MobilityRide(id,{...p,yaw:Math.PI-driver.rotation.y});
      rideVisual=createMobilityVisual(id);scene.add(rideVisual.root);
      citySceneDistance=-p.z;syncCarPose();
      rideVisual.update(ride.pose(),{x:0,z:-citySceneDistance});
      change("mobility");return true;
    },
    onDismount(){
      if(state!=="mobility"||!ride||ride.airborne||Math.abs(ride.speed)>.4)return false;
      const pose=ride.pose();
      const candidates=[findCityDismount(pose,.28,ride.spec.radius+.38,-1),findCityDismount(pose,.28,ride.spec.radius+.38,1)];
      const p=candidates.find(p=>p&&avoidsTraffic(p,p,.25));
      if(!p||!walk.spawnCityAt(citySceneDistance,cityWalkContext,p,pose.yaw))return false;
      clearRide();change("foot");return true;
    },
    // Opening consumes old foot controls; selecting a ride synchronously
    // switches mode and clears them again. A dialog's native close event
    // is queued: W/J may already belong to the newly mounted ride.
    onOpenChange(open){if(open)keys.clear();dirty=true;},
    onInput(code,down){
      if(state==="mobility"){advanceMobility(performance.now());if(down)keys.add(code);else keys.delete(code);}
      else keys.delete(code);
    }
  });
  const speedfx = mountSpeedFX();
  const infotainment = mountInfotainment({
    pauseRide: () => {
      if (state !== "drive" || view !== 2 || keys.has("KeyQ") || progression.isOpen) return false;
      pausedFrom = "drive";
      change("paused");
      return true;
    },
    resumeRide: () => { if (state === "paused" && pausedFrom === "drive") change("drive"); },
    dirty: () => { dirty = true; }
  });
  function localNetPose():DrivePose|null {
    if(!online.online||state==="menu"||state==="walk"||race.parking)return null;
    const mode=state==="paused"?pausedFrom:state==="photo"?photoFrom:state;
    if(mode==="walk")return null;
    if(mode==="foot"){
      const at=activeMap==="city"?walk.worldPoint:{x:driver.position.x,z:driver.position.z-race.distance};
      return {world:activeMap,vehicle:"foot",color:profile.shirt,x:at.x,y:(activeMap==="city"?walk.officeLevel*5:0)+driver.position.y,z:at.z,yaw:Math.PI-driver.rotation.y,speed:0};
    }
    if(mode==="mobility"&&ride)return {world:activeMap,vehicle:ride.id==="gyro"?"hoverboard":ride.id==="chair"?"wheelchair":"scooter",color:profile.shirt,
      x:ride.x,y:ride.jumpY,z:ride.z,yaw:ride.yaw,speed:mode===state?ride.speed:0};
    return {world:activeMap,vehicle:profile.car,color:profile.paints[profile.car]??defaults[profile.car],x:race.x,y:0,z:-race.distance,yaw:race.yaw,speed:state==="drive"?race.speed:0};
  }
  online.attach(localNetPose,(nick,connected)=>{
    if(nick){profile.name=nick;ui();}
    // New online players meet on the same city arrival road, not in
    // private garage instances. Either route is still available in the menu.
    if(connected&&state==="menu"){selectMap("city");void prepare("city");}
  });
  function newRun(cityRun?:CityRace) {
    street.reset();
    activeMap=requestedMap;
    race=activeMap==="city"?(cityRun??cityDepartureRun(cityDeparture)):new Race();
    if(activeMap==="highway")race.reset(true);
    citySceneDistance=activeMap==="city"?race.distance:0;
    progression.resetRun();
    applyTuning();
    carfx.reset();
    clearTrafficFX();
    simSeconds = 0;
    view = 0;
    $("cam").title = "Камера: Низкая сзади (C)";
    maps.setDestination(null);
    change(activeMap==="city"?"drive":"walk");
    if(activeMap==="city")syncCarPose();
  }
  $("start").onclick=async()=>{
    if(online.modal||launchingCity||state!=="menu")return;
    const target=requestedMap,departure=cityDeparture;
    if(failures.has(target)){location.reload();return;}
    await prepare(target);
    if(launchingCity||state!=="menu"||requestedMap!==target||!isPrepared(target))return;
    if(target==="city"){
      if(cityDeparture!==departure)return;
      const chosen=cityDepartureRun(departure,online.online?online.net.slot:0);
      // The city is streamed, not a loaded-at-once map. Prep all nearby
      // chunks and shaders while still in the garage before revealing a new
      // district. Neither the old vehicle pose nor saved profile is changed.
      if(departure!=="mkad"||stagedDeparture!==departure){
        launchingCity=true;updateStart();
        try{
          await new Promise<void>(r=>requestAnimationFrame(()=>r()));
          await cityWorld!.prewarm(renderer,camera,chosen);
          stagedDeparture=departure;
        }catch(e){console.error("City departure preparation",e);failures.add(target);return;}
        finally{launchingCity=false;updateStart();}
      }
      if(state==="menu"&&requestedMap===target&&cityDeparture===departure)newRun(chosen);
    }else newRun();
  };
  $("hold").onclick = pause;
  $("resume").onclick = pause;
  $("back").onclick = () => change("menu");
  const camNames = ["Низкая сзади", "Высокая сзади", "Из салона"];
  $("cam").onclick = () => { view = (view + 1) % 3; look.reset(); driverView.reset(); $("cam").title = "Камера: " + camNames[view] + " (C)"; dirty = true; };
  $("cam").title = "Камера: " + camNames[view] + " (C)";
  $("enter").onclick = () => walk.enter();
  window.addEventListener("resize", resize);
  window.addEventListener("blur", () => {
    ride?.cancelManual();keys.clear();
    if (state === "drive")
      pause();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) {
    ride?.cancelManual();keys.clear();
    if (state === "drive")
      pause();
    save();
  } });
  window.addEventListener("pagehide", save);
  window.addEventListener("keydown", e => {
    if (online.modal) return;
    if (infotainment.isOpen) { infotainment.handleKey(e); return; }
    if(maps.isOpen||mobilityUI.isOpen)return;
    if (e.repeat || progression.isOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey)
      return;
    if (e.code !== "Escape" && (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement))
      return;
    const focused = e.target instanceof HTMLButtonElement && e.target.offsetParent !== null && ["Space", "Enter"].includes(e.code);
    if (focused && (state === "menu" || state === "paused" || state === "photo"))
      return;
    if (infotainment.handleKey(e)) return;
    advance(e.timeStamp);advanceMobility(e.timeStamp);
    if (controls.handleKey(e.code)) {
      e.preventDefault();
      return;
    }
    if(e.code==="KeyT"&&state==="drive"){tryStart();e.preventDefault();return;}
    if(e.code==="Backspace"&&state==="drive"&&street.phase!=="idle"){street.reset();e.preventDefault();return;}
    if (e.code === "KeyR" && state === "drive") {
      street.reset();
      tracks(race, false);
      race.reset();
      progression.resetRun();
      carfx.reset();
      clearTrafficFX();
      applyTuning();
      simSeconds = 0;
      if(activeMap==="city"){citySceneDistance=race.distance;syncCarPose();}
      driverView.reset();
      look.reset();
      return;
    }
    if (["Space", "Enter", "ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"].includes(e.code))
      e.preventDefault();
    if (e.code === "KeyV") {
      look.reset();
      dirty = true;
    }
    if (e.code === "Escape") {
      pause();
      return;
    }
    if (e.code === "KeyC" && state === "drive")
      $("cam").click();
    if (e.code === "KeyM")
      $("sound").click();
    if (e.code === "Enter" && state === "menu")
      $("start").click();
    if(state==="foot"&&!e.repeat&&/^(Digit|Numpad)[123]$/.test(e.code))walk.officeLiftTo(Number(e.code.at(-1))-1);
    if ((state === "walk" || state === "foot") && e.code === "KeyE")
      walk.enter();
    if (state === "menu" && ["KeyW", "KeyS", "KeyA", "KeyD"].includes(e.code))
      $("start").click();
    if (state === "drive" || state === "walk" || state === "foot" || state === "photo" || state==="mobility")
      keys.add(e.code);
  });
  window.addEventListener("keyup", e => { advance(e.timeStamp);advanceMobility(e.timeStamp); keys.delete(e.code); });
  document.querySelectorAll<HTMLButtonElement>("[data-key]").forEach(btn => {
    btn.onpointerdown = e => { advance(e.timeStamp); btn.setPointerCapture(e.pointerId); keys.add(btn.dataset.key!); };
    btn.onlostpointercapture = e => { advance(e.timeStamp); keys.delete(btn.dataset.key!); };
  });
  resize();
  change("menu");
  let last = performance.now(), warmQueued = false;
  function frame(now: number) {
    const frameSeconds=(now-last)/1000;
    const dt = Math.max(0, Math.min(.1,frameSeconds));
    last = now;
    if ((state === "menu" || state === "paused") && !dirty) {
      requestAnimationFrame(frame);
      return;
    }
    if (state !== "photo" && state !== "paused")
      look.update(dt, keys, (state === "drive" && race.magnitude > 1)||(state==="mobility"&&!!ride&&Math.abs(ride.speed)>1));
    else if (state === "photo") look.update(dt,keys,false);
    if (state === "menu") {
      const wide = camera.aspect > 1.3 && innerWidth > 760;
      camera.fov = 33;
      const d = Math.max(6.6, (wide ? 16.8 : 11.2) / camera.aspect) * look.zoom;
      camera.position.set(-Math.sin(look.yaw) * d, .88 + Math.max(.035, Math.sin(.11 + look.pitch)) * d, Math.cos(look.yaw) * d);
      camera.lookAt(0, .88, 0);
      updateShowroomDecor(camera.position.x,camera.position.z);
      camera.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .144 : 0, wide ? 0 : innerHeight * .05, innerWidth, innerHeight);
      camera.updateProjectionMatrix();
    }
    if (state === "walk" || state === "drive" || state === "foot" || state==="mobility") {
      if (!document.hidden && budget.sample(frameSeconds)) resize();
    }
    if ((state === "walk" || state === "foot")&&!mobilityUI.isOpen && walk.update(dt, keys, camera))
      change("drive");
    if(state==="foot"&&activeMap==="city"){
      const newDistance=-walk.worldPoint.z,shift=newDistance-citySceneDistance;
      if(Math.abs(shift)>24){walk.rebaseCityScene(newDistance);camera.position.z+=shift;citySceneDistance=newDistance;syncCarPose();}
    }
    if (state === "drive"){
      advance(now);
      if(activeMap==="city")citySceneDistance=race.distance;
    }
    if(state==="mobility"&&ride&&rideVisual){
      advanceMobility(now);
      const pose=ride.pose();citySceneDistance=-pose.z;syncCarPose();
      rideVisual.update(pose,{x:0,z:-citySceneDistance});
      const heading=pose.yaw+look.yaw,dist=Math.max(2.8,Math.min(7,4.6*look.zoom));
      camera.position.set(pose.x-Math.sin(heading)*dist,rideVisual.focusHeight+1.05+Math.max(-.35,look.pitch)*dist*.55+pose.jumpY*.35,pose.z+citySceneDistance+Math.cos(heading)*dist);
      camera.lookAt(pose.x+Math.sin(heading)*1.15,rideVisual.focusHeight+pose.jumpY*.6,pose.z+citySceneDistance-Math.cos(heading)*1.15);
      camera.fov=48+Math.max(0,1-camera.aspect)*30;camera.updateProjectionMatrix();
      mobilityUI.update(pose,ride.drainEvents());
    }
    if ((state === "foot"||state==="mobility") && !race.parking) {
      if(race instanceof CityRace)race.setTrafficFocus(state==="mobility"&&ride?ride.point:walk.worldPoint);
      for (let left = dt; left > 1e-8; left -= 1 / 60)
        race.stepParkedTraffic(Math.min(left, 1 / 60));
      drainRaceEvents(false);
    }
    if (state === "drive" || state === "foot" || state==="mobility") {
      syncTrafficPose(dt,now);
    }
    const rev = engine.update(race.magnitude, keys.has("KeyW") || keys.has("ArrowUp"), state === "drive" && !profile.mute, race.handbrake ? 1 : Math.abs(race.slip) * 2.5);
    const staticFrame = state === "photo" || state === "paused";
    const signalsNow = controls.lights(staticFrame ? freezeTime : now);
    const rearLook = state === "drive" && keys.has("KeyQ");
    const seatedCockpit = state === "drive" && view === 2 && !rearLook;
    if (state === "drive" || state === "menu" || state === "paused")
      $("wallet-amount").textContent = "₿ " + progression.getBalance().toLocaleString("ru-RU");
    carfx.update(state === "photo" || state === "paused" ? 0 : dt, { speed: state === "drive" ? race.speed : 0, steer: race.steering, rev,
      winter: state !== "menu", headlights: signalsNow.headlights,
      indicator: signalsNow.left ? (signalsNow.right ? "hazard" : "left") : (signalsNow.right ? "right" : "off"),
      cockpit: seatedCockpit || (state === "paused" && frozenCockpit), braking: (state === "drive" || staticFrame) && race.braking });
    headlights.visible = state !== "menu" && signalsNow.headlights;
    ownContact.rear=(state==="drive"||staticFrame)&&race.braking?1:signalsNow.headlights?.55:0;
    cabinLight.set(seatedCockpit||(state==="paused"&&frozenCockpit));
    if (state === "drive") {
      const cz = race.parking ? -race.distance : 0;
      syncCarPose();
      const cameraPose = driverView.step(camera, dt, {
        x: race.x, z: cz, yaw: race.yaw, speed: race.speed, lateral: race.lateral,
        parking: race.parking, view, rear: rearLook, height: carfx.selected === "van" ? 2.1 : carfx.selected === "civic" ? 1.34 : 1.57,
        compactHud: innerHeight < 530 && (innerWidth <= 760 || matchMedia("(pointer: coarse)").matches),
        lookYaw: look.yaw, lookPitch: look.pitch, zoom: look.zoom
      });
      if (cameraPose.cockpit) carfx.placeDriverCamera(camera, cameraPose.yaw, cameraPose.pitch, 0);
      camera.updateProjectionMatrix();
      if(race instanceof CityRace){
        const spot=race.arrivedLandmark(),near=race.nearbyLandmark(48),road=projectRoad(race.worldPoint);
        $("place").textContent=race.handbrake?"РУЧНИК":spot?"ПАРКОВКА · "+spot.name:near?"РЯДОМ · "+near.name:road?cityRoad(road.roadId)?.name??"ГОРОД":"ГОРОД";
      }else{
        const cafe=!race.parking?nearestCafe(race.distance):undefined,to=cafe?Math.round(cafe.distance-race.distance):Infinity;
        $("place").textContent=race.handbrake?"РУЧНИК":race.speed<-.1?"ЗАДНИЙ ХОД":race.parking?"ПАРКОВКА  ·  ВЫЕЗД ↑":
          Math.abs(to)<30?"КОФЕМАНИЯ  ·  СЪЕЗД СПРАВА":to>0&&to<220?"КОФЕМАНИЯ  ↗  "+to+" М":"МКАД";
      }
      $("points").textContent = race.points.toLocaleString("ru");
      $("kmh").textContent = String(Math.round(race.magnitude * 3.6)).padStart(3, "0");
      $("combo").textContent = "×" + race.combo;
      const drift=race.driftStatus,score=$("score").dataset;
      score.driftState=drift.state;
      score.driftAngle=drift.angle.toFixed(1);
      score.driftSlip=drift.slip.toFixed(1);
      score.driftDistance=drift.distance.toFixed(1);
      score.driftSegments=String(drift.segments);
      // One existing line below the scoreboard: collisions & passes stay
      // visible and no effect covers the centre of the road.
      $("event").textContent=race.timer>0?race.message:drift.label;
      $("rpm").style.width = rev * 100 + "%";
      if (race.points > profile.best) {
        profile.best = race.points;
        $("record").textContent = profile.best.toLocaleString("ru");
        if (now - lastSave > 2000) {
          save();
          lastSave = now;
        }
      }
      tracks(race, true);
    }
    if (state === "photo")
      controls.framePhoto(camera, dt, keys);
    const world=liveWorld();
    if(state!=="menu"&&world){
      const frozen=state==="paused"||state==="photo";
      if(race instanceof CityRace&&activeMap==="city"){
        const onFoot=state==="foot"||(state==="paused"&&pausedFrom==="foot")||(state==="photo"&&photoFrom==="foot");
        const riding=!!ride&&(state==="mobility"||(state==="paused"&&pausedFrom==="mobility"));
        const point=riding?ride!.point:onFoot?walk.worldPoint:race.worldPoint;
        const yaw=riding?ride!.yaw:onFoot?Math.PI-driver.rotation.y:race.yaw;
        cityWorld!.update(true,citySceneDistance,frozen?0:dt,state==="drive"?race.magnitude:riding?Math.abs(ride!.speed):0,point.x,yaw,headlights.visible,race);
        cityWorld!.officeFrame(point,onFoot?walk.officeLevel:null,onFoot&&walk.officeLiftClosing,frozen?0:dt);
        maps.update({...point,yaw,mode:state,speed:riding?ride!.speed:state==="drive"?race.speed:0});
      }else{
        world.update(!race.parking,race.distance,frozen?0:dt,state==="drive"?race.magnitude:0,race.x,race.yaw,headlights.visible);
        maps.update(null);
      }
      scene.fog=liveOutside().fog;
      const outsideProbe=liveOutside().environmentIntensity;
      scene.environmentIntensity=Math.min(.90,.20+outsideProbe*.92);
    }else {scene.environmentIntensity=1;maps.update(null);}
    remoteView.draw(now,localNetPose(),activeMap==="city"?citySceneDistance:race.distance,camera);
    streetView.sync(streetPose(),activeMap==="city",activeMap==="city"?citySceneDistance:race.distance,state!=="menu"&&!race.parking,state==="drive");
    mobilityUI.sync();
    speedfx.update({
      mode:state, speed:Math.max(0,race instanceof CityRace?race.speed:race.forward), slip:race.slip, dt,
      parking:race.parking, cockpit:seatedCockpit, rearLook
    });
    infotainment.frame(camera, car, carfx.selected, seatedCockpit);
    for(let i=0;i<fleetContact.length;i++)fleetContact[i].rear=stops[i]?.emissiveIntensity>(TRAFFIC_LAMPS.tail+TRAFFIC_LAMPS.stop)*.5?.77:.22;
    contacts.update(contactActors,state==="menu"?studio:liveOutside(),camera,state==="menu");
    // The local rearview takes one bounded pass four times a second only
    // when the user explicitly selects Clear and sits in a native cabin.
    mirror.update(renderer,budget.mode==="clear"&&(seatedCockpit||(state==="paused"&&frozenCockpit))&&
      (carfx.selected==="bmw"||carfx.selected==="civic"),now);
    renderer.render(scene, camera);
    dirty = false;
    if (!warmQueued) {
      warmQueued = true;
      // Yield a paint before building or compiling outside; never compile on the exit gate.
      requestAnimationFrame(() => { setTimeout(() => void prepare(), 0); });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
init().catch(e => {
  console.error(e);
  $("start").textContent = "Ошибка загрузки · обновить";
  $("start").removeAttribute("disabled");
  $("start").onclick = () => location.reload();
});
