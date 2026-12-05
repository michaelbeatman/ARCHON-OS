// Zeitverlaufs-Diagnose: Warum bleibt die Boardroom-Liste leer / der
// Workflows-Mount ohne Templates? DOM-Schnappschüsse über 8 s.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
const snap = () =>
  p.evaluate(() => {
    const l = document.getElementById("boardroom-history-list");
    const wf = document.getElementById("ops-workflow-templates-mount");
    return {
      root: (document.querySelector("#root main [id^='view-']") || {}).id,
      liste: l
        ? { kinder: l.children.length, dl: l.hasAttribute("data-archon-dl"), text: (l.innerText || "").replace(/\s+/g, " ").slice(0, 70), htmlL: l.innerHTML.length }
        : null,
      wf: wf
        ? { kinder: wf.children.length, text: (wf.innerText || "").replace(/\s+/g, " ").slice(0, 70), sichtbar: wf.getBoundingClientRect().height > 4 }
        : null,
    };
  });

console.log("== Boardroom, 8 s Verlauf ==");
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
for (let i = 0; i < 8; i++) {
  await p.waitForTimeout(1000);
  const s = await snap();
  console.log(`t=${i + 1}s root=${s.root} liste=${JSON.stringify(s.liste)}`);
}

console.log("\n== Operations -> Workflows, 8 s Verlauf ==");
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
const tabs = await p.$$('main [role="tab"]');
for (const t of tabs) {
  const txt = (await t.innerText()).replace(/\s+/g, " ").trim();
  if (txt.toLowerCase().includes("workflow")) { console.log("klicke:", txt.slice(0, 30)); await t.click(); break; }
}
for (let i = 0; i < 8; i++) {
  await p.waitForTimeout(1000);
  const s = await snap();
  console.log(`t=${i + 1}s root=${s.root} wf=${JSON.stringify(s.wf)}`);
}
console.log(`\nPage-Errors: ${errors.length}${errors.length ? "\n  " + errors.slice(0, 6).join("\n  ") : ""}`);
await b.close();
