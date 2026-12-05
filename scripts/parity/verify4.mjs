import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(7000);
console.log("Aktivität:", await p.evaluate(() => {
  const el = document.getElementById("prof-activity-log-terminal");
  return (el?.innerText || "(kein Element)").replace(/\s+/g, " ").slice(0, 160);
}));
console.log("Skills:", await p.evaluate(() => {
  const el = document.getElementById("prof-available-skills-tags");
  return (el?.innerText || "(kein Element)").replace(/\s+/g, " ").slice(0, 120);
}));
await p.goto("http://localhost:8501/app/eingang?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(6000);
console.log("Inbox-Panels:", await p.evaluate(() => {
  const ids = [...document.querySelectorAll('[id^="inbox-"]')].filter(e => (e.innerText||"").length > 20)
    .map(e => e.id + "=" + e.children.length);
  return ids.slice(0, 8).join(" | ") || "(keine gefüllten inbox-Container)";
}));
await b.close();
