/** Black-box departure UI, actual offline build. Run serially with the renderer benchmarks. */
import {chromium} from 'playwright-core';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const timeout=180000,out=process.env.ELDARHANKA_QA_OUT;
try{
 const ctx=await browser.newContext({viewport:{width:1000,height:640},reducedMotion:'reduce'});
 const network=[],errors=[];await ctx.route(/^https?:\/\//i,r=>{network.push(r.request().url());return r.abort()});
 const page=await ctx.newPage();page.setDefaultTimeout(timeout);
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))});
 const q=s=>page.locator(s),mode=s=>page.waitForFunction(v=>document.body.dataset.state===v,s,{timeout});
 const shot=async n=>{if(out){await mkdir(out,{recursive:true});await page.screenshot({path:join(out,n+'.png'),timeout});}};
 const marker=()=>q('[data-city-player="mini"]').getAttribute('transform');
 await page.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);
 await page.waitForSelector('#start:enabled');
 assert.equal(await q('#city-departure').isVisible(),false);
 await q('[data-map-mode="city"]').click();await page.waitForSelector('#start:enabled');
 assert.equal(await q('[data-city-departure="mkad"]').getAttribute('aria-pressed'),'true');
 const btn=q('[data-city-departure="univermag"]');
 await btn.focus();await page.keyboard.press('Enter');
 assert.equal(await btn.getAttribute('aria-pressed'),'true');
 await shot('departure-desktop');
 // Touch-sized portrait layout and return to normal driving viewport.
 await page.setViewportSize({width:390,height:844});await btn.click();
 const rect=await btn.boundingBox(),startRect=await q('#start').boundingBox();
 assert.ok(rect&&startRect&&rect.x>=0&&rect.x+rect.width<=390&&startRect.y+startRect.height<=844);
 await shot('departure-mobile');await page.setViewportSize({width:1000,height:640});
 await q('#start').click();await mode('drive');await page.waitForFunction(()=>document.querySelector('#place')?.textContent?.includes('ПАРКОВКА · Универмаг'));
 assert.equal(Number(await q('#kmh').textContent()),0);assert.equal(Number(await q('#points').textContent()),0);
 const spawn=await marker();assert.ok(spawn);await shot('univermag-real-spawn');
 await page.keyboard.press('e');await mode('foot');await q('#enter:enabled').waitFor();
 await shot('univermag-real-foot');
 await q('#enter').click();await mode('drive');
 await page.waitForFunction(at=>document.querySelector('[data-city-player=mini]')?.getAttribute('transform')===at,spawn);
 await page.keyboard.down('w');
 try{await page.waitForFunction(()=>Number(document.querySelector('#kmh')?.textContent)>=22)}finally{await page.keyboard.up('w')}
 assert.notEqual(await marker(),spawn,'Actual ordinary driving must change the city point');
 await page.keyboard.press('r');await page.waitForFunction(()=>Number(document.querySelector('#kmh')?.textContent)===0);
 await page.keyboard.press('Escape');await mode('paused');await q('#back').click();await mode('menu');
 await q('[data-city-departure="mkad"]').click();await q('#start').click();await mode('drive');
 await page.waitForFunction(()=>!document.querySelector('#place')?.textContent?.includes('Универмаг'));
 assert.notEqual(await marker(),spawn);assert.equal(await q('#city-departure').isVisible(),false);
 assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
 console.log('Departure controls, mobile bounds, real store start, door exit/entry, drive, ordinary MKAD restart; no errors or external calls.');
 await ctx.close();
} finally { await browser.close(); }
