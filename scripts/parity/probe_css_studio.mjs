// CSS-Live-Studio reproduzieren: (A) Topbar-Button, (B) Sidebar-Footer/Alt+S.
// Was erscheint, welche Container/Textarea existieren?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 100)));
await p.goto("http://localhost:8501/app/dashboard?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(5000);

// A: Topbar-Button
const topbar = await p.evaluate(() => {
  const btn = document.getElementById("btn-toggle-css-studio");
  if (!btn) return "kein btn-toggle-css-studio";
  btn.click();
  return "geklickt";
});
await p.waitForTimeout(1200);
const a = await p.evaluate((tb) => {
  const shell = document.getElementById("css-studio-shell") || document.querySelector("[id*='css-studio']");
  const dlg = [...document.querySelectorAll('[role="dialog"]')].map((d) => (d.textContent || "").slice(0, 80).replace(/\s+/g, " "));
  return { topbarBtn: tb, shell: shell ? { id: shell.id, sichtbar: !shell.closest('[style*="display: none"]'), html: (shell.innerHTML || "").replace(/\s+/g, " ").slice(0, 120) } : null, dialogs: dlg };
}, topbar);
console.log("A Topbar:", JSON.stringify(a, null, 1));

// B: Alt+S
await p.keyboard.press("Escape");
await p.keyboard.press("Alt+s");
await p.waitForTimeout(1500);
const b2 = await p.evaluate(() => {
  const ta = document.querySelector('[role="dialog"] textarea');
  const dlg = [...document.querySelectorAll('[role="dialog"]')].map((d) => ({
    titel: (d.querySelector("strong")?.textContent || "").trim(),
    textarea: !!ta,
    themes: [...d.querySelectorAll("option")].length,
    text: (d.textContent || "").replace(/\s+/g, " ").slice(0, 120),
  }));
  return dlg;
});
console.log("B Alt+S:", JSON.stringify(b2, null, 1));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
