import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const checks = [
  ["/crm", ["crm-kontakte-table-body", "crm-bericht-container"]],
  ["/ai-boardroom", ["boardroom-framework-summary", "boardroom-history-list", "boardroom-history-count-badge"]],
];
for (const [route, ids] of checks) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6000);
  const r = await p.evaluate((list) => list.map(id => {
    const e = document.getElementById(id);
    return id + "=" + (e ? `${e.children.length}k/${Math.round(e.getBoundingClientRect().height)}px` : "FEHLT");
  }).join(" | "), ids);
  console.log(route, "→", r);
}
await b.close();
