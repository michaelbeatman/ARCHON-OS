import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/autonomie?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(5000);
const lesen = (id) => p.evaluate((panelId) => {
  const el = document.getElementById(panelId);
  if (!el) return { da: false };
  return { da: true, h: Math.round(el.getBoundingClientRect().height),
           kinder: el.children.length,
           txt: (el.innerText || "").replace(/\s+/g, " ").slice(0, 150) };
}, id);
console.log("finance:", JSON.stringify(await lesen("approvals-tab-finance")));
await p.click("#approvals-subtab-btn-email"); await p.waitForTimeout(1200);
console.log("email:  ", JSON.stringify(await lesen("approvals-tab-email")));
await p.click("#approvals-subtab-btn-system"); await p.waitForTimeout(1200);
console.log("system: ", JSON.stringify(await lesen("approvals-tab-system")));
await b.close();
