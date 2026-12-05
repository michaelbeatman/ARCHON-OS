import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(5500);
const r=await p.evaluate(()=>{
  const c=document.getElementById('hermes-profiles-list-host')||document.getElementById('hermes-profiles-list');
  if(!c) return {keinContainer:true};
  const rr=c.getBoundingClientRect();
  return {kinder:c.children.length, h:Math.round(rr.height), w:Math.round(rr.width),
          display:getComputedStyle(c).display, overflow:getComputedStyle(c).overflow,
          ersteTexte:[...c.children].slice(0,3).map(e=>(e.textContent||'').replace(/\s+/g,' ').slice(0,40)),
          portale:c.querySelectorAll('[data-archon-marker]').length};
});
console.log(JSON.stringify(r,null,1).slice(0,600));
await b.close();
