import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const grab=()=>p.evaluate(()=>{
  const root=document.getElementById('view-items');
  const out={};
  const find=(txt)=>[...root.querySelectorAll('span,div,strong')].find(e=>e.children.length===0 && (e.textContent||'').trim().startsWith(txt));
  for (const [k,t] of [['badge','ART-1001'],['title','Archon OS Enterprise'],['price','890.00 EUR'],['marge','Marge:']]) {
    const e=find(t); if(!e) { out[k]=null; continue; }
    const r=e.getBoundingClientRect(); const cs=getComputedStyle(e);
    out[k]=[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height),cs.fontSize,cs.fontFamily.split(',')[0]];
  }
  const list=document.getElementById('erp-items-list-container'); const lr=list.getBoundingClientRect();
  out.list=[Math.round(lr.x),Math.round(lr.y),Math.round(lr.width)];
  const card=list.querySelector('div'); if(card){const cr=card.getBoundingClientRect(); out.card=[Math.round(cr.x),Math.round(cr.y),Math.round(cr.width),Math.round(cr.height)];}
  return out;
});
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3500);
console.log("CLASSIC", JSON.stringify(await grab()));
await p.goto(BASE+"/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(4000);
console.log("REACT  ", JSON.stringify(await grab()));
await b.close();
