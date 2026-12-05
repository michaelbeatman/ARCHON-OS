import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3000);
const h=await p.evaluate(()=>{
  const a=document.querySelector('aside');
  return a.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g,'[ICON]').replace(/<img[^>]*>/g,'[IMG]').replace(/\s+/g,' ');
});
fs.writeFileSync("scripts/parity/aside_classic.html", h, "utf8");
console.log("len", h.length);
console.log(h.slice(0,1800));
await b.close();
