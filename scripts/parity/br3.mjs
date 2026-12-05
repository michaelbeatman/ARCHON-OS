import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", e => errs.push(e.message.slice(0, 120)));
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000);
console.log(await p.evaluate(() => {
  const l = document.getElementById("boardroom-history-list");
  return JSON.stringify({
    html: (l?.innerHTML || "").slice(0, 200),
    hatLade: /Sitzungen werden geladen/.test(document.body.innerHTML),
    hatFw: /Verfügbare Frameworks/.test(document.body.innerHTML),
    anzahlListen: document.querySelectorAll('[id="boardroom-history-list"]').length,
  });
}));
console.log("Fehler:", JSON.stringify(errs.slice(0,3)));
await b.close();
