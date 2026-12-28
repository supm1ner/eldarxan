import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 200));
  });
  await page.goto(pathToFileURL("dist/ELDARHANKA.html").href);
  await page.waitForSelector("#start:enabled");
  assert.equal(await page.textContent("#start"), "Начать заезд");
  const key = "eldarhanka-01";
  const get = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const profile = await get();
  await page.evaluate(() => {
    document.querySelector("#style").click();
    document.querySelector("#reroll").click();
  });
  const next = await get();
  assert.notEqual(profile.shirt, next.shirt);
  assert.notEqual(profile.name, next.name);
  await page.reload();
  await page.waitForSelector("#start:enabled");
  assert.deepEqual(next, await get());
  await page.evaluate(() => document.querySelector("#start").click());
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => Number(document.querySelector("#kmh").textContent) > 0,
  );
  await page.keyboard.up("w");
  await page.keyboard.press("r");
  await page.waitForFunction(
    () => Number(document.querySelector("#kmh").textContent) === 0,
  );
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("body", "data-state"), "paused");
  console.log("Offline profile, start, throttle and pause OK");
} finally {
  await browser.close();
}
