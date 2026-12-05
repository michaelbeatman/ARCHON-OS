// Klick auf btn-sidebar-css-studio im /app — öffnet der Klick das Studio korrekt?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 100)));
p.on("requestfailed", (r) => { if (r.url().includes("assets/")) errs.push("REQ-FAIL " + r.url().slice(-60) + " " + r.failure()?.errorText); });
for (const route of ["dashboard", "showroom"]) {
  await p.goto("http://localhost:8501/app/" + route + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(4500);
  await p.evaluate(() => document.getElementById("btn-sidebar-css-studio")?.click());
  await p.waitForTimeout(2000);
  const r = await p.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    if (!dlg) return { dialog: false };
    return {
      dialog: true,
      textarea: !!dlg.querySelector("textarea"),
      textareaInhalt: (dlg.querySelector("textarea")?.value || "").slice(0, 60),
      themeOptionen: [...dlg.querySelectorAll("select option")].map((o) => o.textContent),
      selected: dlg.querySelector("select")?.value || "",
      speichern: !!([...dlg.querySelectorAll("button")].find((x) => /speichern/i.test(x.textContent || ""))),
    };
  });
  console.log(route, ":", JSON.stringify(r));
}
console.log("Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
