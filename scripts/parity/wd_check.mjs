import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/internet-watchdog?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
console.log(await p.evaluate(() => {
  const ids = ["wd-sources-list", "wd-findings-stream-container", "wd-findings-total-badge", "wd-last-scan-time-badge"];
  return ids.map(id => {
    const e = document.getElementById(id);
    if (!e) return id + "=FEHLT";
    return id + "=" + e.children.length + "k/" + (e.innerText || "").replace(/\s+/g, " ").slice(0, 34);
  }).join("\n");
}));
await b.close();
