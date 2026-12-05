import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const faelle = [
  ["agent-profiles", "/agenten-kader"],
  ["showroom", "/showroom"],
  ["research", "/research-lab"],
  ["library", "/zentralbibliothek"],
  ["finance", "/rechnungswesen"],
  ["log-stream", "/telemetrie"],
  ["inbox", "/eingang"],
];
for (const [name, route] of faelle) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(6500);
  const r = await p.evaluate(() => {
    const main = document.querySelector("main");
    const txt = (main.innerText || "").replace(/\s+/g, " ");
    return { len: txt.length, auszug: txt.slice(0, 260) };
  });
  console.log("## " + name + " (" + r.len + ")");
  console.log("   " + r.auszug);
}
await b.close();
