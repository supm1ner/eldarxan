import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 500));
  });
  const ready = () => page.waitForSelector("#start:enabled");
  await page.goto(pathToFileURL("dist/ELDARHANKA.html").href);
  await ready();
  assert.equal(await page.textContent("#start"), "На парковку");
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
  await ready();
  assert.deepEqual(next, await get());
  await page.evaluate(() => document.querySelector("#start").click());
  assert.equal(await page.getAttribute("body", "data-state"), "walk");
  await page.mouse.move(380, 200);
  await page.mouse.down();
  await page.mouse.move(525, 215);
  await page.mouse.up();
  await page.keyboard.press("v");
  await page.keyboard.down("w");
  await page.waitForSelector("#enter:enabled", { timeout: 120000 });
  await page.keyboard.up("w");
  await page.keyboard.press("e");
  await page.waitForSelector("#kmh", { timeout: 120000 });
  assert.equal(await page.getAttribute("body", "data-state"), "drive");
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => Number(document.querySelector("#kmh").textContent) > 0,
  );
  await page.keyboard.up("w");
  await page.keyboard.press("r");
  await page.waitForFunction(
    () => Number(document.querySelector("#kmh").textContent) === 0,
  );
  assert.deepEqual(errors, []);
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("body", "data-state"), "paused");
  console.log("Profile, walking, entry, throttle, restart and pause OK");
} finally {
  await browser.close();
}
