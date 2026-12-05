import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000}, storageState: st});
const p=await ctx.newPage();
const dump=()=>p.evaluate(()=>{
  const v=[...document.querySelectorAll('[id^="view-"]')].filter(x=>x.getBoundingClientRect().width>200)[0];
  if(!v) return {none:true};
  const kids=[...v.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().width>1).slice(0,8).map(e=>{
    const r=e.getBoundingClientRect();
    return [e.tagName.toLowerCase(), (e.id||''), Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];
  });
  return {id:v.id, n:v.querySelectorAll('*').length, kids};
});
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3000);
console.log("CLASSIC", JSON.stringify(await dump()));
await p.goto(BASE+"/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3500);
console.log("REACT  ", JSON.stringify(await dump()));
await b.close();
