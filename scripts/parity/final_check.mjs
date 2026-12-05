import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const faelle = [
  ["dashboard", "/dashboard", "Mission Control"],
  ["operations", "/operations", "Kanban"],
  ["inbox", "/eingang", "Posteingang"],
  ["agent-profiles", "/agenten-kader", "Agentenkader"],
  ["showroom", "/showroom", "Showroom"],
  ["watchdog", "/internet-watchdog", "Watchdog"],
  ["research", "/research-lab", "Research"],
  ["library", "/zentralbibliothek", "Zentralbibliothek"],
  ["ai-mastermind", "/ai-boardroom", "Boardroom"],
  ["items", "/artikel", "Artikel"],
  ["operations-erp", "/vorgaenge", "Vorg"],
  ["finance", "/rechnungswesen", "Rechnungswesen"],
  ["plugins", "/plugins", "Plugins"],
  ["approval-policies", "/autonomie", "Freigabe"],
  ["guardian", "/token-guard", "Guardian"],
  ["log-stream", "/telemetrie", "Telemetrie"],
  ["addresses", "/crm", "CRM"],
];
for (const [name, route, marker] of faelle) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(9000);
  const r = await p.evaluate((m) => {
    const main = document.querySelector("main");
    const t = (main.innerText || "").replace(/\s+/g, " ");
    return { len: t.length, demo: (t.match(/Demo/g) || []).length,
             leer: /nicht erreichbar|nicht verfügbar|Lade |Verbinde |proxy_unreachable/i.test(t) };
  }, marker);
  console.log(`${name.padEnd(18)} len=${String(r.len).padStart(6)}  Demo=${r.demo}  Lade-/Fehlertext=${r.leer}`);
}
await b.close();
