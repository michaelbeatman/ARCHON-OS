import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const m=()=>p.evaluate(()=>{
  const f=document.getElementById('archon-sidebar-footer'); if(!f) return null;
  const cs=getComputedStyle(f); const r=f.getBoundingClientRect();
  return {box:[Math.round(r.y),Math.round(r.height)], pad:cs.padding, gap:cs.gap, disp:cs.display,
    kids:[...f.children].map(c=>{const k=c.getBoundingClientRect(); const s=getComputedStyle(c);
      return [Math.round(k.y),Math.round(k.height), s.marginTop+'/'+s.marginBottom, (c.className||'').toString().slice(0,28)];})};
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(2500);
console.log("CLASSIC", JSON.stringify(await m()));
await p.goto("http://localhost:8501/app/artikel?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log("REACT  ", JSON.stringify(await m()));
await b.close();
