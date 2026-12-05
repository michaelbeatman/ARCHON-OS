import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
for (const [name, route] of [["automation","/app/automation"],["master-chat","/app/master-chat"],["operations","/app/operations"]]) {
  await p.goto("http://localhost:8501"+route+"?v="+Date.now(),{waitUntil:"domcontentloaded"});
  await p.waitForTimeout(5500);
  const r = await p.evaluate(()=>{
    const host=document.getElementById('ops-kanban-columns-container-host');
    const orig=document.getElementById('ops-kanban-columns-container');
    const cb=host?host.querySelectorAll('input[type=checkbox]').length:0;
    const stale=orig?/konnte nicht geladen/.test(orig.innerText||''):null;
    return {host:!!host, boxen:cb, staleImOriginal:stale,
            originalSichtbar: orig?getComputedStyle(orig).display!=='none':null};
  });
  console.log(name, JSON.stringify(r));
}
await b.close();
