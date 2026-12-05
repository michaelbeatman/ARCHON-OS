// Verifikation Operations→Kalender & n8n: Classic-Kalender mountet, n8n-Iframe lädt.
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

// Kalender-Tab
const kal = await p.evaluate(() => document.getElementById("ops-subtab-calendar")?.click() ?? "kein-Tab");
await p.waitForTimeout(6000);
const r1 = await p.evaluate(() => {
  const h = document.getElementById("ops-view-calendar");
  if (!h) return { host: false };
  return {
    host: true,
    calMounted: h.dataset.calMounted === "1",
    groesse: `${h.offsetWidth}x${h.offsetHeight}`,
    text: (h.innerText || "").replace(/\s+/g, " ").slice(0, 140),
    toolbar: !!document.getElementById("cal-toolbar-title"),
    toolbarTitel: (document.getElementById("cal-toolbar-title")?.textContent || "").trim(),
    scriptGeladen: typeof window.renderEmbeddedOperationsCalendar === "function",
  };
});
console.log("Kalender-Tab:", JSON.stringify(kal));
console.log(JSON.stringify(r1, null, 1));

// n8n-Tab
await p.evaluate(() => document.getElementById("ops-subtab-automation")?.click());
await p.waitForTimeout(5000);
const r2 = await p.evaluate(() => {
  const fr = document.getElementById("automation-n8n-iframe");
  const loader = document.getElementById("n8n-loading-overlay");
  return {
    iframe: !!fr,
    src: fr?.src || "",
    loaderVersteckt: loader ? loader.classList.contains("hidden") : "?",
    extLink: document.getElementById("n8n-external-link")?.href || "",
  };
});
console.log("n8n:", JSON.stringify(r2));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
