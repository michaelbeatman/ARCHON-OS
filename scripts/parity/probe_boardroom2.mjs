// Kurzdiagnose Boardroom 2: doppelte IDs? Wohin rendert das Portal wirklich?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
const r = await p.evaluate(() => {
  const dup = (sel) => [...document.querySelectorAll(sel)].map((e) => ({
    id: e.id,
    pane: e.closest('[id^="boardroom-view-"]')?.id || e.closest("main")?.id || "?",
    eltern: e.parentElement?.id || e.parentElement?.className?.slice?.(0, 40) || "?",
    sichtbar: e.getBoundingClientRect().height > 4,
    kinder: e.children.length,
    text: (e.innerText || "").replace(/\s+/g, " ").slice(0, 80),
  }));
  return {
    historyListen: dup("#boardroom-history-list"),
    summaries: dup("#boardroom-framework-summary"),
    badges: dup("#boardroom-history-count-badge"),
    gesamtBoardroom: document.querySelectorAll('[id^="boardroom-"]').length,
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
