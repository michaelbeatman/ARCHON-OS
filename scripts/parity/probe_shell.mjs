import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const shell=()=>p.evaluate(()=>{
  const q=(s)=>document.querySelector(s);
  const info=(el,name)=>{ if(!el) return {name, none:true};
    const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
    return {name, box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],
      pad:cs.padding, mar:cs.margin, gap:cs.gap, disp:cs.display, h:cs.height}; };
  return [info(document.body,'body'), info(q('main'),'main'), info(q('aside'),'aside'),
          info(document.getElementById('view-items'),'view'),
          info(document.getElementById('main-viewport-scroll'),'scroll'),
          info(document.getElementById('items-global-header'),'header')];
});
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(2800);
console.log("CLASSIC", (await shell()).map(x=>`${x.name} ${JSON.stringify(x.box)} pad=${x.pad}`).join(" | "));
await p.goto(BASE+"/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3200);
console.log("REACT  ", (await shell()).map(x=>`${x.name} ${JSON.stringify(x.box)} pad=${x.pad}`).join(" | "));
await b.close();
