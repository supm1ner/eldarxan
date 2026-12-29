import {test} from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {DriverView,dampAngle,gameplayFov,wrapAngle} from "../src/camera.ts";
import {Look} from "../src/look.ts";

const make=(args={})=>({x:2,z:0,yaw:0,speed:0,lateral:0,parking:false,view:0,rear:false,height:1.6,lookYaw:0,lookPitch:0,zoom:1,...args});
const cam=()=>new T.PerspectiveCamera(45,1.5,.04,380);
function project(c,x=2,y=1,z=0) {c.updateProjectionMatrix();c.updateMatrixWorld(true);return new T.Vector3(x,y,z).project(c);}
test("chase modes frame the car with useful room to see traffic ahead",()=>{
  for(const aspect of [16/9,4/3,.56]){
    const c=cam();c.aspect=aspect;const rig=new DriverView();
    rig.step(c,1/60,make()); const close=c.position.clone(),p=project(c);
    assert.ok(Math.abs(p.x)<.02 && p.y<-.04 && p.y>-.85,JSON.stringify(p));
    rig.step(c,1/60,make({view:1}));const higher=c.position.clone();
    assert.ok(higher.y>close.y+1.9,"meaningful high chase");assert.ok(higher.z>close.z);
    const q=project(c);assert.ok(q.y<-.04&&q.y>-.85,JSON.stringify(q));
  }
});
test("a 360-degree orbit keeps the car visible and the camera outside the body at extreme zoom",()=>{
  for(const zoom of [.73,1.5]){
    for(const pitch of [-.44,.70]){
      const c=cam(),rig=new DriverView();
      for(let i=0;i<=160;i++){
        rig.step(c,1/60,make({lookYaw:i/160*Math.PI*2,lookPitch:pitch,zoom}));
        const p=project(c);
        assert.ok(p.z<1&&Math.abs(p.x)<.65&&p.y>-.92&&p.y<.9,JSON.stringify(p));
        assert.ok(c.position.y>=1.9 && c.position.distanceTo(new T.Vector3(2,1,0))>4);
      }
    }
  }
});
test("yaw wrap is continuous, camera damping converges and lobby/highway transition snaps anchors",()=>{
  assert.ok(Math.abs(wrapAngle(dampAngle(Math.PI-.02,-Math.PI+.02,1/60,9)-(Math.PI-.02)))<.02);
  const c=cam(),rig=new DriverView();
  rig.step(c,1/60,make({parking:true,z:-40}));rig.step(c,1/60,make());assert.ok(c.position.z>0 && c.position.z<15);
  const start=c.position.clone();
  rig.step(c,1/60,make({x:3,yaw:.3,speed:30}));const next=c.position.clone();
  assert.ok(next.distanceTo(start)<1.5);
  for(let i=0;i<120;i++)rig.step(c,1/60,make({x:3,yaw:.3,speed:30}));
  assert.ok(c.position.distanceTo(next)>.5);
  assert.ok(Math.abs(project(c,3).x)<.02);
});
test("rear glance reverses direction quickly and releases smoothly; bounded FOV avoids fisheye",()=>{
  const c=cam(),rig=new DriverView();
  rig.step(c,1/60,make());assert.ok(c.position.z>0);
  for(let i=0;i<35;i++)rig.step(c,1/60,make({rear:true}));
  assert.ok(c.position.z<-5);
  rig.step(c,1/60,make());assert.ok(c.position.z<0);
  for(let i=0;i<35;i++)rig.step(c,1/60,make());assert.ok(c.position.z>5);
  assert.ok(gameplayFov(0,16/9,90)-gameplayFov(0,16/9,0)<=5);
  assert.ok(gameplayFov(2,.42,110)<=88);
  const eye=rig.step(c,1/60,make({view:2,lookYaw:3,lookPitch:1}));assert.equal(eye.cockpit,true);assert.equal(eye.yaw,1.1);assert.equal(eye.pitch,.38);
});
test("right-drag and optional free look, manual input holds and center can be disabled",()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:()=>null,setItem(){}}});
  try{
    const canvas={setPointerCapture(){}};
    const look=new Look(canvas,()=>{} ,()=> "drive");
    canvas.onpointerdown({button:2,pointerId:7,clientX:0,clientY:0});
    canvas.onpointermove({pointerId:7,clientX:80,clientY:-40});
    const initial=look.yaw;
    assert.ok(initial>.3 && look.pitch<0);
    look.update(3,new Set(),true);assert.equal(look.yaw,initial);
    canvas.onlostpointercapture();
    look.update(1.0,new Set(),true);assert.equal(look.yaw,initial);
    look.update(1.2,new Set(),true);assert.ok(look.yaw<initial);
    look.setOption("center",false);const locked=look.yaw;
    look.update(5,new Set(),true);assert.equal(look.yaw,locked);
    look.setOption("free",true);
    canvas.onpointermove({pointerType:"mouse",pointerId:7,movementX:10,movementY:0});assert.ok(look.yaw>locked);
  }finally{if(old)Object.defineProperty(globalThis,"localStorage",old);else delete globalThis.localStorage;}
});

test("compact landscape keeps car above touch controls",()=>{
 const a=cam(),b=cam();a.aspect=b.aspect=1.6;
 new DriverView().step(a,1/60,make());
 new DriverView().step(b,1/60,make({compactHud:true}));
 assert.ok(project(b,2,0,2.25).y>project(a,2,0,2.25).y+.12);
});

test("chase view stays oriented toward actual travel during a sustained sideways slide",()=>{
 const camera=new T.PerspectiveCamera(47,1.6,.06,400),view=new DriverView();
 const yaw=-.35,speed=25,lateral=Math.tan(.4)*speed;
 const aim={x:0,z:0,yaw,speed,lateral,parking:false,view:0,rear:false,height:1.57,lookYaw:0,lookPitch:0,zoom:1};
 view.step(camera,.016,aim);
 const chase=Math.atan2(-camera.position.x,camera.position.z),travel=yaw+Math.atan2(lateral,speed);
 assert.ok(Math.abs(chase-travel)<.18,"follow travel rather than swinging with yaw");
 assert.ok(Math.abs(chase-yaw)>.2);
});
