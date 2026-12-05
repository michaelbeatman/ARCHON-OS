// Verifikation Approval-Policies: beide DataLists-Container (Policy-Liste +
// Antrags-Warteschlange) gefüllt, Ground-Truth aus der API.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
await p.goto("http://localhost:8501/app/autonomie?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
const gt = await p.evaluate(async () => {
  const [pol, req] = await Promise.all([
    fetch("/api/operations/approvals/policies").then((r) => r.json()),
    fetch("/api/operations/approvals/requests").then((r) => r.json()),
  ]);
  const antraege = Array.isArray(req) ? req : req.items || req.requests || [];
  return { polN: (pol.policies || []).length, pol1: pol.policies?.[0]?.label, antrN: antraege.length, antr1: antraege[0]?.title || antraege[0]?.subject || "" };
});
const dom = await p.evaluate(() => ({
  policyListe: (document.getElementById("approvals-policies-list")?.innerText || "").replace(/\s+/g, " ").slice(0, 100),
  queue: (document.getElementById("approvals-queue-tbody")?.innerText || "").replace(/\s+/g, " ").slice(0, 100),
  queueCount: (document.getElementById("approvals-queue-count")?.innerText || "").trim(),
}));
console.log("Ground-Truth:", JSON.stringify(gt));
console.log("DOM:", JSON.stringify(dom, null, 1));
console.log(`Page-Errors: ${errors.length}${errors.length ? "\n  " + errors.join("\n  ") : ""}`);
await b.close();
