import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
for (const [name,url] of [["React","/app/agenten-kader"],["Klassisch","/"]]) {
  await p.goto(BASE+url,{waitUntil:"domcontentloaded"});
  if (name==="Klassisch"){ await p.waitForTimeout(700); await p.evaluate(()=>window.setTab&&window.setTab('agent-profiles')); }
  await p.waitForTimeout(3200);
  console.log(name, JSON.stringify(await p.evaluate(()=>{
    const a=document.querySelector('aside'); const v=[...document.querySelectorAll('[id^="view-"]')].filter(x=>x.getBoundingClientRect().width>200)[0];
    const r=a?.getBoundingClientRect();
    return {aside: r?[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]:null,
      view: v?v.id:null, viewBox: v?[Math.round(v.getBoundingClientRect().x),Math.round(v.getBoundingClientRect().width)]:null,
      bodyScroll: document.documentElement.scrollWidth, dpr: window.devicePixelRatio};
  })));
}
await b.close();
