// Exact self-contained release: public game actions and on-screen state only.
import { chromium } from "playwright-core";
import {pathToFileURL} from "node:url";
import {resolve,join} from "node:path";
import {mkdir,readFile} from "node:fs/promises";
import assert from "node:assert/strict";
const out=process.env.ELDARHANKA_QA_OUT,timeout=120000;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
try{
 const ctx=await browser.newContext({viewport:{width:760,height:480},deviceScaleFactor:1,reducedMotion:"reduce"});
 const errors=[],external=[];await ctx.route(/^https?:\/\//i,r=>{external.push(r.request().url());return r.abort()});
 const p=await ctx.newPage();p.setDefaultTimeout(timeout);
 p.on("pageerror",e=>errors.push(e.message));p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
 const q=s=>p.locator(s),wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout,polling:"raf"});
 const mode=m=>wait(v=>document.body.dataset.state===v,m);
 await p.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||"dist/ELDARHANKA.html")).href);
 await q("#start:enabled").waitFor();assert.ok((await q("#version").innerText()).includes("V"+JSON.parse(await readFile(new URL("../package.json",import.meta.url),"utf8")).version));
 await q(".rt-trigger").click();await q("[data-quality=eco]").click();await q(".rt-trigger").click();
 await q("[data-map-mode=city]").click();await q("#start:enabled").click();
 await mode("drive");await p.keyboard.press("e");await mode("foot");await p.keyboard.press("g");
 await q("#mobility-dialog[open]").waitFor();
 const labels=await q(".mb-choice-stats b").allInnerTexts();assert.deepEqual(labels,["60 км/ч","91 км/ч","143 км/ч"]);
 const kind=process.env.WHEELIE_RIDE||"scooter";
 const choice=q('[data-mobility-choice="'+kind+'"]'),early=process.env.WHEELIE_IMMEDIATE_GAS==="1";
 // Deterministically reproduce W arriving between the real choice click
 // and the queued native close event. This uses the regular keyboard
 // handler, not a velocity write; the default run uses only real input.
 if(early)await choice.evaluate(button=>button.addEventListener("click",()=>{
   if(!document.querySelector("#mobility-dialog").open&&document.body.dataset.state==="mobility"){
     document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"w",code:"KeyW",bubbles:true}));
   }
 },{once:true}));
 await choice.click();await mode("mobility");
 const init=await q('[data-city-player="mini"]').getAttribute("transform");
 if(!early)await p.keyboard.down("w");await wait(()=>+document.querySelector(".mb-speed strong").textContent>=15);
 await p.keyboard.down("j");
 await wait(()=>{const n=document.querySelector(".mb-manual-readout").textContent;return parseFloat(n)>=0.7&&parseFloat(n.split("·")[1])>=4});
 const stats=await q(".mb-manual-readout").innerText();
 const raised=out?p.screenshot({timeout}):null;
 await p.keyboard.up("j");await wait(()=>+document.querySelector(".mb-score-row strong").textContent.replace(/\s/g,"")>0);
 const points=await q(".mb-score-row strong").innerText(),speed=await q(".mb-speed strong").innerText();
 await p.keyboard.up("w");
 assert.notEqual(await q('[data-city-player="mini"]').getAttribute("transform"),init);
 if(out){await mkdir(out,{recursive:true});const {writeFile}=await import("node:fs/promises");await writeFile(join(out,"wheelie-"+kind+".png"),await raised);}
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log(JSON.stringify({kind,early,stats,points,speed,labels,errors,external}));
 await ctx.close();
}finally{await browser.close()}
