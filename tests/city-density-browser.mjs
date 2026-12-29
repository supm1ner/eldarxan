/** Actual start of CITY_MAP through normal in-game controls. Same 1280×800
 * Clear camera as previous city screenshot; no injected game state or actors. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/city-density');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const c=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce',deviceScaleFactor:1}),network=[],errors=[];
 await c.route(/^https?:\/\//i,async r=>{network.push(r.request().url());await r.abort()});const p=await c.newPage();p.setDefaultTimeout(180000);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,2000))}});
 const q=s=>p.locator(s),frames=n=>p.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f)}),n),shot=async name=>{await frames(6);assert.deepEqual(errors,[]);await p.screenshot({path:join(out,name+'.png')})};
 await p.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);await q('#start:enabled').waitFor();await q('.rt-trigger').click();await q('[data-quality=clear]').click();await q('.rt-trigger').click();
 await shot('clear-garage-bmw');await q('[data-map-mode="city"]').click();await p.waitForFunction(()=>document.querySelector('#start').textContent==='Выехать в город'&&!document.querySelector('#start').disabled);await q('#start').click();await q('#citymap-toggle').waitFor();assert.equal(Number(await q('#kmh').textContent()),0);
 await shot('clear-city-spawn');const buffer=await q('#view').evaluate(c=>[c.width,c.height]);assert.deepEqual(buffer,[1280,800]);
 if(!process.env.ELDARHANKA_DENSITY_PREVIEW){ await p.keyboard.press('c');await frames(2);await p.keyboard.press('c');await frames(5);assert.match(await q('#cam').getAttribute('title'),/Из салона/u);await q('#minifuse-dashboard').waitFor();await shot('clear-cockpit');
 }
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);await writeFile(join(out,'verify.json'),JSON.stringify({buffer,network,errors},null,2));console.log('Real density camera and native cockpit: PASS');await c.close();
}finally{await browser.close()}
