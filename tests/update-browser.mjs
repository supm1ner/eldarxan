/**
 * Black-box offline HTML smoke. Run after npm run offline:
 *   CHROMIUM=/usr/bin/chromium node tests/update-browser.mjs
 * Optional ELDARHANKA_HTML (file path), ELDARHANKA_QA_OUT (screenshots folder).
 * ELDARHANKA_LOCAL_HTTP=1 serves those same bytes on a temporary loopback origin.
 * A fresh, temporary browser context is essential: no real user save or profile.
 */
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createServer } from "node:http";

const gameFile = resolve(process.env.ELDARHANKA_HTML || "dist/ELDARHANKA.html");
const output = process.env.ELDARHANKA_QA_OUT;
const timeout = 180_000;
const PROGRESS = "eldarhanka:garage:1";
const PROFILE = "eldarhanka-01";
const day = new Date().toISOString().slice(0,10);
const server=process.env.ELDARHANKA_LOCAL_HTTP==="1"?createServer(async(req,res)=>{
  if(req.url!=="/ELDARHANKA.html"){res.writeHead(404).end();return;}
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(await readFile(gameFile));
}):null;
if(server) await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const localOrigin=server?`http://127.0.0.1:${server.address().port}`:null;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader","--use-angle=swiftshader"],
});
try {
  const context = await browser.newContext({
    viewport:{width:960,height:640},
    acceptDownloads:true,
    reducedMotion:"reduce",
  });
  const network = [];
  // This is genuinely usable offline: any HTTP request fails.
  await context.route(/^https?:\/\//i, async route=>{
    if(localOrigin&&new URL(route.request().url()).origin===localOrigin){await route.continue();return;}
    network.push(route.request().url());
    await route.abort();
  });
  // Synthetic balance for purchase-path coverage, ONLY this disposable context.
  // The save survives reload; no monkey-patching physics, DOM, or game state.
  await context.addInitScript(({key, day, localOrigin})=>{
    if ((location.protocol === "file:" || location.origin===localOrigin) && !localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({
        v:1, coins:150, earned:150, cars:{}, bestSeries:0, passes:0, slides:0,
        lab:{day,round:0,bonus:0}
      }));
    }
  }, {key:PROGRESS,day,localOrigin});
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  page.setDefaultNavigationTimeout(timeout);
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,600))});
  const locator = s => page.locator(s);
  const read = key => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const mode = name => page.waitForSelector('body[data-state="'+name+'"]',{state:"attached"});
  const ready = async()=>{
    if(await locator("#net-entry").isVisible())await locator("#net-solo").click();
    await page.waitForSelector("#start:enabled");
    assert.match(await locator("#start").innerText(),/На парковку/u);
    await mode("menu");
  };
  const screenshot = async label => {
    if(!output)return;
    await mkdir(output,{recursive:true});
    await page.screenshot({path:join(output,label+".png"),timeout});
  };
  const press = key => page.keyboard.press(key);
  const heldUntil=async(key,condition)=>{
    await page.keyboard.down(key);
    try {await page.waitForFunction(condition,null,{timeout,polling:100})}
    finally {await page.keyboard.up(key)}
  };
  const click = sel => locator(sel).click();
  await page.goto(localOrigin?localOrigin+"/ELDARHANKA.html":pathToFileURL(gameFile).href);
  await ready();
  let s=await read(PROFILE);
  const first=s.car, firstName=await locator("#garage-name").innerText();
  if(!s.mute)await click("#sound");
  const ids=new Set([first]),names=new Set([firstName]);
  for(let i=0;i<4;i++){
    await click("#car-next");
    ids.add((await read(PROFILE)).car);
    names.add(await locator("#garage-name").innerText());
    if((await read(PROFILE)).car==="civic") await screenshot("00-original-civic");
  }
  assert.equal(ids.size,5,"Five distinct cars");
  assert.ok(ids.has("civic")&&names.has("Honda Civic EG"));
  assert.equal(names.size,5,"Five distinct names");
  await click("#car-next");
  assert.equal((await read(PROFILE)).car,first,"Car carousel wraps");
  await click('[data-paint="#8e1e38"]');
  assert.equal(await locator('[data-paint="#8e1e38"]').getAttribute("aria-pressed"),"true");
  assert.equal((await read(PROFILE)).paints[first],"#8e1e38");
  await click("#workshop");
  await page.waitForSelector("#eg-workshop[open]");
  const beforeBuy=(await read(PROGRESS)).coins;
  await click('[data-part="engine"]');
  const tuned=await read(PROGRESS);
  assert.equal(tuned.cars[first].engine,1);
  assert.equal(tuned.coins,beforeBuy-24);
  await screenshot("01-workshop");
  // Escape closes only the dialog, not the underlying game screen.
  await press("Escape");
  await page.waitForSelector("#eg-workshop",{state:"hidden"});
  await mode("menu");

  await click("#car-next");
  const second=(await read(PROFILE)).car;
  assert.notEqual(second,first);
  const secondName=await locator("#garage-name").innerText();
  // Playwright's input operation targets the real native color control.
  await locator("#paint-picker").fill("#173b72");
  assert.equal((await read(PROFILE)).paints[second],"#173b72");
  assert.equal((await read(PROFILE)).paints[first],"#8e1e38");
  await click("#workshop");
  assert.equal(await locator('[data-part="engine"]').innerText(),"₿ 24","Unmodified engine on the second car");

  await locator(".eg-tabs button").filter({hasText:"P2P-тренажёр"}).click();
  await page.waitForSelector(".eg-chart svg");
  async function choose(right) {
    // Follow visible lesson samples (screen-reader description), not a hidden answer.
    const desc=await locator(".eg-chart svg").getAttribute("aria-label");
    const nums=desc.match(/-?\d+\.\d+/g).map(Number);
    assert.equal(nums.length,5);
    const up=nums.at(-1)>nums[0];
    const choice=up===right?0:1;
    await locator(".eg-guess button").nth(choice).click();
    await page.waitForSelector(".eg-next-btn");
    await click(".eg-next-btn");
  }
  const initial=(await read(PROGRESS)).coins;
  await choose(false);
  assert.equal((await read(PROGRESS)).coins,initial,"Wrong answer never risks balance");
  for(let i=0;i<5;i++) await choose(true);
  const learned=await read(PROGRESS);
  assert.equal(learned.lab.bonus,9,"Lesson rewards capped per day");
  assert.equal(learned.coins,initial+9,"Reward is a small non-staked earned bonus");
  assert.equal(learned.lab.round,6);
  assert.match(await locator(".eg-note").innerText(),/ставок, потерь и реальных денег нет/i);
  await screenshot("02-chart-practice");
  await click(".eg-close");
  await screenshot("03-garage");

  await click(".rt-trigger");
  // The actual quality control must resize WebGL (not just recolor a button).
  const budgetButton=m=>locator(`[data-quality="${m}"]`);
  assert.equal(await budgetButton("auto").getAttribute("aria-pressed"),"true");
  const buffer=()=>locator("#view").evaluate(c=>c.width*c.height);
  await budgetButton("eco").click();const ecoPixels=await buffer();
  await budgetButton("clear").click();assert.ok(await buffer()>ecoPixels,"Clear mode has a larger backing buffer than Eco");
  assert.equal(await budgetButton("clear").getAttribute("aria-pressed"),"true");
  await locator('[data-axis="x"]').check();
  assert.equal(await locator("#speed-fx-toggle").isDisabled(),true,"Reduced motion disables speed effects");
  assert.equal(await locator("#speed-fx").isVisible(),false);
  assert.equal(await locator('[data-axis="x"]').isChecked(),true);
  // Observe the actual persisted profile before reload and at document start.
  // No state injection; a mismatch is a regression, not silently retried here.
  const profileBeforeReload=await read(PROFILE);
  assert.equal(profileBeforeReload.car,second,"Selected car really persisted immediately before reload");
  await page.addInitScript(key=>{window.__profileAtReload=localStorage.getItem(key)},PROFILE);
  await page.reload();
  await ready();
  assert.deepEqual(JSON.parse(await page.evaluate(()=>window.__profileAtReload)),profileBeforeReload,"Storage at document start matches the pre-reload save");
  assert.equal((await read(PROFILE)).car,second);
  assert.equal(await locator("#garage-name").innerText(),secondName);
  assert.equal(await locator("#paint-picker").inputValue(),"#173b72");
  assert.deepEqual(await read(PROGRESS),learned,"Save, upgrades, and capped reward survive offline reload");
  await click(".rt-trigger");
  assert.equal(await locator('[data-axis="x"]').isChecked(),true,"Mouse inversion persists");
  assert.equal(await budgetButton("clear").getAttribute("aria-pressed"),"true","Graphics quality persists across reload");
  await budgetButton("auto").click();
  await locator('[data-axis="x"]').uncheck();
  await click(".rt-trigger");
  await click("#car-prev");
  assert.equal(await locator("#paint-picker").inputValue(),"#8e1e38");
  await click("#workshop");
  assert.equal(await locator('[data-part="engine"]').innerText(),"₿ 55");
  await locator(".eg-tabs button").filter({hasText:"P2P-тренажёр"}).click();
  await choose(true);
  assert.equal((await read(PROGRESS)).coins,learned.coins,"Reload is not a way to farm more lesson credit");
  await press("Escape");
  await click("#start");
  await mode("walk");
  await heldUntil("w",()=>!document.querySelector("#enter").disabled);
  await click("#enter");
  await mode("drive");
  await screenshot("04-parking");

  await click(".rt-trigger");
  assert.equal(await locator('[data-rt="headlights"]').getAttribute("aria-pressed"),"true");
  await press("f");
  assert.equal(await locator('[data-rt="headlights"]').getAttribute("aria-pressed"),"false");
  await click('[data-rt="headlights"]');
  assert.equal(await locator('[data-rt="headlights"]').getAttribute("aria-pressed"),"true");
  await press("z");
  assert.equal(await locator('[data-rt="left"]').getAttribute("aria-pressed"),"true");
  await click('[data-rt="hazard"]');
  assert.equal(await locator('[data-rt="hazard"]').getAttribute("aria-pressed"),"true");
  await press("b");
  assert.equal(await locator('[data-rt="hazard"]').getAttribute("aria-pressed"),"false");
  assert.equal(await locator('[data-rt="left"]').getAttribute("aria-pressed"),"true");
  await press("x");
  assert.equal(await locator('[data-rt="right"]').getAttribute("aria-pressed"),"true");
  await press("x");
  assert.equal(await locator('[data-rt="right"]').getAttribute("aria-pressed"),"false");
  await press("Escape");
  await page.waitForSelector("#road-panel",{state:"hidden"});
  await mode("drive");

  // Drive straight until the observable transition; no sleeps or speed/distance hacks.
  await page.waitForFunction(()=>document.querySelector("#place").textContent.includes("ПАРКОВКА"));
  await heldUntil("w",()=>/МКАД|КОФЕМАНИЯ/.test(document.querySelector("#place").textContent));
  await screenshot("05-highway");
  if(Number(await locator("#kmh").innerText())>3){
    await press("e");
    await mode("drive");
    assert.match(await locator("#road-toast").innerText(),/останови машину/i);
  }
  // R is the normal restart control: zero speed, still on the main road.
  await press("r");
  await page.waitForFunction(()=>Number(document.querySelector("#kmh").textContent)===0);
  await page.waitForFunction(()=>/МКАД|КОФЕМАНИЯ/.test(document.querySelector("#place").textContent));
  await press("c");await press("c");
  assert.match(await locator("#cam").getAttribute("title"),/Из салона/i);
  await screenshot("06-cockpit");
  await page.waitForSelector("#minifuse-dashboard");
  await click("#minifuse-dashboard");
  await mode("paused");
  await page.waitForSelector("#minifuse-panel[open]");
  assert.equal(await locator("body").getAttribute("data-infotainment"),"open");
  assert.equal(await locator(".mf-open").getAttribute("href"),"https://minifuse.xn--80aej5bgaj.xyz/");
  assert.equal(await locator(".mf-open").getAttribute("target"),"_blank");
  assert.equal(await locator("#minifuse-panel iframe").count(),0);
  const pausedSpeed=await locator("#kmh").textContent();
  await page.keyboard.down("w");
  await page.waitForTimeout(400);
  await page.keyboard.up("w");
  assert.equal(await locator("#kmh").textContent(),pausedSpeed,"Music panel must pause simulation");
  await screenshot("06b-minifuse");
  await press("Escape");await mode("drive");
  await press("u");await mode("paused");
  await click(".mf-close");await mode("drive");
  await press("p");
  await mode("photo");
  assert.equal(await locator("#road-photo").isVisible(),true);
  await click('[data-shot="lens"]');
  assert.equal(await locator('[data-shot="lens"]').innerText(),"32°");
  await screenshot("07-photo");
  const downloadEvent=page.waitForEvent("download",{timeout});
  await click('[data-shot="save"]');
  const download=await downloadEvent;
  const png=await readFile(await download.path());
  assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.ok(png.readUInt32BE(16)>100 && png.readUInt32BE(20)>100,"Photo contains a rendered canvas");
  assert.ok(png.length>1000,"Photo is not an empty 1 px image");
  const colorsInPhoto=await page.evaluate(async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const image=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
    const c=new OffscreenCanvas(32,32),ctx=c.getContext("2d");
    ctx.drawImage(image,0,0,32,32); image.close();
    const samples=ctx.getImageData(0,0,32,32).data, colors=new Set();
    for(let i=0;i<samples.length;i+=4)colors.add(samples[i]+","+samples[i+1]+","+samples[i+2]);
    return colors.size;
  },png.toString("base64"));
  assert.ok(colorsInPhoto>20,"Export has a non-uniform rendered scene");
  if(output)await download.saveAs(join(output,"08-exported-photo.png"));
  await press("Escape");
  await mode("drive");
  await press("e");
  await mode("foot");
  await page.waitForSelector("#enter:enabled");
  assert.match(await locator("#enter").innerText(),/Сесть за руль/u);
  await screenshot("09-roadside");
  await press("e");
  await mode("drive");

  await press("Escape");
  await mode("paused");
  await click("#paused-workshop");
  await page.waitForSelector("#eg-workshop[open]");
  await press("Escape");
  await page.waitForSelector("#eg-workshop",{state:"hidden"});
  await mode("paused");
  await click("#back");await mode("menu");
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>{
    const e=document.querySelector("#workshop").getBoundingClientRect();
    return e.width>0&&e.height>0&&e.left>=0&&e.right<=innerWidth&&e.top>=0&&e.bottom<=innerHeight;
  });
  await click("#workshop");
  assert.equal(await locator("#eg-workshop").isVisible(),true);
  await screenshot("10-mobile-workshop");
  await press("Escape");

  assert.deepEqual(network,[],"No network dependencies during offline play");
  assert.deepEqual(errors,[],"No uncaught or console errors");
  console.log("Offline garage, 5 car models, per-car paint/tuning, persistence, safe chart cap, inversion, road controls, parking exit, cockpit, real PNG photo download, highway walk/re-entry, pause and mobile workshop OK");
  await context.close();
} finally {
  await browser.close();
  server?.close();
}
