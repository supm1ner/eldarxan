// Offline conversion of the original office's authored CanvasTexture screens.
// Usage: node scripts/office/bake-screens.mjs /path/to/original /tmp/plates
import fs from 'node:fs';import path from 'node:path';import {chromium} from 'playwright-core';
const [src,out]=process.argv.slice(2),recipe=fs.readFileSync(path.join(src,'interior.js'),'utf8');
const code=recipe.slice(recipe.indexOf('function paint('),recipe.indexOf('function surface('))
.replace(/const t=new T.CanvasTexture\(canvas\)[^}]+?return t/s,'return canvas');
const logo='data:image/png;base64,'+fs.readFileSync(path.join(src,'mark.png')).toString('base64');
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']});
try{const p=await b.newPage();const plates=await p.evaluate(async({code,logo})=>{
 const im=new Image();im.src=logo;await im.decode();let seed=145;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
 const display=Function(code+';return display;')();return Object.fromEntries(['Menu','Desktop','Presentation','Charts','Editor'].map(k=>[k,display(k,im).toDataURL()]));
},{code,logo});fs.mkdirSync(out,{recursive:true});for(const [k,v] of Object.entries(plates))fs.writeFileSync(path.join(out,k+'.png'),Buffer.from(v.split(',')[1],'base64'));}finally{await b.close()}
