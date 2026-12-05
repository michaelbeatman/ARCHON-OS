import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const alle = [...document.querySelectorAll('[id="prof-activity-log-terminal"]')].map(e => ({
    kinder: e.children.length,
    h: Math.round(e.getBoundingClientRect().height),
    sichtbar: e.getBoundingClientRect().height > 5,
    txt: (e.innerText || "").replace(/\s+/g, " ").slice(0, 70),
    eltern: e.parentElement?.id || e.parentElement?.className?.slice(0, 24),
  }));
  return { anzahl: alle.length, alle };
});
console.log(JSON.stringify(r, null, 1).slice(0, 900));
await b.close();
