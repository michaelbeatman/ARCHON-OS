import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
for (const [name, route] of [["addresses", "/crm"], ["ai-mastermind", "/ai-boardroom"]]) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(8000);
  const r = await p.evaluate(() => {
    const main = document.querySelector("main");
    const t = (main.innerText || "").replace(/\s+/g, " ");
    return { len: t.length, auszug: t.slice(0, 230) };
  });
  console.log("## " + name + " (" + r.len + ")\n   " + r.auszug);
}
await b.close();
