/** Two independent browser contexts use the real server and the shipped HTML.
 * Start python3 multiplayer/tests/serve_game.py after npm run offline.
 * CHROMIUM=/path/to/chromium node tests/shared-drive-browser.mjs
 * Never writes position, adds a fake user or overrides the game clock. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const url=process.env.QA_GAME_URL||'http://127.0.0.1:18625/',out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/online-qa'),timeout=90000;
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling','--renderer-process-limit=3']});
await mkdir(out,{recursive:true});
const report={city:{},highway:{},stages:[],errors:[]},ctxs=[];
const log=x=>{report.stages.push(x);console.log(x)},wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,msg,limit=timeout){const end=Date.now()+limit;while(Date.now()<end){const v=await f();if(v)return v;await wait(125)}throw Error('Timed out: '+msg)}
async function client(n){
  const c=await b.newContext({viewport:{width:720,height:480},deviceScaleFactor:1,reducedMotion:'reduce'});ctxs.push(c);
  await c.addInitScript(()=>{try{localStorage.setItem('eldarhanka:display:1','eco')}catch{}});
  const p=await c.newPage();p.setDefaultTimeout(timeout);
  const w={c,p,n,wel:[],sent:null,snap:null,ws:0};p.on('pageerror',e=>report.errors.push(String(e)));
  p.on('websocket',s=>{w.ws++;s.on('framesent',m=>{try{const d=JSON.parse(m.payload);if(d.type==='state')w.sent=d}catch{}});
    s.on('framereceived',m=>{try{const d=JSON.parse(m.payload);if(d.type==='welcome')w.wel.push(d);if(d.type==='snapshot')w.snap=d}catch{}})});
  return w;
}
async function enter(w){
 const {p,n}=w;await p.goto(url,{waitUntil:'domcontentloaded'});await p.locator('#net-nick').waitFor();
 assert.equal(w.ws,0);await p.locator('#net-go').click();assert.ok((await p.locator('#net-error').innerText()).length>0);await p.locator('#net-nick').fill(n);await p.locator('#net-go').click();
 await until(()=>w.wel.length,n+' handshake');await p.locator('#start:enabled').waitFor();
 if(n==='Восток'){await p.locator('#car-prev').click();await p.locator('[data-paint]').nth(1).click()}
 assert.equal(await p.locator('[data-map-mode=city]').getAttribute('aria-pressed'),'true');await p.locator('#start').click();
 await mode(w,'drive');await until(()=>w.sent?.world==='city',n+' driving in city');log(n+' entered city');
}
const mode=(w,name)=>w.p.locator('body[data-state='+name+']').waitFor({state:'attached'});
const peers=w=>w.snap?.players??[];const who=(w,n)=>peers(w).find(p=>p.nick===n);
const d=(x,y)=>Math.hypot(x.x-y.x,x.z-y.z);
async function count(w,n){await until(async()=>w.snap&&peers(w).length===n-1&&(await w.p.locator('#net-caption').textContent()).includes('· '+n),w.n+' real people count '+n)}
async function move(w,watch,meters){const orig={...who(watch,w.n)};await w.p.keyboard.down('w');try{await until(()=>{const q=who(watch,w.n);return q&&d(orig,q)>=meters&&q.speed>0},'other client receives movement')}finally{await w.p.keyboard.up('w')}return d(orig,who(watch,w.n));}
async function highway(w){const p=w.p;await p.keyboard.press('Escape');await p.locator('#back').click();await p.locator('[data-map-mode=highway]').click();await p.locator('#start:enabled').waitFor();await p.locator('#start').click();await mode(w,'walk');
 await p.keyboard.down('w');try{await p.locator('#enter:enabled').waitFor()}finally{await p.keyboard.up('w')}await p.locator('#enter').click();await mode(w,'drive');await p.keyboard.down('w');try{await until(()=>w.sent?.world==='highway','actual exit from garage to highway')}finally{await p.keyboard.up('w')}
}
try{
 const a=await client('Север'),z=await client('Восток');
 await enter(a);await count(a,1);assert.deepEqual(peers(a),[]);log('No fake players on an empty road');
 await enter(z);await Promise.all([count(a,2),count(z,2)]);assert.notEqual(a.wel[0].id,z.wel[0].id);assert.equal(who(a,z.n).id,z.wel[0].id);assert.equal(who(z,a.n).id,a.wel[0].id);
 report.city.spawnSeparation=d(a.sent,z.sent);report.city.movedMeters=await move(z,a,10);await until(()=>a.p.locator('#net-nametags span').evaluateAll(els=>els.some(e=>e.textContent==='Восток'&&!e.hidden)),'visible world nametag');
 await a.p.screenshot({path:out+'/two-drivers.png',timeout:15000});await a.p.locator('#net-badge').click();const rows=await a.p.locator('#net-people li').allInnerTexts();assert.equal(rows.length,2);assert.ok(rows.some(x=>x.includes('Восток'))&&rows.some(x=>x.includes('Север')));report.city.roster=rows;await a.p.locator('#net-close-list').click();log('City: both players saw each other, visible second car/name moved with real keyboard input');
 await highway(z);await Promise.all([count(a,1),count(z,1)]);await highway(a);await Promise.all([count(a,2),count(z,2)]);report.highway.movedMeters=await move(z,a,8);log('Highway works independently from the city and replicates real movement');
 await z.c.close();await count(a,1);assert.equal(await a.p.locator('#net-nametags span:not([hidden])').count(),0);log('Closing a client removes its car');
 const z2=await client('Восток');await enter(z2);assert.notEqual(z.wel[0].id,z2.wel[0].id);await count(a,1);await z2.p.reload();await z2.p.locator('#net-nick').waitFor();assert.equal(await z2.p.locator('#net-nick').inputValue(),z2.n);await z2.p.locator('#net-solo').click();assert.equal(await z2.p.locator('#net-caption').textContent(),'Соло');log('Rejoin and editable remembered nick, solo fallback');
 await Promise.all([a.c.close(),z2.c.close()]);
 if(!process.env.QA_SKIP_FILE){const f=await client('offline');await f.p.goto(pathToFileURL(resolve('dist/ELDARHANKA.html')).href,{waitUntil:'domcontentloaded'});await f.p.locator('#start:enabled').waitFor();assert.equal(await f.p.locator('#net-caption').textContent(),'Соло');await f.p.locator('[data-map-mode=city]').click();await f.p.locator('#start:enabled').waitFor();await f.p.locator('#start').click();await mode(f,'drive');assert.equal(f.ws,0);log('Portable offline file enters playable city without WebSocket')}
 assert.deepEqual(report.errors,[]);report.ok=true;
}finally{await writeFile(out+'/browser.json',JSON.stringify(report,null,2));await b.close();console.log(JSON.stringify(report))}
