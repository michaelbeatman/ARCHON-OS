import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const posts=[], statuses=[];
p.on("request", r=>{ if(r.url().includes("/kanban/bulk")) posts.push(r.postData()); });
p.on("response", r=>{ if(r.url().includes("/kanban/bulk")) statuses.push(r.status()); });
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(6000);

const host = p.locator('#ops-kanban-columns-container-host');
await host.locator('input[type=checkbox]').first().check();
await p.waitForTimeout(300);

// Profil-Dropdown: das <select> mit den meisten Optionen
const selects = host.locator('select');
const n = await selects.count();
let idx = 0, best = 0;
for (let i = 0; i < n; i++) {
  const c = await selects.nth(i).locator('option').count();
  if (c > best) { best = c; idx = i; }
}
const profSelect = selects.nth(idx);
const firstVal = await profSelect.locator('option').nth(1).getAttribute('value');
await profSelect.selectOption(firstVal);
await p.waitForTimeout(300);

await host.getByRole('button', { name: 'Zuweisen' }).first().click();
await p.waitForTimeout(3000);
console.log("profilValue:", firstVal, "| optionen:", best);
console.log("posts:", JSON.stringify(posts));
console.log("status:", JSON.stringify(statuses));
console.log("toast:", await p.evaluate(()=>document.getElementById('archon-kanban-toast')?.textContent || null));
await b.close();
