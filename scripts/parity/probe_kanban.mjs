import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const posts=[];
p.on("request", r=>{ if(r.url().includes("/kanban/bulk")) posts.push(r.method()+" "+r.url().replace("http://localhost:8501","")); });
p.on("response", r=>{ if(r.url().includes("/kanban/bulk")) posts.push("-> "+r.status()); });
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(4500);
const info = await p.evaluate(()=>{
  const host=document.getElementById('ops-kanban-columns-container-host') || document.getElementById('ops-kanban-columns-container');
  const c=host;
  const orig=document.getElementById('ops-kanban-columns-container');
  const boxes=c?c.querySelectorAll('input[type=checkbox]'):[];
  return {container: !!c, checkboxen: boxes.length, karten: c?c.querySelectorAll('input[type=checkbox]').length:0,
          text: c?(c.innerText||'').replace(/\s+/g,' ').slice(0,90):null,
          originalSichtbar: orig ? getComputedStyle(orig).display !== 'none' : null};
});
// Auswahl + Verschieben testen
const act = await p.evaluate(async()=>{
  const c=document.getElementById('ops-kanban-columns-container-host') || document.getElementById('ops-kanban-columns-container');
  const cb=c?.querySelector('input[type=checkbox]');
  if(!cb) return {keinCb:true};
  cb.click();
  await new Promise(r=>setTimeout(r,300));
  const btn=[...c.querySelectorAll('button')].find(b=>b.textContent.trim()==='Verschieben');
  if(!btn) return {keinButton:true};
  btn.click();
  await new Promise(r=>setTimeout(r,6000));
  return {geklickt:true, counter: document.getElementById('ops-kanban-bulk-count')?.textContent, toast: document.getElementById('archon-kanban-toast')?.textContent};
});
console.log("board:", JSON.stringify(info));
console.log("aktion:", JSON.stringify(act));
console.log("netz:", JSON.stringify(posts));
await b.close();
