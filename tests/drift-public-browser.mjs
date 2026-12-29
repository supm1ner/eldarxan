/** Exact offline HTML by localhost. Only ordinary player input, no pose or speed writes.
 * Continuous public minimap/HUD samples estimate baseline chassis angle from trajectory.
 * The new HUD reports actual signed CG/velocity angle and rear contact slip independently.
 * Optional screencast captures real rendered frames, no generated images or sound. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const html=await readFile(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html'));
const out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/drift-browser');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const server=createServer((req,res)=>{if(req.url!=='/ELDARHANKA.html'){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html)});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/ELDARHANKA.html';
const timeout=180000,trace=JSON.parse(process.env.DRIFT_TRACE||'{"kmh":70,"turn":"left","entrySec":0.42,"holdSec":1.0,"catchSec":0.33,"settleSec":1.0}');
const run={inputSha256:createHash('sha256').update(html).digest('hex'),trace,viewport:[960,600],quality:'eco',runs:{}};
try{for(const scenario of (process.env.DRIFT_SCENES||'city,highway').split(',')){
 const mobile=scenario==='touch',city=scenario!=='highway',ctx=await browser.newContext({viewport:{width:960,height:600},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:'reduce'}),p=await ctx.newPage(),errors=[],network=[];
 p.setDefaultTimeout(timeout);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});await ctx.route(/^https?:\/\//i,r=>{if(r.request().url()===url)return r.continue();network.push(r.request().url());return r.abort()});
 const q=s=>p.locator(s),click=s=>mobile?q(s).tap():q(s).click(),mode=s=>p.waitForFunction(v=>document.body.dataset.state===v,s,{timeout});
 const frame=n=>p.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f)}),n);
 const wait=fn=>p.waitForFunction(fn,null,{timeout,polling:'raf'});
 await p.goto(url);if(await q('#net-entry').isVisible())await q('#net-solo').click();await q('#start:enabled').waitFor();await mode('menu');assert.match(await q('#garage-name').innerText(),/BMW/i);
 await click('.rt-trigger');await click('[data-quality=eco]');await click('.rt-trigger');
 if(city){await click('[data-map-mode=city]');await q('#start:enabled').waitFor();}
 await click('#start');
 if(!city){await mode('walk');await p.keyboard.down('w');try{await wait(()=>!document.querySelector('#enter').disabled)}finally{await p.keyboard.up('w')}await click('#enter');}
 await mode('drive');if(city)await q('#citymap-toggle').waitFor();await frame(3);
 // Observes rendered frame intervals and reads only public text/ARIA/markers. Runtime game unaffected.
 await p.evaluate(()=>{let prev,t=0;window.qaDriftFrames=[];window.qaPhase='accelerate';const tick=now=>{if(prev!==undefined)t+=Math.min(.14,Math.max(0,now-prev)/1000);prev=now;const score=document.querySelector('#score'), marker=document.querySelector('[data-city-player=mini]');window.qaDriftFrames.push({t,now,phase:window.qaPhase,kmh:+document.querySelector('#kmh').textContent,notice:document.querySelector('#event').textContent,points:+document.querySelector('#points').textContent.replace(/\s/g,''),place:document.querySelector('#place').textContent,marker:marker?.getAttribute('transform')??null,state:score?.dataset.driftState??null,angle:score?.dataset.driftAngle==null?null:Number(score.dataset.driftAngle),slip:score?.dataset.driftSlip==null?null:Number(score.dataset.driftSlip),distance:score?.dataset.driftDistance==null?null:Number(score.dataset.driftDistance),segments:score?.dataset.driftSegments==null?null:Number(score.dataset.driftSegments)});if(window.qaDriftFrames.length<2000)requestAnimationFrame(tick)};requestAnimationFrame(tick)});
 const phase=tag=>p.evaluate(tag=>{window.qaPhase=tag;return window.qaDriftFrames.at(-1)?.t??0},tag);
 const elapsed=async seconds=>{const at=await p.evaluate(()=>window.qaDriftFrames.at(-1)?.t||0);await p.waitForFunction(end=>(window.qaDriftFrames.at(-1)?.t??0)>=end,at+seconds,{timeout,polling:'raf'})};
 const screenshots=[],capture=async name=>{await p.screenshot({path:join(out,scenario+'-'+name+'.png'),timeout});screenshots.push(scenario+'-'+name+'.png')};
 const cdp=await ctx.newCDPSession(p);const held=new Set(),touchIds={w:1,a:2,d:3,Space:4},mapKeys={w:'KeyW',a:'KeyA',d:'KeyD',Space:'Space'},coords={};
 if(mobile){for(const [key,code] of Object.entries(mapKeys)){const b=await q(`#touch [data-key=${code}]`).boundingBox();assert.ok(b);coords[key]={x:b.x+b.width/2,y:b.y+b.height/2,id:touchIds[key]}}}
 async function controls(add=[],remove=[]){for(const key of remove)if(held.delete(key)){if(!mobile)await p.keyboard.up(key)}for(const key of add)if(!held.has(key)){held.add(key);if(!mobile)await p.keyboard.down(key)}if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:held.size?'touchStart':'touchEnd',touchPoints:[...held].map(k=>coords[k])})}
 let frames=[];if(process.env.DRIFT_RECORD==='1'&&ctx){cdp.on('Page.screencastFrame',async m=>{try{await cdp.send('Page.screencastFrameAck',{sessionId:m.sessionId});if(frames.length<240)frames.push({data:m.data,time:m.metadata.timestamp});}catch{}});}
 await controls(['w']);
 if(!city)await wait(()=>/МКАД|КОФЕМАНИЯ/.test(document.querySelector('#place').textContent));
 // At a normal start and no position injection. Speed is observed via public HUD.
 await p.waitForFunction(kmh=>Number(document.querySelector('#kmh').textContent)>=kmh,trace.kmh,{timeout,polling:'raf'});
 await phase('before');if(process.env.DRIFT_RECORD==='1')await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:960,maxHeight:600,everyNthFrame:1});
 const turn=trace.turn==='right'?'d':'a',opposite=turn==='a'?'d':'a';
 await phase('entry');await controls([turn,'Space']);await elapsed(trace.entrySec);
 await phase('hold');await controls([],['Space']);await elapsed(trace.holdSec);
 // screenshot each state after controlled controls rather than changing pose;
 // JPEG screencast frames above capture the continuous approach.
 await phase('catch');await controls([opposite],[turn]);await elapsed(trace.catchSec);
 await phase('recover');await controls([],[opposite]);await elapsed(trace.settleSec);
 await controls([],['w']);await phase('release');await frame(2);if(process.env.DRIFT_RECORD==='1')await cdp.send('Page.stopScreencast');
 const all=await p.evaluate(()=>window.qaDriftFrames);const active=all.filter(f=>!['accelerate'].includes(f.phase));
 const degrees=(rad)=>rad*180/Math.PI,wrap=a=>((a+540)%360+360)%360-180;
 let last;for(const m of active){if(city&&m.marker){const v=m.marker.match(/-?\d+(?:\.\d+)?/g).map(Number);if(last){const dx=v[0]-last[0],dy=v[1]-last[1];m.trajectoryAngle=Math.hypot(dx,dy)>.045?wrap(degrees(Math.atan2(dx,-dy))-v[2]):null}last=v}}
 const peak=Math.max(0,...active.map(f=>Math.abs(f.angle??f.trajectoryAngle??0))),scoreStates=[...new Set(active.map(f=>f.state))],notices=[...new Set(active.map(f=>f.notice).filter(Boolean))];
 const scored=active.some(f=>f.state==='scoring'||/Дрифт|Занос/i.test(f.notice))&&Math.max(...active.map(f=>f.points))>active[0].points;
 const progress=active.some(f=>f.marker!==active[0].marker),rearMax=Math.max(0,...active.map(f=>Math.abs(f.slip||0))),distMax=Math.max(0,...active.map(f=>f.distance||0));
 await capture('after-recovery');
 if(frames.length){const folder=join(out,scenario+'-screencast');await mkdir(folder,{recursive:true});await Promise.all(frames.map((f,i)=>writeFile(join(folder,String(i).padStart(4,'0')+'.jpg'),Buffer.from(f.data,'base64'))));await writeFile(join(folder,'times.json'),JSON.stringify(frames.map(f=>f.time)));}
 run.runs[scenario]={errors,network,peakAngleDeg:peak,rearMax,distMax,scoreStates,notices,scored,progress,activeFrames:active.length,scoreStart:active[0]?.points,scoreEnd:active.at(-1)?.points,screenshots,screenFrames:frames.length,frames:all};
 console.log(scenario,JSON.stringify(Object.fromEntries(Object.entries(run.runs[scenario]).filter(([k])=>k!=='frames'))));await writeFile(join(out,'actual-drift.json'),JSON.stringify(run,null,2));
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.ok(active.length>6,'continuous gameplay sample expected');if(city)assert.ok(progress,'actual car moved');
 if(process.env.DRIFT_REQUIRE==='1'){assert.ok(scored,`no actual drift score ${scenario}`);assert.ok(peak>=10,`body vs travel angle too small in ${scenario}: ${peak}`);assert.ok(active.some(f=>Math.abs(f.angle??0)<8&&f.phase==='recover'),`drift did not catch in ${scenario}`)}
 await ctx.close();
}}finally{await browser.close();await new Promise(r=>server.close(r))}
