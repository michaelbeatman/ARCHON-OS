// Verifikation Operations→Organisation: Org-Chart-Kacheln vom Original-Renderer.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 110)));
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded", timeout: 90000 });
await p.waitForTimeout(5000);
await p.evaluate(() => document.getElementById("ops-subtab-org")?.click());
await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const strip = document.getElementById("ops-org-live-strip");
  const nodes = document.getElementById("ops-org-flow-nodes");
  const stripText = (strip?.innerText || "").replace(/\s+/g, " ").slice(0, 110);
  return {
    stripText,
    flowKnoten: nodes ? nodes.querySelectorAll(".ops-flow-node, [class*='flow-node'], [class*='node']").length : -1,
    flowHtml: nodes ? (nodes.innerHTML || "").length : -1,
    kanbanScript: typeof window.loadOrgHierarchyData,
  };
});
console.log(JSON.stringify(r, null, 1));
await p.screenshot({ path: "scripts/parity/shot_org2.png", clip: { x: 260, y: 0, width: 1340, height: 1000 } });
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
