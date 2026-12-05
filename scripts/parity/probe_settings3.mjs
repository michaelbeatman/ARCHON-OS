import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
await p.click('#btn-sidebar-settings');
await p.waitForTimeout(2000);
const vorher = await p.evaluate(()=>{
  const m=document.getElementById('system-settings-modal');
  const sicht=[...m.querySelectorAll('[id^="settings-tab-"]')].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.id);
  return {sichtbarePanels: sicht};
});
await p.click('#btn-tab-design').catch(()=>{});
await p.waitForTimeout(1200);
const nachher = await p.evaluate(()=>{
  const m=document.getElementById('system-settings-modal');
  const sicht=[...m.querySelectorAll('[id^="settings-tab-"]')].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.id);
  const act=document.getElementById('btn-tab-design');
  return {sichtbarePanels: sicht, aktivBG: act?act.style.background:null,
          text: (document.getElementById('settings-tab-design')?.innerText||'').replace(/\n+/g,' | ').slice(0,120)};
});
console.log("beim Öffnen:", JSON.stringify(vorher));
console.log("nach Klick auf DESIGN:", JSON.stringify(nachher));
await b.close();
