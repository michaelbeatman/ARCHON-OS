// Kalender-Substate präzise: Host vor/nach Tab-Klick, calReal, Export, Inhalt.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 110)));
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(4000);
const vor = await p.evaluate(() => ({
  tabDa: !!document.getElementById("ops-subtab-calendar"),
  hostDa: !!document.getElementById("ops-view-calendar"),
  calReal: document.getElementById("ops-view-calendar")?.dataset.calReal || "",
  exportDa: typeof window.renderEmbeddedOperationsCalendar,
}));
console.log("VOR Klick:", JSON.stringify(vor));
await p.evaluate(() => document.getElementById("ops-subtab-calendar")?.click());
await p.waitForTimeout(8000);
const nach = await p.evaluate(() => {
  const h = document.getElementById("ops-view-calendar");
  return {
    hostDa: !!h,
    calMounted: h?.dataset.calMounted || "",
    calReal: h?.dataset.calReal || "",
    exportDa: typeof window.renderEmbeddedOperationsCalendar,
    toolbarTitel: (document.getElementById("cal-toolbar-title")?.textContent || "").trim(),
    text: (h?.innerText || "").replace(/\s+/g, " ").slice(0, 130),
  };
});
console.log("NACH Klick:", JSON.stringify(nach, null, 1));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
