// Dezisiv: wird /api/v2/workflows/templates vom OperationsData-Mount geholt?
// Netzwerk-Einträge + Endzustand nach 12 s (jenseits des 8-s-Abbruchs).
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
const tabs = await p.$$('main [role="tab"]');
for (const t of tabs) {
  const txt = (await t.innerText()).replace(/\s+/g, " ").trim();
  if (txt.toLowerCase().includes("workflow")) { await t.click(); break; }
}
await p.waitForTimeout(12000);
const r = await p.evaluate(async () => {
  const res = performance
    .getEntriesByType("resource")
    .filter((x) => x.name.includes("/api/"))
    .map((x) => `${x.name.split("/api/")[1].split("?")[0]} [${Math.round(x.duration)}ms]`);
  const m = document.getElementById("ops-workflow-templates-mount");
  const kids = [...m.children].map((k) => ({
    text: (k.innerText || "").replace(/\s+/g, " ").slice(0, 90),
    display: getComputedStyle(k).display,
  }));
  const probe = await fetch("/api/v2/workflows/templates");
  return { apis: [...new Set(res)], kids, probeStatus: probe.status };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
