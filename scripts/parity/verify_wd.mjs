import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/internet-watchdog?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
const tabs = await p.evaluate(() => [...document.querySelectorAll('[id^="watchdog-subtab-btn-"]')].map(e => ({ id: e.id, h: Math.round(e.getBoundingClientRect().height) })));
console.log("Tabs:", JSON.stringify(tabs));
for (const t of tabs) {
  await p.click("#" + t.id).catch(() => {});
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const main = document.querySelector("main");
    const t = (main.innerText || "").replace(/\s+/g, " ");
    return t.slice(0, 90);
  });
  console.log(`  ${t.id} → ${r}`);
}
await b.close();
