import {FLOOR_NAMES,officeLocal,officeInside,officeLift,officeZone} from "./office-layout.ts";
import type { Look } from "./look";
import * as T from "three";
import { clamp } from "./vehicle.ts";
import { ground } from "./world";
import { type CityWalkContext, type FootPoint, localCityWalkContext, toAbsolute, toScene, cityFootClear, cityFootStepClear, cityCameraClear, currentCityCafe, nearestCityCafe, cityCoffeeReach } from "./city-walk.ts";

// Shared footprint coordinates from the procedural road. Stops are expressed in
// absolute route metres; scene Z stays relative to the player's parked vehicle.
export type WalkCafe = { id: number; distance: number; bayX: number; doorX: number; counterX: number };

function walkableCafe(x: number, z: number, cafe?: WalkCafe, distance = 0) {
  if (!cafe) return true;
  const dz = Math.abs(z - (distance - cafe.distance));
  // Enforce solid walls even when approaching the building from behind.
  if (x < cafe.doorX - 0.25 || x > cafe.doorX + 7.65 || dz > 3.95) return true;
  if (x > cafe.doorX + 6.73 || dz > 3.33) return false;
  if (x < cafe.doorX + 0.30 && dz > 1.04) return false;
  return !(x > cafe.counterX - 0.7 && dz < 2.35);
}

// Car geometry faces local +Z. The driver door is on its local +X side.
export function parking(
  scene: T.Scene,
  driver: T.Group,
  car: T.Group,
  bmw: T.Group,
  look: Look,
) {
  const hinge = new T.Group();
  hinge.name = "bmw-door-hinge";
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
  const door = new T.Vector3(), stepIn = new T.Vector3(), seat = new T.Vector3();
  const action = document.getElementById("enter") as HTMLButtonElement;
  let roadside = false, routeDistance = 0, cafe: WalkCafe | undefined;
  let city: CityWalkContext | undefined, cityAnchor: FootPoint | undefined, entrySide = 1;
  let officeFloor=0,atOfficeLift=false,liftTimer=0,liftTarget=0;
  let byCoffee = false, sipping = 0, hot = 0;
  // A takeaway cup only drawn on foot after a visit; simple geometry also works
  // with software WebGL and requires no extra asset/download.
  const cup = new T.Group();
  const cupM = new T.MeshBasicMaterial({ color: 0xdf9c68 });
  const lidM = new T.MeshBasicMaterial({ color: 0xfcf2dd });
  cup.add(new T.Mesh(new T.CylinderGeometry(0.056, 0.040, 0.124, 10), cupM));
  const lid = new T.Mesh(new T.CylinderGeometry(0.059, 0.058, 0.012, 10), lidM);
  lid.position.y = 0.070;
  cup.add(lid);
  scene.add(cup);
  cup.visible = false;

  // Horizontal rotation only: body roll/pitch on the shoulder should not tilt the pedestrian.
  function atCar(lx: number, lz: number, target: T.Vector3) {
    const yaw = car.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    return target.set(car.position.x + lx * c + lz * s, 0, car.position.z - lx * s + lz * c);
  }
  function locateDoor(side=1) {
    entrySide=side;
    atCar(1.47*side, 0.02, door);
    atCar(1.78*side, -0.41, stepIn);
    atCar(0.38, 0.09, seat);
  }
  function overlapsCar(x: number, z: number, pad: number) {
    const xx = x - car.position.x, zz = z - car.position.z, yaw = car.rotation.y;
    return Math.abs(xx * Math.cos(yaw) - zz * Math.sin(yaw)) < 1.01 + pad
      && Math.abs(xx * Math.sin(yaw) + zz * Math.cos(yaw)) < 2.40 + pad;
  }
  function resetWalk() {
    officeFloor=liftTarget=0;atOfficeLift=false;liftTimer=0;if(city)city={...city,officeFloor:0};
    velocity.set(0, 0);
    lift = phase = entry = stride.value = bend.value = phaseAngle.value = hinge.rotation.y = 0;
    near = byCoffee = false;
    cup.visible = false;
    hot = sipping = 0;
    driver.visible = shadow.visible = true;
    locateDoor();
  }
  function exit(distance: number, stop?: WalkCafe) {
    city=cityAnchor=undefined;
    roadside = true;
    routeDistance = distance;
    cafe = stop;
    resetWalk();
    driver.position.copy(door);
    driver.rotation.y = car.rotation.y;
    near = true;
  }
  function citySetup(distance:number, context:CityWalkContext, anchor:FootPoint){
    roadside=true;routeDistance=distance;cafe=undefined;cityAnchor={...anchor};
    city=localCityWalkContext(context,anchor,106);
    resetWalk();
    // Find a reachable door on either side; the BMW hinge animates only on its
    // original driver side. Roadside walls cannot trap a pedestrian.
    for(const side of [1,-1]){
      locateDoor(side);
      if(cityFootClear(toAbsolute(door.x,door.z,routeDistance),city))return true;
    }
    return false;
  }
  function exitCity(distance:number, context:CityWalkContext){
    const origin=toAbsolute(car.position.x,car.position.z,distance);
    if(!citySetup(distance,context,origin)){
      city=cityAnchor=undefined;hide();return false;
    }
    driver.position.copy(door);driver.rotation.y=car.rotation.y;near=true;
    if(city?.office)look.yaw=Math.atan2(city.office.axis.x,-city.office.axis.z);
    return true;
  }
  /** Dismount a bicycle/scooter at its actual world position; never teleport
   * back to the parked car. The renderer supplies its current scene offset. */
  function spawnCityAt(distance:number,context:CityWalkContext,point:FootPoint,yaw=0){
    const local=localCityWalkContext(context,point,106);
    if(!cityFootClear(point,local))return false;
    citySetup(distance,context,point);
    // Car can be far away; local collision still uses the pedestrian anchor.
    const at=toScene(point,distance);driver.position.set(at.x,0,at.z);
    driver.rotation.y=Math.PI-yaw;look.yaw=yaw;
    near=Math.hypot(at.x-door.x,at.z-door.z)<1.53;
    return true;
  }
  /** If the city renderer recenters while walking remotely, preserve all
   * absolute walk, doorway, entry-animation and cup coordinates. The caller
   * rebases the parked car and world using the same distance. */
  function rebaseCityScene(distance:number){
    if(!city||!Number.isFinite(distance))return;
    const delta=distance-routeDistance;routeDistance=distance;
    for(const p of [driver.position,door,stepIn,seat,origin,cup.position,shadow.position]) p.z+=delta;
  }
  function clearMove(x:number,z:number,fromX:number,fromZ:number){
    if(city)return cityFootStepClear(toAbsolute(fromX,fromZ,routeDistance),toAbsolute(x,z,routeDistance),city);
    return walkableCafe(x,z,cafe,routeDistance);
  }
  function reset() {
    roadside = false;
    routeDistance=0;city=cityAnchor=undefined;
    cafe = undefined;
    driver.position.set(0.38, 0, 3.9);
    driver.rotation.y = Math.PI;
    car.position.set(2, 0, 0);
    car.rotation.set(0, Math.PI, 0);
    resetWalk();
  }
  function officeLiftTo(f:number){
    if(!atOfficeLift||!city?.office||!Number.isInteger(f)||f<0||f>2||f===officeFloor||liftTimer>0)return false;
    liftTarget=f;liftTimer=.82;velocity.set(0,0);return true;
  }
  function enter() {
    if (entry || sipping > 0||liftTimer>0) return;
    if(atOfficeLift){officeLiftTo((officeFloor+1)%3);return;}
    if (byCoffee && hot <= 0) {
      sipping = 1.9;
      hot = 7;
    } else if (near) {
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
    const speed = keys.has("ShiftLeft")||keys.has("ShiftRight") ? 4.7 : 1.88;
    if(liftTimer>0){liftTimer=Math.max(0,liftTimer-dt);if(liftTimer<=.40&&officeFloor!==liftTarget&&city?.office){const axis=city.office.axis;officeFloor=liftTarget;city={...city,officeFloor};look.yaw=Math.atan2(-axis.x,axis.z);}}
    const c = Math.cos(look.yaw),
      s = Math.sin(look.yaw);
    sipping = Math.max(0, sipping - dt);
    hot = Math.max(0, hot - dt);
    if (!entry) {
      const scale = (sipping > 0||liftTimer>0 ? 0 : speed) / Math.max(1, Math.hypot(x, z));
      const weight = 1 - Math.exp(-dt * (x || z ? 13 : 20));
      velocity.x += ((x * c - z * s) * scale - velocity.x) * weight;
      velocity.y += ((x * s + z * c) * scale - velocity.y) * weight;
      const oldX = p.x,
        oldZ = p.z;
      const cx=cityAnchor?.x??car.position.x,cz=cityAnchor?cityAnchor.z+routeDistance:car.position.z;
      const nx = clamp(p.x + velocity.x * dt, city?cx-72:roadside ? Math.min(-31, car.position.x - 3) : -29, city?cx+72:roadside ? Math.max(33, car.position.x + 3) : 29),
        nz = clamp(p.z + velocity.y * dt, city?cz-72:roadside ? car.position.z - 68 : -42, city?cz+72:roadside ? car.position.z + 68 : 21);
      if (!overlapsCar(nx, p.z, 0.21) && clearMove(nx,p.z,p.x,p.z)) p.x = nx;
      if (!overlapsCar(p.x, nz, 0.21) && clearMove(p.x,nz,p.x,p.z)) p.z = nz;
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
      near = Math.hypot(p.x - door.x, p.z - door.z) < 1.53;
      if(city){
        const absolute=toAbsolute(p.x,p.z,routeDistance),inside=currentCityCafe(absolute,city);
        byCoffee=!!inside&&cityCoffeeReach(absolute,inside);
      } else byCoffee = !!cafe && p.x > cafe.doorX + 0.40 && Math.hypot(p.x - cafe.counterX, p.z - (routeDistance - cafe.distance)) < 2.05;
    } else {
      entry += dt;
      const a = T.MathUtils.smoothstep(entry, 0, 0.53),
        b = T.MathUtils.smoothstep(entry, 0.49, 1.27);
      hinge.rotation.y =
        entrySide===1?-(a - T.MathUtils.smoothstep(entry, 1.21, 1.74)) * 1.12:0;
      p.set(
        T.MathUtils.lerp(origin.x, stepIn.x, a) + (seat.x - stepIn.x) * b,
        0,
        T.MathUtils.lerp(origin.z, stepIn.z, a) + (seat.z - stepIn.z) * b,
      );
      const facing = car.rotation.y - entrySide*Math.PI / 2 + entrySide*(b * Math.PI) / 2;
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
    const tilt = clamp(0.235 + look.pitch,0.10,.92);
    const radius = 4.3 * look.zoom;
    const shoulder = 0.38;
    const cx = p.x + shoulder * c,
      cz = p.z + shoulder * s;
    const cx2 = cx - s * radius * Math.cos(tilt),
      cz2 = cz + c * radius * Math.cos(tilt);
    let crosses = false;
    for (let i = 1; i <= 10 && !crosses; i++) {
      const t = i / 10;
      crosses = overlapsCar(cx + (cx2 - cx) * t, cz + (cz2 - cz) * t, 0.16);
    }
    lift += ((crosses ? 1.16 : 0) - lift) * (1 - Math.exp(-dt * 9));
    const height = 1.05 + radius * Math.sin(tilt) + lift;
    camera.position.set(cx2, height, cz2);
    camera.lookAt(cx, 1.05, cz);
    const absolute=city?toAbsolute(p.x,p.z,routeDistance):undefined;
    const cityCafe=city&&absolute?currentCityCafe(absolute,city):undefined;
    const off=city?.office&&absolute?officeLocal(absolute,city.office):undefined;
    const inOffice=!!off&&officeInside(off);atOfficeLift=!!off&&inOffice&&officeLift(off);
    const nearOffice=!!off&&Math.hypot(off.x,off.z-10)<35;
    const nearCafe=city&&absolute?nearestCityCafe(absolute,city,36):undefined;
    if(cityCafe||inOffice){
      const eye=1.63+(inOffice?officeFloor*5+.018*Math.sin(phase*2)*stride.value:0);
      camera.position.set(p.x,eye,p.z);
      camera.lookAt(p.x+s*2,eye-.03-look.pitch*2,p.z-c*2);
      driver.visible=false; shadow.visible=false;
    } else if(city && !cityCameraClear(toAbsolute(p.x,p.z,routeDistance),toAbsolute(cx2,cz2,routeDistance),city)){
      // Keep the camera on the same side of a facade instead of behind a wall.
      camera.position.set(p.x-s*.28,1.67,p.z+c*.28);
      camera.lookAt(p.x+s*2,1.60-look.pitch*2,p.z-c*2);
      driver.visible=false;shadow.visible=false;
    } else if (cafe && p.x >= cafe.doorX && p.x < cafe.doorX + 7 && Math.abs(p.z - (routeDistance - cafe.distance)) < 3.78) {
      // Close shoulder view prevents the café roof or far wall from covering the camera.
      camera.position.set(p.x - s * 0.36, 1.68, p.z + c * 0.36);
      camera.lookAt(p.x + s * 2, 1.55 - look.pitch * 2, p.z - c * 2);
      driver.visible = false;
    } else if (!entry) { driver.visible = true; }
    cup.visible = hot > 0 && !entry;
    if (cup.visible) {
      const t = sipping > 0 ? Math.sin((1.9 - sipping) * Math.PI / 1.9) : 0;
      const right = driver.visible ? driver.rotation.y : -look.yaw;
      const offset = driver.visible ? 0.32 : 0.18;
      cup.position.set(p.x + Math.cos(right) * offset + s * 0.25, 1.03 + 0.51 * t, p.z - Math.sin(right) * offset - c * 0.25);
      cup.rotation.z = -0.20 - 0.36 * t;
    }
    camera.fov = (inOffice ? 65 : 52) + Math.max(0, 1 - camera.aspect) * (inOffice ? 25 : 38);
    camera.updateProjectionMatrix();
    const disabled = !!entry || sipping > 0 || liftTimer>0|| (!near && !atOfficeLift && (!byCoffee || hot > 0));
    if (action.disabled !== disabled) action.disabled = disabled;
    const zCafe = cafe ? routeDistance - cafe.distance : 0;
    const cafeGap = cafe ? Math.round(Math.hypot(p.x - cafe.doorX, p.z - zCafe)) : Infinity;
    const label = entry ? "Посадка…"
      : sipping > 0 ? "Пьёшь кофе…"
      : byCoffee ? (hot > 0 ? "Кофе выпит · согрелся" : "E  ·  Выпить кофе")
      : liftTimer>0 ? "Лифт → "+(liftTarget+1)+" · "+FLOOR_NAMES[liftTarget]
      : atOfficeLift ? "Лифт · 1 / 2 / 3　 E → "+(1+(officeFloor+1)%3)+" этаж"
      : near ? "E  ·  Сесть за руль"
      : inOffice&&off ? "Рассвет · "+(officeFloor+1)+" этаж · "+officeZone(off,officeFloor)
      : nearOffice&&off ? "Офис Рассвета · вход "+Math.ceil(Math.hypot(off.x,off.z-10))+" м"
      : cityCafe && absolute ? "Кофемания · стойка " + Math.ceil(Math.hypot(absolute.x-cityCafe.approach.x,absolute.z-cityCafe.approach.z)) + " м"
      : nearCafe && absolute ? "Вход в Кофеманию · " + Math.ceil(Math.hypot(absolute.x-nearCafe.door.x,absolute.z-nearCafe.door.z)) + " м"
      : cafe && cafeGap < 30
        ? (p.x > cafe.doorX && Math.abs(p.z-zCafe)<3.65 ? "Кофемания · подойди к стойке" : "Вход в Кофеманию · " + cafeGap + " м")
        : "К двери машины · " + Math.ceil(Math.hypot(p.x - door.x, p.z - door.z)) + " м";
    if (action.textContent !== label) action.textContent = label;
    return entry >= 1.78;
  }
  function hide() {
      cup.visible = shadow.visible = driver.visible = false;
      hinge.rotation.y = 0;
      bend.value = stride.value = 0;
  }
  return {reset,exit,exitCity,spawnCityAt,rebaseCityScene,enter,update,hide,officeLiftTo,
    get officeLevel(){return officeFloor;},get officeLiftClosing(){return liftTimer>0;},
    get worldPoint(){return toAbsolute(driver.position.x,driver.position.z,routeDistance);}};

}
