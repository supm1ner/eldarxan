import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import * as T from "three";

const hook=registerHooks({resolve(s,c,next){if(s.endsWith("infotainment.css"))return {url:"data:text/javascript,export default undefined",shortCircuit:true};return next(s,c)}});
const {dashboardAnchor,mountInfotainment,MINIFUSE_URL}=await import("../src/infotainment.ts");hook.deregister();
const camera=new T.PerspectiveCamera(60,1.5,.04,380),car=new T.Group(),screen=new T.Vector3(.025,.96,.77);
camera.position.set(-.385,1.18,-.025);camera.lookAt(-.385,1.14,-9);car.rotation.y=Math.PI;
test("dashboard launcher stays anchored inside visible BMW and hidden behind the head",()=>{
  const a=dashboardAnchor(camera,car,screen,960,640);
  assert.ok(a&&a.x>550&&a.x<935&&a.y>300&&a.y<490,JSON.stringify(a));
  const phone=dashboardAnchor(camera,car,screen,390,720);
  assert.ok(phone&&phone.x>=48&&phone.x<=342&&phone.y<=504);
  const rear=camera.clone();rear.position.copy(camera.position);rear.lookAt(-.385,1.14,9);
  assert.equal(dashboardAnchor(rear,car,screen,960,640),null);
});
class Node {
 constructor(tag){this.tag=tag;this.hidden=false;this.open=false;this.dataset={};this.attrs={};this.children=[];this.events={};this.style={setProperty:(k,v)=>{this.style[k]=v;} };}
 setAttribute(k,v){this.attrs[k]=v;}
 append(n){this.children.push(n);}
 querySelector(s){this.closeButton??=new Node("button");return this.closeButton;}
 focus(){}
 addEventListener(k,fn){this.events[k]=fn;}
 showModal(){this.open=true;}
 close(){this.open=false;this.events.close?.({});}
}
test("Minifuse stays entirely local until explicit external-link click; modal pauses and Esc resumes",()=>{
  const oldD=globalThis.document,oldW=globalThis.window;
  const body=new Node("body");globalThis.document={body,createElement:t=>new Node(t)};
  globalThis.window={innerWidth:960,innerHeight:640,addEventListener(){}};
  let paused=0,resumed=0,dirty=0,prevented=0;
  try {
    const audio=mountInfotainment({pauseRide(){paused++;return true;},resumeRide(){resumed++;},dirty(){dirty++;}});
    const [button,dialog]=body.children;
    assert.equal(button.hidden,true);
    assert.equal(dialog.tag,"dialog");
    assert.match(dialog.innerHTML,new RegExp(MINIFUSE_URL.replace(/[.]/g,"\\.")));
    assert.match(dialog.innerHTML,/target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(dialog.innerHTML,/<iframe|<audio|autoplay|\bsrc=/);
    audio.open();assert.equal(paused,0);
    audio.frame(camera,car,"bmw",true);assert.equal(button.hidden,false);
    button.onclick();assert.ok(audio.isOpen);assert.ok(dialog.open);assert.ok(button.hidden);
    assert.equal(body.dataset.infotainment,"open");assert.equal(paused,1);
    const key=code=>({code,preventDefault(){prevented++},repeat:false});
    assert.ok(audio.handleKey(key("KeyW")));assert.equal(prevented,0,"native modal actions not blocked");
    assert.ok(audio.handleKey(key("Escape")));assert.ok(!audio.isOpen);assert.ok(!dialog.open);
    assert.equal(prevented,1);assert.equal(resumed,1);assert.equal(body.dataset.infotainment,undefined);
    // A quick reopen before the next rendered frame should work as well.
    assert.ok(audio.handleKey(key("KeyU")));assert.equal(paused,2);
    // Browsers can dispatch the previous dialog's close event later.
    dialog.events.close({});assert.ok(audio.isOpen&&dialog.open);
    assert.ok(audio.handleKey(key("Escape")));assert.equal(resumed,2);
    audio.frame(camera,car,"bmw",false);assert.equal(button.hidden,true);
    assert.equal(audio.handleKey(key("KeyU")),false);
    audio.frame(camera,car,"bmw",true);assert.ok(audio.handleKey(key("KeyU")));
    assert.equal(paused,3);
    dialog.events.cancel({preventDefault(){prevented++;}});assert.ok(!audio.isOpen);assert.equal(resumed,3);
    assert.ok(dirty>=6);
  }finally{
    if(oldD)globalThis.document=oldD;else delete globalThis.document;
    if(oldW)globalThis.window=oldW;else delete globalThis.window;
  }
});
