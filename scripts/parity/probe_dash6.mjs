import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(7000);
const r=await p.evaluate(()=>{
  const t=document.querySelector('main')?.innerText||'';
  return {demo: (t.match(/Demo/g)||[]).length, auszug: t.replace(/\n+/g,' | ').slice(0,520)};
});
console.log(JSON.stringify(r,null,1).slice(0,900));
await b.close();
