import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(7000);
const r=await p.evaluate(()=>{
  const out=[];
  document.querySelectorAll('main *').forEach(e=>{
    if(e.children.length===0){
      const t=(e.textContent||'').trim();
      if(/Demo/.test(t)) out.push(t.slice(0,70)+" ["+e.className+"]");
    }
  });
  return out;
});
console.log(JSON.stringify(r,null,1).slice(0,1000));
await b.close();
