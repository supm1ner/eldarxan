/** Real standalone release, immutable local HTTP; no camera/pose/control state injection. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';import {createServer} from 'node:http';
import {mapProjection} from '../src/citymap-view.ts';import {CITY_MAP} from '../src/citymap.ts';
const html=await readFile(resolve(process.env.ELDARHANKA_HTML||'dist/ELDARHANKA.html')),out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/storefront');
await mkdir(out,{recursive:true});const server=createServer((req,res)=>{if(req.url!=='/ELDARHANKA.html'){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});res.end(html)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/ELDARHANKA.html';
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const report={};try{for(const mobile of [false,true]){
 const name=mobile?'mobile':'desktop',viewport=mobile?{width:390,height:844}:{width:1280,height:800};
 const c=await b.newContext({viewport,deviceScaleFactor:1,reducedMotion:'reduce',isMobile:mobile,hasTouch:mobile}),p=await c.newPage(),errors=[],network=[];
 p.setDefaultTimeout(180000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await c.route(/^https?:\/\//i,r=>{if(r.request().url()===url)return r.continue();network.push(r.request().url());return r.abort()});
 const q=s=>p.locator(s),tap=s=>mobile?q(s).tap():q(s).click(),mode=v=>p.waitForFunction(v=>document.body.dataset.state===v,v);
 const raf=n=>p.evaluate(n=>new Promise(r=>{const f=()=>--n?requestAnimationFrame(f):r();requestAnimationFrame(f)}),n),shot=async tag=>{await raf(3);assert.deepEqual(errors,[]);await p.screenshot({path:join(out,name+'-'+tag+'.png')})};
 await p.goto(url);if(await q('#net-entry').isVisible())await q('#net-solo').click();await q('#start:enabled').waitFor();await mode('menu');assert.match(await q('#garage-name').innerText(),/BMW/i);assert.equal(await q('#city-departure').isVisible(),false);
 if(!mobile){await tap('.rt-trigger');await tap('[data-quality=clear]');await tap('.rt-trigger')}
 await tap('[data-map-mode=city]');const target='[data-city-departure=univermag]';await q(target).waitFor();assert.equal(await q('[data-city-departure=mkad]').getAttribute('aria-pressed'),'true');await tap(target);
 assert.equal(await q(target).getAttribute('aria-pressed'),'true');await q('#start:enabled').waitFor();await tap('#start');await mode('drive');await q('#citymap-toggle').waitFor();
 const marker=()=>q('[data-city-player=mini]').getAttribute('transform');const start=await marker(),xy=start.match(/-?\d+(?:\.\d+)?/g).map(Number),point=mapProjection.unproject({x:xy[0],y:xy[1]}),lot=CITY_MAP.landmarks.find(p=>p.id==='univermag').parking.center;
 const d=Math.hypot(point.x-lot.x,point.z-lot.z);assert.ok(d<60,'real public map spawn must be on the store lot: '+d);assert.equal(+(await q('#kmh').textContent()),0);
 await shot('univermag');console.log(name,'real parking',point,d);
 if(!mobile){
  await p.keyboard.press('f');await shot('headlights-off');await p.keyboard.press('f');
  await p.keyboard.press('c');await p.keyboard.press('c');await raf(6);assert.match(await q('#cam').getAttribute('title'),/Из салона/);await q('#minifuse-dashboard').waitFor();await shot('bmw-minifuse');await p.keyboard.press('c');
  await p.keyboard.press('e');await mode('foot');await q('#enter:enabled').waitFor();await shot('on-foot');await tap('#enter');await mode('drive');
  await p.keyboard.down('w');try{await p.waitForFunction(()=>Number(document.querySelector('#kmh').textContent)>=12)}finally{await p.keyboard.up('w')}
 }else{
  const k=q('#touch [data-key=KeyW]'),box=await k.boundingBox();assert.ok(box&&box.x>=0&&box.y+box.height<=viewport.height+1);
  const cdp=await c.newCDPSession(p);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  try{await p.waitForFunction(()=>Number(document.querySelector('#kmh').textContent)>=7)}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
 }
 await raf(4);assert.notEqual(await marker(),start);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);report[name]={point,d,errors,network,moved:await marker()};await c.close();
}await writeFile(join(out,'actual-storefront.json'),JSON.stringify(report,null,2));console.log('Real desktop/mobile public storefront start, walk, BMW native MiniFuse and ordinary drive: PASS');
}finally{await b.close();await new Promise(r=>server.close(r))}
