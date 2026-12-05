import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const m=()=>p.evaluate(()=>{
  const a=document.getElementById('watchdog-main-area');
  if(!a) return {none:true};
  return {kinder:a.children.length, h:Math.round(a.getBoundingClientRect().height),
    texte:[...a.querySelectorAll('*')].filter(e=>e.children.length===0&&(e.textContent||'').trim()).slice(0,6).map(e=>e.textContent.trim().slice(0,40))};
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('watchdog')); await p.waitForTimeout(4000);
console.log("CLASSIC", JSON.stringify(await m()));
await p.goto("http://localhost:8501/app/internet-watchdog?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(4200);
console.log("REACT  ", JSON.stringify(await m()));
await b.close();
