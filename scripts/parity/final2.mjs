import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const pruefe = async (name, route, tabId) => {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(7000);
  if (tabId) { await p.click("#" + tabId).catch(() => {}); await p.waitForTimeout(3000); }
  const r = await p.evaluate(() => {
    const main = document.querySelector("main");
    const t = (main.innerText || "").replace(/\s+/g, " ");
    const toasts = [...document.querySelectorAll('[id*="toast"], .archon-toast')].map(e => e.textContent.trim()).join(" | ");
    return { text: t.slice(0, 150), nichtVerdrahtet: /nicht verdrahtet/i.test(t), toasts };
  });
  console.log(`${name}: ${r.nichtVerdrahtet ? "❌ Meldung" : "✓ keine Meldung"} | ${r.text.slice(0, 110)}`);
};
await pruefe("CRM Kontakte", "/crm", "crm-tab-btn-kunden");
await pruefe("Boardroom", "/ai-boardroom", null);
await pruefe("Watchdog", "/internet-watchdog", "watchdog-subtab-btn-freetier");
await b.close();
