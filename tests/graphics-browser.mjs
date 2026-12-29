/** Reproducible, offline visual review. Use the same script and viewport on each build.
 * ELDARHANKA_HTML=dist/ELDARHANKA.html ELDARHANKA_QA_OUT=/tmp/graphics CHROMIUM=... node tests/graphics-browser.mjs
 * We do not override the game renderer or camera, disable WebGL, or inject a mock game state.
 */
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
const out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/graphics-review');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
 const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[],network=[],captures={};
 await context.route(/^https?:\/\//i,async r=>{network.push(r.request().url());await r.abort()});
 const page=await context.newPage();page.setDefaultTimeout(180000);
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const q=s=>page.locator(s),mode=s=>page.waitForFunction(v=>document.body.dataset.state===v,s,{timeout:180000});
 const frames=n=>page.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f)}),n);
 const photo=async name=>{await frames(14);await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});captures[name]=await page.locator('#view').evaluate(c=>({viewport:[innerWidth,innerHeight],buffer:[c.width,c.height],state:document.body.dataset.state}));};
 await page.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);
 await q('#start:enabled').waitFor();await mode('menu');assert.match(await q('#garage-name').innerText(),/BMW/i);
 if(process.env.ELDARHANKA_CLEAR==='1'){
   await q('.rt-trigger').click();await q('[data-quality=clear]').click();assert.equal(await q('[data-quality=clear]').getAttribute('aria-pressed'),'true');await q('.rt-trigger').click();
   await photo('clear-garage-bmw');assert.equal(captures['clear-garage-bmw'].buffer[0],1280,'Native-resolution Clear at this viewport');
 }else{
 await photo('garage-bmw');
 await q('[data-map-mode="city"]').click();await page.waitForFunction(()=>document.querySelector('#start').textContent==='Выехать в город'&&!document.querySelector('#start').disabled);
 await q('#start').click();await mode('drive');await q('#citymap-toggle').waitFor();assert.equal(Number(await q('#kmh').textContent()),0);
 await photo('city-spawn');await page.keyboard.press('c');await page.keyboard.press('c');await q('#minifuse-dashboard').waitFor();
 assert.match(await q('#cam').getAttribute('title'),/Из салона/);await photo('cockpit-minifuse');
 await q('#minifuse-dashboard').click();await mode('paused');await q('#minifuse-panel[open]').waitFor();assert.equal(await q('#minifuse-panel iframe').count(),0);await photo('cockpit-minifuse-open');
 await page.keyboard.press('Escape');await mode('drive');await page.keyboard.press('n');await q('#citymap-dialog[open]').waitFor();await q('[data-city-destination="coffee-north"]').click();await photo('city-map');
 }
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);await writeFile(join(out,'capture.json'),JSON.stringify({captures,network,errors},null,2));
 console.log('Offline visual capture OK',out);await context.close();
} finally {await browser.close()}
