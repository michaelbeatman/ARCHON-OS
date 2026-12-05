import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const reqs = [];
p.on("request", r => { if (r.url().includes("/api/views/showroom")) reqs.push(r.url().replace("http://localhost:8501","")); });
p.on("pageerror", e => console.log("PAGEERROR:", e.message.slice(0,160)));
p.on("console", m => { if (m.type()==="error") console.log("CONSOLE:", m.text().slice(0,160)); });
await p.goto("http://localhost:8501/app/showroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
const r = await p.evaluate(() => {
  const c = document.getElementById("showroom-tree-container");
  return { kinder: c?.children.length, txt: (c?.innerText||"").replace(/\s+/g," ").slice(0,120),
           lade: /Lade Projekte/.test(document.body.innerText) };
});
console.log("Container:", JSON.stringify(r));
console.log("Requests:", JSON.stringify(reqs));
await b.close();
