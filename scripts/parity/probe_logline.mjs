import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('log-stream')); await p.waitForTimeout(6000);
console.log(JSON.stringify(await p.evaluate(()=>{
  const c=document.getElementById('logstream-audit-console');
  if(!c) return {none:true};
  const kids=[...c.children].slice(0,3).map(k=>k.outerHTML.replace(/\s+/g,' ').slice(0,320));
  return {n:c.children.length, kids, cls:c.className.slice(0,120)};
}),null,1));
await b.close();
