// Restposten 1: Warum zeigt #approvals-policies-list im Basis-View (innerText) leer?
// Prüft: Existenz, innerHTML, Sichtbarkeit, welcher Tab aktiv ist.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/autonomie?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(7000);
const r = await p.evaluate(() => {
  const el = document.getElementById("approvals-policies-list");
  if (!el) return { vorhanden: false };
  const hidden = el.closest('[style*="display: none"], .hidden, [hidden]');
  const aktiveTabs = [...document.querySelectorAll("[data-approvals-tab]")].filter((e) => !e.closest('[style*="display: none"]'));
  return {
    vorhanden: true,
    kind: el.tagName,
    html: (el.innerHTML || "").replace(/\s+/g, " ").slice(0, 140),
    sichtbar: !hidden,
    paneDesEl: el.closest('[id^="approvals-tab-"]')?.id || "?",
    sichtbarePanes: aktiveTabs.map((e) => e.id),
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
