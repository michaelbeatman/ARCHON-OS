// Verifikation Agenten-Kader: a) Filter-Schalter, b) Avatar springt mit, c) Layout.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 110)));
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded", timeout: 90000 });
await p.waitForTimeout(7000);

// Liste + Zähler + Layout (c)
const base = await p.evaluate(() => {
  const list = document.getElementById("hermes-profiles-list");
  const ersteZeile = list?.querySelector("button");
  const fett = ersteZeile?.querySelector(".font-bold")?.textContent?.trim();
  const klein = ersteZeile?.querySelector(".text-\\[11px\\]")?.textContent?.trim();
  return {
    zeilen: list ? list.querySelectorAll("button").length : -1,
    ersteZeileFett: fett,
    ersteZeileKlein: klein,
    countAll: document.getElementById("count-all")?.textContent,
    countActive: document.getElementById("count-active")?.textContent,
    countFav: document.getElementById("count-favorites")?.textContent,
  };
});
console.log("Basis:", JSON.stringify(base));

// a) Filter: Alle -> Aktiv -> Favoriten klicken und Zeilenzahl prüfen
const filterTest = [];
for (const [id, name] of [["tab-filter-active", "Aktiv"], ["tab-filter-favorites", "Favoriten"], ["tab-filter-all", "Alle"]]) {
  await p.evaluate((bid) => document.getElementById(bid)?.click(), id);
  await p.waitForTimeout(600);
  const n = await p.evaluate(() => document.getElementById("hermes-profiles-list")?.querySelectorAll("button").length ?? -1);
  const aktivKlasse = await p.evaluate((bid) => document.getElementById(bid)?.className.includes("font-bold"), id);
  filterTest.push(`${name}: ${n} Zeilen, Button aktiv=${aktivKlasse}`);
}
console.log("Filter:", filterTest.join(" | "));

// b) Avatar: ersten Eintrag wählen, dann zweiten — Preview-src muss wechseln
const av = await p.evaluate(async () => {
  const list = document.getElementById("hermes-profiles-list");
  const zeilen = [...(list?.querySelectorAll("button") || [])];
  const src1 = document.getElementById("prof-edit-avatar-preview")?.src || "";
  zeilen[0]?.click();
  await new Promise((r) => setTimeout(r, 500));
  const srcA = document.getElementById("prof-edit-avatar-preview")?.src || "";
  zeilen[1]?.click();
  await new Promise((r) => setTimeout(r, 500));
  const srcB = document.getElementById("prof-edit-avatar-preview")?.src || "";
  return { srcVor: src1.slice(-40), srcA: srcA.slice(-40), srcB: srcB.slice(-40), wechselt: srcA !== srcB };
});
console.log("Avatar:", JSON.stringify(av));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await b.close();
