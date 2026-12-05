// Verifikation: Sidebar-Button lädt das echte Classic-Studio (#archon-css-studio)
// mit Inhalt — nicht die reduzierte React-Hülle.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 100)));
await p.goto("http://localhost:8501/app/dashboard?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(4500);
await p.evaluate(() => document.getElementById("btn-sidebar-css-studio")?.click());
await p.waitForTimeout(4000); // Skripte + AutoInit + HTML-Mount
const r = await p.evaluate(() => {
  const s = document.getElementById("archon-css-studio");
  const reactDlg = [...document.querySelectorAll('[role="dialog"]')].length;
  if (!s) return { classic: false, reactDialoge: reactDlg };
  return {
    classic: true,
    sichtbar: !s.classList.contains("hidden"),
    groesse: `${s.offsetWidth}x${s.offsetHeight}`,
    text: (s.innerText || "").replace(/\s+/g, " ").slice(0, 160),
    lucide: typeof window.lucide?.createIcons === "function",
    cds: typeof window.cdsSetProp === "function",
    toggle: typeof window.toggleCssStudio === "function",
    reactDialoge: reactDlg,
  };
});
console.log(JSON.stringify(r, null, 1));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
