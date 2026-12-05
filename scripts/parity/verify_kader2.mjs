// Verifikation Agenten-Kader (Katalog) — liest den LIVE-Host, nicht die frozen Liste.
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(String(e).slice(0, 110)));
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded", timeout: 90000 });
await p.waitForTimeout(8000);
const host = () => p.evaluate(() => {
  const h = document.getElementById("hermes-profiles-list-host");
  const erste = h?.querySelector("button");
  return {
    zeilen: h ? h.querySelectorAll("button").length : -1,
    fett: erste?.querySelector(".font-bold")?.textContent?.trim() || "",
    klein: erste?.querySelector(".text-\\[11px\\]")?.textContent?.trim() || "",
    sichtbar: h ? h.offsetParent !== null : false,
    countAll: document.getElementById("count-all")?.textContent,
    countActive: document.getElementById("count-active")?.textContent,
    countFav: document.getElementById("count-favorites")?.textContent,
  };
});
console.log("Basis:", JSON.stringify(await host()));
// a) Filter
const filterRes = [];
for (const [id, name] of [["tab-filter-active", "Aktiv"], ["tab-filter-favorites", "Favoriten"], ["tab-filter-all", "Alle"]]) {
  await p.evaluate((bid) => document.getElementById(bid)?.click(), id);
  await p.waitForTimeout(700);
  const z = await p.evaluate(() => document.getElementById("hermes-profiles-list-host")?.querySelectorAll("button").length ?? -1);
  filterRes.push(`${name}: ${z} Zeilen`);
}
console.log("Filter:", filterRes.join(" | "));
// b) Avatar-Wechsel
const av = await p.evaluate(async () => {
  const h = document.getElementById("hermes-profiles-list-host");
  const zeilen = [...(h?.querySelectorAll("button") || [])];
  zeilen[0]?.click();
  await new Promise((r) => setTimeout(r, 400));
  const srcA = document.getElementById("prof-edit-avatar-preview")?.src || "";
  zeilen[5]?.click();
  await new Promise((r) => setTimeout(r, 400));
  const srcB = document.getElementById("prof-edit-avatar-preview")?.src || "";
  const nameA = document.getElementById("prof-edit-person-name")?.value || "";
  return { srcA: srcA.slice(-45), srcB: srcB.slice(-45), wechselt: srcA !== srcB, personName: nameA };
});
console.log("Avatar:", JSON.stringify(av));
console.log("Page-Errors:", errs.length ? errs.join(" | ") : "0");
await p.screenshot({ path: "scripts/parity/shot_kader.png", clip: { x: 260, y: 0, width: 1340, height: 1000 } });
await b.close();
