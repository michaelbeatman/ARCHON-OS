import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const grab=()=>p.evaluate(()=>({
  html: getComputedStyle(document.documentElement).fontSize,
  body: getComputedStyle(document.body).fontSize,
  root: getComputedStyle(document.getElementById('root')||document.body).fontSize,
  h2: (()=>{const e=document.querySelector('#view-items h2'); return e?getComputedStyle(e).fontSize:null;})(),
  title: (()=>{const r=document.getElementById('view-items'); const e=[...r.querySelectorAll('span')].find(x=>/Archon OS Enterprise/.test(x.textContent||'')); return e?getComputedStyle(e).fontSize:null;})(),
}));
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3500);
console.log("CLASSIC", JSON.stringify(await grab()));
await p.goto(BASE+"/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(4000);
console.log("REACT  ", JSON.stringify(await grab()));
await b.close();
