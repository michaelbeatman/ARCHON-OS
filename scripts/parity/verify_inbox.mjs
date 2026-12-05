import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const reqs = [];
p.on("response", r => { if (/inbox|ceo/i.test(r.url())) reqs.push(r.status() + " " + r.url().replace("http://localhost:8501","")); });
await p.goto("http://localhost:8501/app/eingang?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const c = document.getElementById("inbox-list-intern");
  const badge = document.getElementById("inbox-badge-intern");
  return { kinder: c?.children.length, h: Math.round(c?.getBoundingClientRect().height || 0),
           txt: (c?.innerText || "").replace(/\s+/g, " ").slice(0, 100), badge: badge?.textContent };
});
console.log("Intern-Liste:", JSON.stringify(r));
console.log("Requests:", JSON.stringify([...new Set(reqs)].slice(0, 8)));
await b.close();
