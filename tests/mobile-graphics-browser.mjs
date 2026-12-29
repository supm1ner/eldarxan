// Actual touch input through a disposable Chromium context. Does not emulate iOS Safari.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const out=process.env.ELDARHANKA_QA_OUT;const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
 const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'}),errors=[],requests=[];
 await c.route(/^https?:\/\//i,async r=>{requests.push(r.request().url());await r.abort()});
 const p=await c.newPage();p.setDefaultTimeout(180000);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const q=s=>p.locator(s), mode=m=>p.waitForFunction(v=>document.body.dataset.state===v,m,{timeout:180000});
 const shot=async n=>{if(out){await mkdir(out,{recursive:true});await p.screenshot({path:join(out,n+'.png')})}};
 const visibleOnScreen=s=>q(s).evaluate(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth+.5&&r.top>=0&&r.bottom<=innerHeight+.5;});
 await p.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')).href);await q('#start:enabled').waitFor();await shot('01-portrait-garage');
 await q('[data-map-mode="city"]').tap();await p.waitForFunction(()=>document.querySelector('#start').textContent==='Выехать в город'&&!document.querySelector('#start').disabled);await q('#start').tap();await mode('drive');await q('#citymap-toggle').waitFor();
 const gas='#touch [data-key="KeyW"]';assert.equal(await visibleOnScreen(gas),true);
 const bounds=await q(gas).boundingBox(),cdp=await c.newCDPSession(p);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}]});
 try{await p.waitForFunction(()=>Number(document.querySelector('#kmh').textContent)>5,null,{timeout:180000})}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
 await shot('02-portrait-touch-drive');await q('#cam').tap();await q('#cam').tap();assert.match(await q('#cam').getAttribute('title'),/Из салона/);
 await p.evaluate(()=>new Promise(r=>{let i=10;const f=()=>--i?requestAnimationFrame(f):r();requestAnimationFrame(f)}));console.log('Portrait native display anchor visible straight ahead:',await q('#minifuse-dashboard').isVisible());
 await p.setViewportSize({width:844,height:390});await q('#minifuse-dashboard').waitFor();assert.equal(await visibleOnScreen('#minifuse-dashboard'),true);await shot('03-landscape-cockpit');
 await q('#minifuse-dashboard').tap();await mode('paused');await q('#minifuse-panel[open]').waitFor();assert.equal(await visibleOnScreen('.mf-close'),true);await q('.mf-close').tap();await mode('drive');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('Real touchscreen throttle, portrait garage and city, rotated native dashboard and MiniFuse tap: PASS, no network/errors.');await c.close();
} finally {await b.close()}
