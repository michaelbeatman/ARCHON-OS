import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
const r = await p.evaluate(async () => {
  const el = document.getElementById("prof-edit-id");
  const id = (el?.value || "").trim();
  const t0 = performance.now();
  let out;
  try {
    const c = new AbortController(); const to = setTimeout(() => c.abort(), 8000);
    const res = await fetch(`/api/v1/agent/${encodeURIComponent(id)}/activity`, { signal: c.signal });
    clearTimeout(to);
    const j = await res.json().catch(() => null);
    out = `${res.status} ${Math.round(performance.now()-t0)}ms logs=${j?.logs?.length ?? "?"} live=${j?.live}`;
  } catch (e) { out = `FEHLER ${e.name} ${Math.round(performance.now()-t0)}ms`; }
  const term = document.getElementById("prof-activity-log-terminal");
  return { feldId: id || "(leer)", ergebnis: out, terminText: (term?.innerText||"").slice(0,60), terminKinder: term?.children.length };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
