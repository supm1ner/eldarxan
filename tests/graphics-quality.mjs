import test from 'node:test';
import assert from 'node:assert/strict';
import {RenderBudget,readQuality} from '../src/graphics-quality.ts';

test('corrupt or old quality preferences safely select Auto',()=>{
  for(const s of [null,undefined,'bad',{},2])assert.equal(readQuality(s),'auto');
  assert.equal(readQuality('clear'),'clear');assert.equal(readQuality('eco'),'eco');
});
test('Auto downshifts under sustained pressure then recovers slowly without pumping',()=>{
  const b=new RenderBudget('auto',false);
  assert.equal(b.sample(6),false);
  for(let i=0;i<80;i++){assert.equal(b.sample(.038),false);assert.equal(b.sample(.015),false);assert.equal(b.sample(.015),false);}
  for(let i=0;i<450;i++)b.sample(1/18);
  assert.equal(b.scale,.60);
  for(let i=0;i<90;i++)b.sample(1/60);
  assert.equal(b.scale,.60);
  for(let i=0;i<2400;i++)b.sample(1/60);
  assert.equal(b.scale,1);
});
test('fixed profiles remain fixed, landscape and portrait use the same pixel budget',()=>{
  for(const software of [true,false]){
    const b=new RenderBudget('clear',software);
    const r=b.pixelRatio(1440,900,2);
    assert.equal(r,b.pixelRatio(900,1440,2));
    b.select('eco');const eco=b.pixelRatio(1440,900,2);
    assert.ok(eco<r);
    for(let i=0;i<1200;i++)assert.equal(b.sample(.1),false);
    assert.equal(eco,b.pixelRatio(1440,900,2));
    assert.ok(b.pixelRatio(1440,900,2,true)>r);
    assert.ok(b.pixelRatio(960,620,1,true)>1);
    b.select('auto');const auto=b.pixelRatio(1440,900,2);assert.ok(auto>eco&&auto<r);
  }
});

import * as T from 'three';
import {headlampOptics,cameraResponse,setupDisplay} from '../src/rendering.ts';
test('pair of dipped beams share one bounded cutoff mask and no shadow render',()=>{
  const rig=headlampOptics(),[l,r]=rig.children.filter(c=>c.isSpotLight);
  assert.ok(l.position.x<0&&r.position.x>0);
  assert.equal(l.map,r.map);assert.equal(l.castShadow,false);assert.equal(r.castShadow,false);
  const {data,width,height}=l.map.image;
  const sample=(x,y)=>data[4*(y*width+x)];
  assert.ok(sample(16,12)>sample(16,24)*4,'upward glare is cut relative to road');
  assert.equal(width,32);assert.equal(height,32);
});
test('grade is single-pass, linear-to-sRGB once, and opt-out shaders stay untouched',()=>{
  const fake={};setupDisplay(fake);assert.equal(fake.outputColorSpace,T.SRGBColorSpace);assert.equal(fake.toneMapping,T.CustomToneMapping);
  const group=new T.Group(),source='void main(){\n#include <colorspace_fragment>\n}';
  const a=new T.ShaderMaterial({fragmentShader:source}),b=new T.ShaderMaterial({fragmentShader:source,toneMapped:false});
  group.add(new T.Mesh(new T.PlaneGeometry(),[a,b]));
  cameraResponse(group);cameraResponse(group);
  assert.equal(a.fragmentShader.match(/tonemapping_fragment/g).length,1);
  assert.ok(a.fragmentShader.indexOf('tonemapping_fragment')<a.fragmentShader.indexOf('colorspace_fragment'));
  assert.equal(b.fragmentShader,source);
});

import {footprint,projectShadow,contactShadows} from '../src/contact-shadows.ts';
import {rearView} from '../src/rearview.ts';
test('only short local lamp projection, vehicle heading rotates its ground shadow',()=>{
  const wall={x:-8,y:5,z:0};
  const a=projectShadow({x:0,z:0,yaw:0},wall,1.5);
  const b=projectShadow({x:0,z:0,yaw:Math.PI/2},wall,1.5);
  assert.ok(a.x>.5&&a.x<=1.3);
  assert.ok(Math.abs(a.x-b.z)<1e-8);
  assert.ok(Math.abs(b.x)<1e-8);
  assert.ok(footprint('civic').halfLength<footprint('van').halfLength);
  const scene=new T.Scene(),group=new T.Group(),actor=new T.Group(),camera=new T.PerspectiveCamera();
  scene.add(group,actor);
  const contacts=contactShadows(scene,2);
  const args=[{root:actor,rear:0,spec:footprint('bmw')}];
  contacts.update(args,group,camera,false);assert.equal(contacts.mesh.count,1);
  actor.visible=false;contacts.update(args,group,camera,false);assert.equal(contacts.mesh.count,0);
});
test('Clear rearview is bounded, disables recursion and restores renderer state',()=>{
  const scene=new T.Scene(),car=new T.Group();
  scene.add(car);
  const m=new T.MeshPhongMaterial();m.userData.opticalRear={center:[0,1.2],extent:[.26,.08]};
  car.add(new T.Mesh(new T.PlaneGeometry(),m));
  const plane=new T.Object3D();plane.isReflector=true;const callback=plane.onBeforeRender;
  scene.add(plane);
  const rear=rearView(scene,car);rear.collect(car);rear.world(scene);
  let count=0,current=null;
  const fake={getRenderTarget(){return current},getActiveCubeFace(){return 0},getActiveMipmapLevel(){return 0},setRenderTarget(t){current=t;},
    render(){count++;assert.equal(car.visible,false);assert.notEqual(plane.onBeforeRender,callback);assert.equal(current.width,288);}};
  rear.update(fake,false,0);assert.equal(count,0);
  rear.update(fake,true,0);rear.update(fake,true,100);assert.equal(count,1);
  rear.update(fake,true,251);assert.equal(count,2);
  rear.update(fake,false,400);assert.equal(count,2);assert.equal(current,null);
  assert.equal(car.visible,true);assert.equal(plane.onBeforeRender,callback);
  rear.update(fake,true,401);assert.equal(count,3);
});

import {showroomPostMask} from '../src/showroom.ts';
test('portrait and zoomed showroom preserve far columns without foreground obstruction',()=>{
  assert.equal(showroomPostMask(2,8),0xffff);
  for(const a of [0,.25,1.2,2.4,3.8,5.7]){
    const x=24.5*Math.sin(a),z=24.5*Math.cos(a),mask=showroomPostMask(x,z);
    assert.ok(mask>0&&mask!==0xffff);
    for(let i=0;i<16;i++)if(mask&(1<<i)){
      const q=2*Math.PI*i/16;assert.ok(x*Math.sin(q)+z*Math.cos(q)<=1e-8,'Visible post is behind stage');
    }
  }
});
