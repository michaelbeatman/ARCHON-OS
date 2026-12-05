// Showroom-Suggestion prüfen: Kategorien-Tabs schalten INTERN (kein Substate-
// Tausch), der Baum filtert live, "Alle" zeigt alles.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const out = {};
await p.goto("http://localhost:8501/app/showroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000); // Baum braucht ~3 s

const snap = () =>
  p.evaluate(() => ({
    titel: (document.getElementById("showroom-main-title")?.innerText || "").trim(),
    badge: (document.getElementById("showroom-projects-count-badge")?.innerText || "").trim(),
    baum: (document.getElementById("showroom-tree-container")?.innerText || "").replace(/\s+/g, " ").slice(0, 150),
    root: (document.querySelector("#root main [id^='view-']") || {}).id,
  }));
out.alle = await snap();

const klick = async (label) => {
  const els = await p.$$('[id^="showroom-tab-btn-"]');
  for (const e of els) {
    const t = (await e.innerText()).replace(/\s+/g, " ").trim();
    if (t.toLowerCase().includes(label.toLowerCase())) { await e.click(); return true; }
  }
  return false;
};
await klick("Berichte");
await p.waitForTimeout(1200);
out.berichte = await snap();
await klick("Medien");
await p.waitForTimeout(1200);
out.medien = await snap();
await klick("Alle");
await p.waitForTimeout(1200);
out.zurueckAlle = await snap();
console.log(JSON.stringify(out, null, 1));
await b.close();
