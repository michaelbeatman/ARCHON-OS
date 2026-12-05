import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(4000);
const r = await p.evaluate(async () => {
  const t0 = performance.now();
  try {
    const c = new AbortController(); const to = setTimeout(() => c.abort(), 20000);
    const res = await fetch("/api/boardroom/frameworks", { signal: c.signal });
    clearTimeout(to);
    const txt = await res.text();
    return { status: res.status, ms: Math.round(performance.now() - t0), bytes: txt.length, kopf: txt.slice(0, 60) };
  } catch (e) { return { fehler: e.name, ms: Math.round(performance.now() - t0) }; }
});
console.log(JSON.stringify(r));
await b.close();
