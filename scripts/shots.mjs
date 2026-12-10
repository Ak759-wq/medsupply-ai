// Headless screenshots of every screen at 1440 and 390 widths.
// Usage: node scripts/shots.mjs [baseUrl] [outDir]
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://127.0.0.1:3000";
const out = process.argv[3] ?? "./shots";
const pages = [
  ["overview", "/"],
  ["stockouts", "/stockouts"],
  ["expiry", "/expiry"],
  ["transfers", "/transfers"],
  ["procurement", "/procurement"],
  ["facilities", "/facilities"],
  ["simulator", "/simulator"],
  ["data", "/data"],
];
const browser = await chromium.launch();
for (const [w, h, tag] of [
  [1440, 900, "1440"],
  [390, 844, "390"],
]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text()));
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-${tag}.png`, fullPage: true });
  }
  // assistant open
  await page.goto(base + "/", { waitUntil: "networkidle" });
  await page.click("#assistant-launcher");
  await page.waitForSelector("[role=dialog] textarea");
  await page.fill("[role=dialog] textarea", "Why is oxytocin at risk at PHC Kora?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll("[role=log] li").length >= 2, null, {
    timeout: 15000,
  });
  await page.screenshot({ path: `${out}/assistant-${tag}.png` });
  await ctx.close();
}
await browser.close();
console.log("done");
