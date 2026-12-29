/** Actual-play side-by-side capture, quality via the game's controls.
 * SwiftShader timing probe, not physical-GPU FPS benchmark. */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
const out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/graphics-deep-review');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
 const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[],network=[],captures={};
 // Observe the small optical mirror render target without changing its inputs,
 // outputs, camera or rendered pixels. Disposable Playwright context only.
 await context.addInitScript(()=>{window.__reviewMirrorPasses=0;const gl=WebGL2RenderingContext.prototype,viewport=gl.viewport;gl.viewport=function(x,y,w,h){if(w===288&&h===104)window.__reviewMirrorPasses++;return viewport.call(this,x,y,w,h)}});
 const mirrorPasses=()=>page.evaluate(()=>window.__reviewMirrorPasses);

 await context.route(/^https?:\/\//i,async r=>{network.push(r.request().url());await r.abort()});
 const page=await context.newPage();page.setDefaultTimeout(180000);
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,2000))}});
 const q=s=>page.locator(s),mode=s=>page.waitForFunction(v=>document.body.dataset.state===v,s,{timeout:180000});
 const frames=n=>page.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f)}),n);
 const quality=async m=>{await q('.rt-trigger').click();await q(`[data-quality=${m}]`).click();assert.equal(await q(`[data-quality=${m}]`).getAttribute('aria-pressed'),'true');await q('.rt-trigger').click();};
 const photo=async name=>{await frames(6);assert.deepEqual(errors,[],'WebGL before '+name);await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});captures[name]=await q('#view').evaluate(c=>({viewport:[innerWidth,innerHeight],buffer:[c.width,c.height],state:document.body.dataset.state}));};
 const sample=async name=>{await frames(4);const dt=await page.evaluate(()=>new Promise(r=>{const samples=[];let last;const f=t=>{if(last)samples.push(t-last);last=t;samples.length<8?requestAnimationFrame(f):r(samples)};requestAnimationFrame(f)}));const order=dt.sort((a,b)=>a-b);captures[name]={buffer:await q('#view').evaluate(c=>[c.width,c.height]),medianMs:order[4],p90Ms:order[7],frames:order.length};};
 await page.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);
 await q('#start:enabled').waitFor();await mode('menu');assert.deepEqual(errors,[],'Garage shader compilation');assert.match(await q('#garage-name').innerText(),/BMW/i);
 await quality('clear');await photo('clear-garage-bmw');
 await q('[data-map-mode="city"]').click();await page.waitForFunction(()=>document.querySelector('#start').textContent==='Выехать в город'&&!document.querySelector('#start').disabled);
 await q('#start').click();await mode('drive');await q('#citymap-toggle').waitFor();assert.equal(Number(await q('#kmh').textContent()),0);
 await photo('clear-city-spawn');if(!process.env.ELDARHANKA_QUICK_REVIEW)await sample('clear-city-timing');assert.equal(await mirrorPasses(),0,'No rearview render outside native cockpit');
 await page.keyboard.press('f');await photo('clear-city-lights-off');await page.keyboard.press('f');
 await page.keyboard.press('c');await frames(2);await page.keyboard.press('c');await frames(10);console.log('Native camera',await q('#cam').getAttribute('title'),'errors',errors.length,'mirror',await mirrorPasses());await photo('clear-cockpit');assert.match(await q('#cam').getAttribute('title'),/Из салона/);await q('#minifuse-dashboard').waitFor({timeout:20000});captures.clearMirrorPasses=await mirrorPasses();if(process.env.ELDARHANKA_EXPECT_MIRROR==='1')assert.ok(captures.clearMirrorPasses>0,'Clear uses the optical mirror render target');
 await page.keyboard.press('u');await mode('paused');await q('#minifuse-panel[open]').waitFor();assert.equal(await q('#minifuse-panel iframe').count(),0);await page.keyboard.press('Escape');await mode('drive');
 if(!process.env.ELDARHANKA_QUICK_REVIEW){
 await page.keyboard.press('c');await quality('auto');await photo('auto-city-spawn');await sample('auto-city-timing');const beforeAuto=await mirrorPasses();await page.keyboard.press('c');await page.keyboard.press('c');await frames(8);assert.equal(await mirrorPasses(),beforeAuto,'Auto cockpit must not add another render pass');await page.keyboard.press('c');
 await quality('eco');await photo('eco-city-spawn');await sample('eco-city-timing');
 assert.ok(captures['clear-city-timing'].buffer[0]>captures['eco-city-timing'].buffer[0]);
 }
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);await writeFile(join(out,'capture.json'),JSON.stringify({captures,network,errors},null,2));
 console.log('Clear/Auto/Eco real capture and offline timing smoke PASS',out);await context.close();
} finally {await browser.close()}
