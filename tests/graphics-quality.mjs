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
    assert.equal(r,b.pixelRatio(1440,900,2,true));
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
