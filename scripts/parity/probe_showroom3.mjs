// Showroom: "Alle"-Tab direkt per ID klicken — setzt die Kategorie zurück?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/showroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(9000); // Baum langsam — diesmal richtig warten
const snap = () => p.evaluate(() => ({
  titel: (document.getElementById("showroom-main-title")?.innerText || "").trim(),
  badge: (document.getElementById("showroom-projects-count-badge")?.innerText || "").trim(),
  labels: [...document.querySelectorAll('[id^="showroom-tab-btn-"]')].map((e) => (e.innerText || "").replace(/\s+/g, " ").trim()),
  baum: (document.getElementById("showroom-tree-container")?.innerText || "").replace(/\s+/g, " ").slice(0, 120),
}));
console.log("Anfang:", JSON.stringify(await snap()));
await p.click("#showroom-tab-btn-medien");
await p.waitForTimeout(1000);
console.log("nach Medien:", JSON.stringify(await snap()));
await p.click("#showroom-tab-btn-all");
await p.waitForTimeout(1000);
console.log("nach Alle:", JSON.stringify(await snap()));
await b.close();
