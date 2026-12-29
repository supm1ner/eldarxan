// Public touch/keyboard controls only. No hooks into the vehicle or race state.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {mkdir} from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox']});
try{
 const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:844,height:390},deviceScaleFactor:1,reducedMotion:'reduce'});
 const page=await context.newPage(),errors=[],outside=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(150000);
 await context.route(/^https?:/i,r=>{outside.push(r.request().url());return r.abort()});
 await page.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);
 const q=s=>page.locator(s);await q('#start:enabled').waitFor();console.log('loaded');
 const check=async(phase)=>q('#street-event[data-phase="'+phase+'"]:visible').waitFor();
 await q('.rt-trigger').tap();await q('[data-quality=eco]').tap();await q('.rt-trigger').tap();
 await q('[data-map-mode=city]').tap();await q('#start:enabled').tap();await check('idle');console.log('in city');
 assert.equal(await q('[data-race-marker]').count(),6);
 assert.equal(await q('#street-event').getAttribute('data-course'),'ring');
 assert.equal(await q('#sr-start').isVisible(),true);const hit=await q('#sr-start').boundingBox();assert.ok(hit.height>=44);
 const out=process.env.ELDARHANKA_QA_OUT;if(out)await mkdir(out,{recursive:true});
 if(out)await page.screenshot({path:out+'/race-touch-start.png'});await q('#sr-start').tap();await check('countdown');
 await check('racing');console.log('GO');await page.waitForFunction(()=>document.querySelector('#street-event')?.dataset.rank==='3');
 if(out)await page.screenshot({path:out+'/race-touch-running.png'});
 await q('#sr-end').tap();await check('idle');await q('#sr-start').tap();await check('countdown');
 await q('#sr-end').tap();await check('idle');
 assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log('PASS: rendered touch start, 6 map flags, 44px tap, countdown, AI overtake/rank, cancel/restart and cancel from staging');
}finally{await browser.close()}
