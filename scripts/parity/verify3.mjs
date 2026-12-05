import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const faelle = [
  ["research", "/research-lab", "Quellen"],
  ["library", "/zentralbibliothek", "Erfasser"],
  ["inbox", "/eingang", "Intern"],
  ["agent-profiles", "/agenten-kader", null],
];
for (const [name, route, tab] of faelle) {
  await p.goto("http://localhost:8501/app" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5000);
  if (tab) {
    const ok = await p.evaluate((label) => {
      const el = [...document.querySelectorAll('[id*="tab"], [id*="subtab"], button')]
        .find((e) => (e.textContent || "").trim().toLowerCase() === label.toLowerCase());
      if (!el) return false; el.click(); return true;
    }, tab);
    console.log(`  (${name}: Tab "${tab}" geklickt=${ok})`);
    await p.waitForTimeout(4000);
  }
  const r = await p.evaluate(() => {
    const main = document.querySelector("main");
    const t = (main.innerText || "").replace(/\s+/g, " ");
    return { len: t.length, auszug: t.slice(0, 200) };
  });
  console.log("## " + name + " (" + r.len + ")\n   " + r.auszug);
}
await b.close();
