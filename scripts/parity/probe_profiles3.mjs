import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(5000);
const r=await p.evaluate(()=>{
  const c=document.getElementById('hermes-profiles-list');
  const kette=[];
  let e=c;
  for(let i=0;i<5 && e;i++){ kette.push({tag:e.tagName, id:e.id||null, cls:(typeof e.className==='string'?e.className:'').slice(0,60), display:getComputedStyle(e).display, style:e.getAttribute('style')?.slice(0,60)}); e=e.parentElement; }
  return {kette, html:(c.innerHTML||'').slice(0,160)};
});
console.log(JSON.stringify(r,null,1).slice(0,1100));
await b.close();
