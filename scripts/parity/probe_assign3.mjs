import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const posts=[]; const status=[];
p.on("request", r=>{ if(r.url().includes("/kanban/bulk")) posts.push(r.postData()); });
p.on("response", r=>{ if(r.url().includes("/kanban/bulk")) status.push(r.status()); });
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(6000);
// Checkbox via Playwright klicken (echte Events)
await p.locator('#ops-kanban-columns-container-host input[type=checkbox]').first().check();
// Profil-select per selectOption
const sels = p.locator('#ops-kanban-columns-container-host select');
const count = await sels.count();
let profIdx = -1;
for (let i=0;i<count;i++){ const n = await sels.nth(i).locator('option').count(); if(n>5) profIdx=i; }
if (profIdx >= 0) {
  const opts = await sels.nth(profIdx).locator('option').all();
  const val = await opts[1].getAttribute('value');
  await sels.nth(profIdx).selectOption(val);
}
await p.locator('#ops-kanban-columns-container-host button', { hasText: 'Zuweisen' }).first().click();
await p.waitForTimeout(2500);
console.log("posts:", JSON.stringify(posts), "status:", JSON.stringify(status));
console.log("toast:", await p.evaluate(()=>document.getElementById('archon-kanban-toast')?.textContent || null));
await b.close();
