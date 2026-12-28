// Small headless checks. These exercise traversal without a GPU, DOM/CSS renderer, or browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import * as T from "three";
import { Look } from "../src/look.ts";

const hook = registerHooks({
  resolve(spec, context, next) {
    if (spec === "./world" && context.parentURL?.endsWith("/parking.ts"))
      return { url: "data:text/javascript,export const ground = () => ({position:{set(){}}, visible:true});", shortCircuit: true };
    return next(spec, context);
  },
});
const { parking } = await import("../src/parking.ts");
hook.deregister();

test("drag-right looks right by default; axes invert independently and persist", () => {
  const store = new Map(), oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
  try {
    const canvas = {setPointerCapture(){}}, look = new Look(canvas, () => {});
    function drag(dx,dy) {
      look.reset();
      canvas.onpointerdown({pointerId:1,clientX:0,clientY:0});
      canvas.onpointermove({pointerId:1,clientX:dx,clientY:dy});
      canvas.onlostpointercapture();
    }
    drag(12,5); assert.ok(look.yaw > 0); assert.ok(look.pitch > 0);
    look.setInverted("x", true); drag(12,5); assert.ok(look.yaw < 0); assert.ok(look.pitch > 0);
    look.setInverted("y", true); drag(12,5); assert.ok(look.yaw < 0); assert.ok(look.pitch < 0);
    const other = new Look({}, ()=>{}); assert.equal(other.invertX,true); assert.equal(other.invertY,true);
  } finally {
    if (oldStorage) Object.defineProperty(globalThis,"localStorage",oldStorage); else delete globalThis.localStorage;
  }
});
function fixture() {
  const button = {textContent:"",disabled:true};
  const oldDoc=globalThis.document;
  globalThis.document = {getElementById: () => button};
  const driver = new T.Group(), car = new T.Group(), scene = new T.Scene(), skin = new T.Group();
  car.add(skin); scene.add(driver,car);
  const look = {yaw:0,pitch:0,zoom:1};
  const walk = parking(scene,driver,car,skin,look);
  const camera = new T.PerspectiveCamera();
  return { button, car, driver, walk, camera, restore:()=>{if(oldDoc)globalThis.document=oldDoc;else delete globalThis.document;},
    step(n, ...keys){let done=false;for(let i=0;i<n;i++)done ||= walk.update(1/60,new Set(keys),camera);return done;}
  };
}
test("road re-entry preserves parked car position and its yaw; lobby reset still works",()=>{
  const f=fixture();
  try {
    f.walk.reset(); assert.equal(f.car.position.x,2);
    f.car.position.set(13,0,-6); f.car.rotation.set(0,Math.PI*.64,0);
    const yaw=f.car.rotation.y, p=f.car.position.clone();
    f.walk.exit(300); f.step(1);
    assert.match(f.button.textContent,/Сесть/); assert.equal(f.button.disabled,false);
    f.walk.enter(); assert.ok(f.step(121)); assert.deepEqual(f.car.position.toArray(),p.toArray()); assert.equal(f.car.rotation.y,yaw);
    f.walk.hide(); assert.equal(f.driver.visible,false);
    f.walk.reset(); assert.deepEqual(f.car.position.toArray(),[2,0,0]); assert.deepEqual(f.driver.position.toArray(),[.38,0,3.9]);
    f.step(1);assert.ok(f.button.disabled);
  } finally { f.restore(); }
});
test("walk through cafe doorway, drink a coffee, and stop at solid counter",()=>{
  const f=fixture(); try{
    const stop={id:0,distance:260,bayX:16,doorX:22,counterX:27};
    f.car.position.set(16,0,0);f.car.rotation.set(0,Math.PI,0);
    f.walk.exit(260,stop);
    // Start beside the bay on the building side, in open space. Walking hits the wall away from the doorway.
    f.driver.position.set(21,0,2);
    f.step(80,"KeyD");assert.ok(f.driver.position.x<22);
    // The same approach through the open doorway reaches the counter.
    f.driver.position.set(21,0,0);
    f.step(230,"KeyD");assert.ok(f.driver.position.x>25.5 && f.driver.position.x<26.31);
    assert.match(f.button.textContent,/Выпить кофе/);
    f.walk.enter();f.step(1);assert.match(f.button.textContent,/Пьёшь/);assert.ok(f.button.disabled);
    f.step(130);assert.match(f.button.textContent,/Кофе выпит/);
    f.step(90,"KeyA");assert.ok(f.driver.position.x<25);
  }finally{f.restore();}
});

test("signal timing, actions and photo camera survive switching modes", async()=>{
  const cssHook=registerHooks({resolve(spec,ctx,next){if(spec.endsWith("interaction.css"))return {url:"data:text/javascript,export default undefined",shortCircuit:true};return next(spec,ctx);}});
  const {interactions}=await import("../src/interaction.ts");cssHook.deregister();
  class TinyNode {
    constructor(){this.dataset={};this.items=new Map();this.attributes=new Map();this.hidden=false;}
    querySelector(k){if(!this.items.has(k))this.items.set(k,new TinyNode());return this.items.get(k);}
    querySelectorAll(k){
      if(k==="[data-rt]")return ["left","right","hazard","headlights","exit","photo"].map(v=>{const n=this.querySelector(v);n.dataset.rt=v;return n;});
      if(k==="[data-axis]")return ["x","y"].map(v=>{const n=this.querySelector(v);n.dataset.axis=v;return n;});
      if(k==="[data-shot]")return ["minus","plus","lower","raise","lens","save","close"].map(v=>{const n=this.querySelector(v);n.dataset.shot=v;return n;});
      return [];
    }
    setAttribute(k,v){this.attributes.set(k,v);}
    append(){} insertBefore(){} addEventListener(){}
  }
  const oldDoc=globalThis.document,oldWindow=globalThis.window,doc=new TinyNode();
  doc.createElement=()=>new TinyNode();doc.body=new TinyNode();
  globalThis.document=doc;globalThis.window={setTimeout:()=>0};
  try {
    let mode="drive",captures=0, exits=0, toggles=0;
    const look={yaw:.41,pitch:.12,zoom:1.2,reset(){this.yaw=this.pitch=0;this.zoom=1;}};
    const controls=interactions(look,{getMode:()=>mode,exitCar(){exits++;return false;}, togglePhoto(){toggles++;},snapshot(){captures++;return{toBlob(){}};},dirty(){}});
    assert.equal(controls.lights(0).headlights,true);
    controls.handleKey("KeyF");assert.equal(controls.lights(0).headlights,false);
    controls.handleKey("KeyZ");const t=performance.now();
    assert.ok(controls.lights(t).left);assert.ok(!controls.lights(t).right);assert.ok(!controls.lights(t+440).left);
    controls.handleKey("KeyB");assert.ok(controls.lights(performance.now()).left&&controls.lights(performance.now()).right);
    controls.handleKey("KeyB");assert.ok(controls.lights(performance.now()).left&&!controls.lights(performance.now()).right);
    controls.handleKey("KeyE");assert.equal(exits,1);
    assert.equal(controls.handleKey("KeyW"),false);
    const cam=new T.PerspectiveCamera();cam.position.set(2,2,7);const target=new T.Vector3(1,0,0);
    const before=[look.yaw,look.pitch,look.zoom]; controls.beginPhoto(cam,target);mode="photo";controls.modeChanged();
    controls.framePhoto(cam,1/60,new Set());const p0=cam.position.clone();look.yaw+=0.4;
    controls.framePhoto(cam,1/60,new Set(["KeyW"]));assert.ok(cam.position.distanceTo(p0)>1);
    controls.handleKey("Enter");assert.equal(captures,1);controls.handleKey("Escape");assert.equal(toggles,1);
    controls.endPhoto();assert.deepEqual([look.yaw,look.pitch,look.zoom],before);
    mode="menu";controls.modeChanged();assert.ok(!controls.lights(performance.now()).left);
    assert.ok(!controls.handleKey("KeyE"));assert.equal(exits,1);
  }finally {
    if(oldDoc)globalThis.document=oldDoc;else delete globalThis.document;
    if(oldWindow)globalThis.window=oldWindow;else delete globalThis.window;
  }
});
