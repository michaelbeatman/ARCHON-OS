// Tiefendiagnose: äußere HTML-Schnipsel + computed styles der Ziel-Container.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();

console.log("== Boardroom: Liste — wer versteckt sie? ==");
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(5000);
const br = await p.evaluate(() => {
  const l = document.getElementById("boardroom-history-list");
  const kette = [];
  let e = l;
  while (e && e.id !== "view-ai-mastermind") {
    const cs = getComputedStyle(e);
    kette.push({ id: e.id || e.className.slice(0, 30), display: cs.display, sichtbar: e.getBoundingClientRect().height > 4 });
    e = e.parentElement;
  }
  return { kette, html: l.outerHTML.slice(0, 300) };
});
console.log(JSON.stringify(br, null, 1));

console.log("\n== Workflows: Mount nach 5 s ==");
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
const tabs = await p.$$('main [role="tab"]');
for (const t of tabs) {
  const txt = (await t.innerText()).replace(/\s+/g, " ").trim();
  if (txt.toLowerCase().includes("workflow")) { await t.click(); break; }
}
await p.waitForTimeout(5000);
const wf = await p.evaluate(() => {
  const m = document.getElementById("ops-workflow-templates-mount");
  const kids = [...m.children].map((k) => ({
    tag: k.tagName,
    display: getComputedStyle(k).display,
    h: k.getBoundingClientRect().height,
    text: (k.innerText || "").replace(/\s+/g, " ").slice(0, 80),
  }));
  return { kids, html: m.outerHTML.slice(0, 250) };
});
console.log(JSON.stringify(wf, null, 1));
await b.close();
