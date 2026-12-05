import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/internet-watchdog?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
console.log(await p.evaluate(async () => {
  const out = [];
  for (const u of ["/api/v1/watchdog/config", "/api/v1/watchdog/free-tier"]) {
    const t0 = performance.now();
    try { const c = new AbortController(); const to = setTimeout(() => c.abort(), 20000);
      const r = await fetch(u, { signal: c.signal }); clearTimeout(to);
      await r.json(); out.push(u + " " + r.status + " " + Math.round(performance.now()-t0) + "ms");
    } catch (e) { out.push(u + " FEHLER " + e.name + " " + Math.round(performance.now()-t0) + "ms"); }
  }
  return out.join(" | ");
}));
await b.close();
