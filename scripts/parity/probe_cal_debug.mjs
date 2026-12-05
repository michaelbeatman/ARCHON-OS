// Debug: operations_calendar.js manuell nachladen — funktioniert window.export?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [], kons = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 140)));
p.on("console", (m) => { if (["error", "warning"].includes(m.type())) kons.push(m.type() + ": " + m.text().slice(0, 140)); });
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(8000);
const s1 = await p.evaluate(() => ({
  scriptTagDa: !!document.querySelector('script[src*="operations_calendar"]'),
  exportVorhanden: typeof window.renderEmbeddedOperationsCalendar,
  calReal: document.getElementById("ops-view-calendar")?.dataset.calReal || "",
  calMounted: document.getElementById("ops-view-calendar")?.dataset.calMounted || "",
}));
console.log("Nach 8s:", JSON.stringify(s1));

// Manuell laden
const s2 = await p.evaluate(() => new Promise((res) => {
  const el = document.createElement("script");
  el.src = "/static/js/operations_calendar.js?v=dbg";
  el.onload = () => res("geladen, export=" + typeof window.renderEmbeddedOperationsCalendar);
  el.onerror = (e) => res("onerror");
  document.head.appendChild(el);
  setTimeout(() => res("timeout-8s, export=" + typeof window.renderEmbeddedOperationsCalendar), 8000);
}));
console.log("Manuell:", s2);
console.log("PageErrors:", errs.length ? errs.join(" || ") : "0");
console.log("Console:", kons.length ? kons.slice(0, 4).join(" || ") : "leer");
await b.close();
