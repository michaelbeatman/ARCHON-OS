import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();

const faelle = [
  ["agent-profiles", "/agenten-kader", ["#prof-activity-log-terminal", "#prof-available-skills-tags"]],
  ["showroom", "/showroom", ["#showroom-tree-container"]],
  ["watchdog", "/internet-watchdog", ["#wd-sources-list", "#wd-findings-stream-container"]],
  ["research", "/research-lab", ["#research-curated-sources-grid"]],
  ["library", "/zentralbibliothek", ["#library-books-table-body-sub", "#vault-tree-container"]],
  ["finance", "/rechnungswesen", ["#finance-receipts-tbody"]],
  ["guardian", "/token-guard", ["#guard-kpi-tokens", "#guard-profiles-table-body"]],
  ["log-stream", "/telemetrie", ["#log-terminal", "#log-stream-terminal"]],
  ["inbox", "/eingang", ["#inbox-internal-list", "#inbox-items"]],
  ["approval-policies", "/autonomie", ["#approvals-tab-finance"]],
];

for (const [name, route, sel] of faelle) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  const r = await p.evaluate((sels) => {
    const main = document.querySelector("main");
    const txt = (main.innerText || "").replace(/\s+/g, " ");
    const treffer = {};
    sels.forEach((s) => {
      const el = document.querySelector(s);
      treffer[s] = el ? { da: true, len: (el.innerText || "").length, kinder: el.children.length } : { da: false };
    });
    return { treffer, demo: (txt.match(/Demo/g) || []).length, auszug: txt.slice(0, 110) };
  }, sel);
  console.log(name.padEnd(18), JSON.stringify(r.treffer), "| Demo-Wörter:", r.demo);
}
await b.close();
