/** Real release HTML, local HTTP, normal UI/W, fixed CityTraffic seed & BMW.
 * RAF service intervals are software-renderer wall-clock samples, not GPU benchmarks.
 * Checkpoints use the unmodified game's minimap, not injected physics state. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createServer} from 'node:http';
import {mapProjection} from '../src/citymap-view.ts';
const html=await readFile(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html'));
const dir=resolve(process.env.ELDARHANKA_QA_OUT||'dist/city-route');await mkdir(dir,{recursive:true});
const server=createServer((req,res)=>{if(req.url!=='/ELDARHANKA.html'){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/ELDARHANKA.html';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const results={viewport:[960,600],vehicle:'BMW',course:'mkad:0 normal forward spawn; univermag destination selected, not the full route',renderer:'Chrome headless with SwiftShader',runs:{}};
try{for(const quality of (process.env.ELDARHANKA_MODES||'eco,clear').split(',')){
 const c=await browser.newContext({viewport:{width:960,height:600},deviceScaleFactor:1,reducedMotion:'reduce'}),p=await c.newPage(),errors=[],network=[];p.setDefaultTimeout(180000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await c.route(/^https?:\/\//,r=>{if(r.request().url()===url)return r.continue();network.push(r.request().url());return r.abort()});
 const q=s=>p.locator(s),mode=s=>p.waitForFunction(v=>document.body.dataset.state===v,s);
 const marker=()=>q('[data-city-player=mini]').getAttribute('transform');
 const nums=t=>(t.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
 const snap=async(name)=>{const pose=await marker(),speed=+(await q('#kmh').textContent());await p.screenshot({path:join(dir,quality+'-'+name+'.png')});return {pose,speed};};
 await p.goto(url);if(await q('#net-entry').isVisible())await q('#net-solo').click();await q('#start:enabled').waitFor();await mode('menu');assert.match(await q('#garage-name').innerText(),/BMW/i);
 await q('.rt-trigger').click();await q('[data-quality='+quality+']').click();assert.equal(await q('[data-quality='+quality+']').getAttribute('aria-pressed'),'true');await q('.rt-trigger').click();await q('[data-map-mode=city]').click();await p.waitForFunction(()=>document.querySelector('#start').textContent==='Выехать в город'&&!document.querySelector('#start').disabled);await q('#start').click();await mode('drive');await q('#citymap-toggle').waitFor();const spawn=await marker(),xy=nums(spawn);assert.equal(Number(await q('#kmh').textContent()),0);
 await p.keyboard.press('n');await q('#citymap-dialog[open]').waitFor();await q('[data-city-destination=univermag]').click();const route=await q('#citymap-dialog .cm-route-line').getAttribute('d');assert.ok(route.length>20);assert.equal(await marker(),spawn);await p.keyboard.press('Escape');await mode('drive');
 const runs=results.runs[quality]={spawn,routeLength:route.length,buffer:await q('#view').evaluate(c=>[c.width,c.height]),checkpoints:{}};
 runs.checkpoints['0m']=await snap('0m');console.log(quality,'0m');
 // Continuous drive. No scripted position, actor injection, camera changes or teleports.
 const distance=target=>p.waitForFunction(([x,y,d])=>{const a=document.querySelector('[data-city-player=mini]').getAttribute('transform').match(/-?\d+(?:\.\d+)?/g).map(Number);return Math.hypot(a[0]-x,a[1]-y)>=d},[xy[0],xy[1],mapProjection.scale*target],{polling:'raf',timeout:240000});
 await p.evaluate(()=>{window.routeDT=[];window.recordRoute=true;let last;const f=t=>{if(window.recordRoute){if(last!=null)window.routeDT.push(t-last);last=t}else last=null;requestAnimationFrame(f)};requestAnimationFrame(f)});
 await p.keyboard.down('w');
 for(const d of [30,75]){await distance(d);await p.evaluate(()=>window.recordRoute=false);const shot=await snap(d+'m');const pos=nums(shot.pose);shot.distance=+(Math.hypot(pos[0]-xy[0],pos[1]-xy[1])/mapProjection.scale).toFixed(1);runs.checkpoints[d+'m']=shot;console.log(quality,d,shot);await p.evaluate(()=>window.recordRoute=true)}
 await p.waitForFunction(()=>window.routeDT.length>=64,null,{polling:'raf',timeout:240000});await p.keyboard.up('w');const dt=await p.evaluate(()=>{window.recordRoute=false;return window.routeDT});const sort=dt.filter(v=>v>0).sort((a,b)=>a-b);assert.ok(sort.length>=60,'enough gameplay frames: '+sort.length);const pct=n=>Math.round(sort[Math.ceil(sort.length*n)-1]*10)/10;
 Object.assign(runs,{frames:sort.length,p50Ms:pct(.50),p95Ms:pct(.95),rawMs:dt,errors,network});
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await writeFile(join(dir,'route.json'),JSON.stringify(results,null,2));await c.close();console.log(quality,'p50',runs.p50Ms,'p95',runs.p95Ms,sort.length);
}}finally{await browser.close();await new Promise(r=>server.close(r))}
