import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const errs=[]; p.on("pageerror",e=>errs.push(e.message.slice(0,140)));
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
await p.click('#btn-sidebar-settings').catch(async()=>{ await p.evaluate(()=>document.querySelector('[title*="Einstellungen"]')?.click()); });
await p.waitForTimeout(2500);
const r=await p.evaluate(()=>{
  const m=document.getElementById('system-settings-modal');
  if(!m) return {modal:false};
  const items=[...m.querySelectorAll('[data-legacy-click]')].map(b=>({l:(b.textContent||'').trim().slice(0,24), c:b.getAttribute('data-legacy-click').slice(0,42)}));
  return {modal:true, h:Math.round(m.getBoundingClientRect().height), textLen:(m.innerText||'').length,
          items: items.slice(0,8), n: items.length, text:(m.innerText||'').replace(/\n+/g,' | ').slice(0,200)};
});
console.log(JSON.stringify(r,null,1).slice(0,1300));
console.log("fehler:", JSON.stringify(errs.slice(0,3)));
await b.close();
