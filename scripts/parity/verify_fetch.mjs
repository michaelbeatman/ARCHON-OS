import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/showroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const urls = ["/api/views/showroom/tree", "/api/v1/research/sources", "/api/views/inbox/items", "/api/ceo-inbox/messages?limit=5"];
  const out = {};
  for (const u of urls) {
    const t0 = performance.now();
    try {
      const c = new AbortController(); const to = setTimeout(() => c.abort(), 6000);
      const res = await fetch(u, { signal: c.signal }); clearTimeout(to);
      const j = await res.json().catch(() => null);
      out[u] = `${res.status} ${Math.round(performance.now() - t0)}ms ${JSON.stringify(j).slice(0, 70)}`;
    } catch (e) { out[u] = `FEHLER ${e.name} ${Math.round(performance.now() - t0)}ms`; }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1).slice(0, 900));
await b.close();
