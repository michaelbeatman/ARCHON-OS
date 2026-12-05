import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const find=()=>p.evaluate(()=>{
  const v=document.getElementById('view-log-stream'); if(!v) return {none:true};
  const out=[];
  for (const el of v.querySelectorAll('*')) {
    const cs=getComputedStyle(el); const r=el.getBoundingClientRect();
    const m=cs.backgroundColor.match(/\d+/g);
    if (!m) continue;
    const lum=(+m[0]*0.299 + +m[1]*0.587 + +m[2]*0.114);
    if (lum<90 && r.width>200 && r.height>80) {
      out.push({tag:el.tagName.toLowerCase(), id:el.id||'', cls:(el.className||'').toString().slice(0,50),
        box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)], bg:cs.backgroundColor});
      if (out.length>=6) break;
    }
  }
  return out;
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('log-stream')); await p.waitForTimeout(3000);
console.log("CLASSIC", JSON.stringify(await find(),null,1));
await p.goto("http://localhost:8501/app/telemetrie",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3200);
console.log("REACT  ", JSON.stringify(await find(),null,1));
await b.close();
