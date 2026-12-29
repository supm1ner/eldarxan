import { build } from 'vite';
import { chromium } from 'playwright-core';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const out=resolve(process.env.ELDARHANKA_QA_OUT||'dist/fixture');await mkdir(out,{recursive:true});
const result=await build({configFile:false,publicDir:false,logLevel:'error',build:{target:'esnext',write:false,rollupOptions:{input:resolve('tests/graphics-city-fixture.ts'),output:{inlineDynamicImports:true}}}});
const outputs=Array.isArray(result)?result.flatMap(x=>x.output):result.output;
const chunk=outputs.find(x=>x.type==='chunk');const store=(await readFile('public/models/univermag-kostroma-night-batched.glb')).toString('base64');
const kind=process.env.ELDARHANKA_FIXTURE||'business';const filename=join(out,'scene-fixture-'+kind+'.html');await writeFile(filename,`<!doctype html><meta charset=utf-8><style>body{margin:0;background:#111b23;color:white;font:14px sans-serif}canvas{display:block;width:1000px;height:620px}p{margin:8px 12px}</style><canvas></canvas><p>ELDARHANKA 0.4.6 • ${kind==='univermag'?'около универмага, контрольный ракурс с настоящей парковки':'контрольный ракурс реального городского рендера, отдельно от игрового интерфейса'}</p><script>window.fixtureStore=${JSON.stringify(store)};window.fixtureKind=${JSON.stringify(kind)};</script><script type=module>${chunk.code.replaceAll('</script','<\\/script')}</script>`);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{const c=await browser.newContext({viewport:{width:1000,height:656},reducedMotion:'reduce'});const errors=[],requests=[];await c.route(/^https?:\/\//i,async r=>{requests.push(r.request().url());await r.abort()});const p=await c.newPage();p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,2000))}});await p.goto(pathToFileURL(filename).href);await p.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:180000});assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await p.screenshot({path:join(out,kind==='univermag'?'univermag-parking-fixture.png':'city-business-fixture.png')});console.log('Real source fixture',await p.locator('body').evaluate(e=>({...e.dataset})));await c.close()}finally{await browser.close()}
