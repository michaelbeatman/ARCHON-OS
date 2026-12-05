// Kurzdiagnose Boardroom: werden die Ziel-Container gefunden und gefüllt?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 150)));
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
const r = await p.evaluate(() => {
  const ids = ["boardroom-framework-summary", "boardroom-history-list", "boardroom-history-count-badge"];
  const info = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    info[id] = el
      ? {
          found: true,
          visible: el.getBoundingClientRect().height > 4,
          display: getComputedStyle(el).display,
          text: (el.innerText || "").replace(/\s+/g, " ").slice(0, 100),
          childCount: el.children.length,
        }
      : { found: false };
  }
  const panes = [...document.querySelectorAll('[id^="boardroom-view-"]')].map((e) => ({
    id: e.id,
    visible: e.getBoundingClientRect().height > 4,
    display: getComputedStyle(e).display,
  }));
  return { info, panes };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
