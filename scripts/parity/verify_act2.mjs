import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const reqs = [];
p.on("request", r => { if (r.url().includes("/activity")) reqs.push(r.url().replace("http://localhost:8501","")); });
p.on("response", r => { if (r.url().includes("/activity")) reqs.push("→ " + r.status()); });
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(12000);
const r = await p.evaluate(async () => {
  const t0 = performance.now();
  const c = new AbortController(); const to = setTimeout(() => c.abort(), 15000);
  try {
    const res = await fetch("/api/v1/agent/default/activity", { signal: c.signal });
    clearTimeout(to);
    const j = await res.json();
    return { status: res.status, ms: Math.round(performance.now()-t0), logs: (j.logs||[]).length, live: j.live };
  } catch (e) { return { fehler: e.name, ms: Math.round(performance.now()-t0) }; }
});
console.log("Direktabruf:", JSON.stringify(r));
console.log("Requests der Seite:", JSON.stringify(reqs.slice(0,6)));
await b.close();
