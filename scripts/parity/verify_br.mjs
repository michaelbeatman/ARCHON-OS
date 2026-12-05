import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(8000);
const r = await p.evaluate(() => {
  const l = document.getElementById("boardroom-history-list");
  const t = (document.querySelector("main")?.innerText || "").replace(/\s+/g, " ");
  return { listeKinder: l?.children.length, listeH: Math.round(l?.getBoundingClientRect().height || 0),
           frameworks: (t.match(/Frameworks \(\d+\)/) || [])[0] || null, auszug: t.slice(120, 400) };
});
console.log(JSON.stringify(r, null, 1).slice(0, 700));
await b.close();
