/** Black-box smoke of the finite city and mobility; run against exact offline HTML. */
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve,join } from "node:path";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const output=process.env.ELDARHANKA_QA_OUT;
const timeout=180_000;
try{
  const ctx=await browser.newContext({viewport:{width:960,height:640},reducedMotion:"reduce"});
  const network=[],errors=[];
  await ctx.route(/^https?:\/\//i,async r=>{network.push(r.request().url());await r.abort()});
  const page=await ctx.newPage();page.setDefaultTimeout(timeout);
  page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,500))});
  const q=s=>page.locator(s),click=s=>q(s).click(),press=k=>page.keyboard.press(k);
  const mode=s=>page.waitForFunction(v=>document.body.dataset.state===v,s,{timeout});
  const photo=async filename=>{if(output){await mkdir(output,{recursive:true});await page.screenshot({path:join(output,filename+".png"),timeout})}};
  const marker=()=>q('[data-city-player="mini"]').getAttribute("transform");
  async function held(key,fn){
    await page.keyboard.down(key);try{await page.waitForFunction(fn,null,{timeout,polling:100})}finally{await page.keyboard.up(key)}
  }
  await page.goto(pathToFileURL(resolve(process.env.ELDARHANKA_HTML||"dist/ELDARHANKA.html")).href);
  await page.waitForSelector("#start:enabled");
  await click('[data-map-mode="city"]');
  await page.waitForFunction(()=>document.querySelector("#start").textContent==="Выехать в город"&&!document.querySelector("#start").disabled);
  await click("#start");await mode("drive");await page.waitForSelector("#citymap-toggle");
  assert.equal(await q('[data-map-mode="city"]').getAttribute("aria-pressed"),"true");
  assert.equal(Number(await q("#kmh").textContent()),0);
  const spawn=await marker();
  assert.ok(spawn);
  await photo("01-city-spawn");
  await press("n");await page.waitForSelector("#citymap-dialog[open]");await mode("paused");
  await click('[data-city-destination="coffee-north"]');
  assert.equal(await q('[data-city-destination="coffee-north"]').getAttribute("aria-pressed"),"true");
  assert.ok((await q("#citymap-dialog .cm-route-line").getAttribute("d")).length>20);
  assert.equal(await marker(),spawn,"Navigation must not teleport the driver");
  await photo("02-city-route");
  await press("Escape");await mode("drive");
  if(!(await q("#sound").getAttribute("aria-pressed")))await click("#sound");
  await held("w",()=>Number(document.querySelector("#kmh").textContent)>=24);
  assert.notEqual(await marker(),spawn,"Actual driving changes the position");
  await photo("03-city-moving");
  await press("c");await press("c");
  assert.match(await q("#cam").getAttribute("title"),/Из салона/);
  await photo("04-city-cockpit");
  await press("r");await page.waitForFunction(()=>Number(document.querySelector("#kmh").textContent)===0);
  await press("e");await mode("foot");await page.waitForSelector("#mobility-open");
  const parked=await marker();
  await photo("05-city-foot");
  await press("g");await page.waitForSelector("#mobility-dialog[open]");
  await click('[data-mobility-choice="chair"]');await mode("mobility");await page.waitForSelector("#mobility-hud");
  await photo("06-city-mobility");
  await page.keyboard.down("Shift");
  try{await held("w",()=>Number(document.querySelector(".mb-speed strong").textContent)>=9)}finally{await page.keyboard.up("Shift")}
  assert.notEqual(await marker(),parked);
  await photo("07-city-turbo");
  await held("s",()=>Number(document.querySelector(".mb-speed strong").textContent)<=1);
  await page.waitForTimeout(400);
  await press("e");
  await mode("foot");
  assert.notEqual(await marker(),parked,"Remote dismount is at the rider, not the parked vehicle");
  await photo("08-city-dismount");
  await press("Escape");await mode("paused");await click("#back");await mode("menu");
  await click('[data-map-mode="highway"]');
  await page.waitForFunction(()=>document.querySelector("#start").textContent==="На парковку"&&!document.querySelector("#start").disabled);
  await click("#start");await mode("walk");assert.equal(await q("#citymap-toggle").isVisible(),false);
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log("Actual city selection, route without teleport, driving, native cockpit, foot, turbo mobility dismount, highway return; zero page/network errors.");
  await ctx.close();
}finally{await browser.close()}
