import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const errs=[]; p.on("pageerror", e=>errs.push(e.message.slice(0,120)));
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(6000);
const r = await p.evaluate(()=>{
  const t=document.body.innerText.replace(/[ \t]+/g,' ');
  return {
    demoChips: document.querySelectorAll('.demo-chip').length,
    kpiZeilen: [...document.querySelectorAll('*')].filter(e=>/Flottenlast|Durchsatz|Kostenwächter|Stabilität/.test(e.textContent||'') && e.children.length===0).slice(0,6).map(e=>e.textContent.trim().slice(0,40)),
    text: t.slice(0,420)
  };
});
console.log(JSON.stringify(r,null,1).slice(0,1100));
console.log("fehler:", JSON.stringify(errs.slice(0,3)));
await b.close();
