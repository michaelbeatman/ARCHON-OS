import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const m=()=>p.evaluate(()=>{
  const nav=document.querySelector('aside nav');
  const out={};
  // Säulenkopf = Element mit Text 'Operative Steuerung' ohne Button
  const els=[...nav.querySelectorAll('button,div')].filter(e=>/Operative Steuerung/i.test(e.textContent||'') && e.getBoundingClientRect().height<40);
  const e=els[0];
  if(e){const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); out.kopf=[Math.round(r.y),Math.round(r.height),cs.padding,cs.fontSize,cs.lineHeight];}
  // Abstand Kopf -> erster Button
  const first=document.getElementById('nav-operations');
  if(first&&e){const r2=first.getBoundingClientRect(); out.abstand=Math.round(r2.y - (e.getBoundingClientRect().y + e.getBoundingClientRect().height));}
  const navR=nav.getBoundingClientRect(); out.nav=[Math.round(navR.y),Math.round(navR.height),getComputedStyle(nav).padding];
  return out;
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(2500);
console.log("CLASSIC", JSON.stringify(await m()));
await p.goto("http://localhost:8501/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log("REACT  ", JSON.stringify(await m()));
await b.close();
