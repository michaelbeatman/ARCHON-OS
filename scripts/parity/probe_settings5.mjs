import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
await p.click('#btn-sidebar-settings'); await p.waitForTimeout(1500);
const tabs = await p.evaluate(()=>[...document.querySelectorAll('[data-legacy-click^="setSettingsTab"]')].map(b=>b.id));
const results=[];
for (const id of tabs.slice(0,6)) {
  await p.click('#'+id); await p.waitForTimeout(350);
  const r = await p.evaluate(()=>{
    const m=document.getElementById('system-settings-modal');
    const sicht=[...m.querySelectorAll('[id^="settings-tab-"]')].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.id.replace('settings-tab-',''));
    return sicht.join(',');
  });
  results.push(id.replace('btn-tab-','')+'→'+r);
}
const closeOk = await p.evaluate(()=>{ document.querySelector('#system-settings-modal [data-legacy-click*="closeSystemSettingsModal"]')?.click(); return true; });
await p.waitForTimeout(800);
const weg = await p.evaluate(()=>!document.getElementById('system-settings-modal'));
console.log("Tabs:", results.join(' | '));
console.log("schließt:", weg);
await b.close();
