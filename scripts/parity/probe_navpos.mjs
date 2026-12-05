import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const pos=()=>p.evaluate(()=>{
  const ids=['nav-operations','nav-items','nav-plugins','archon-sidebar-footer'];
  const out={};
  for(const id of ids){const e=document.getElementById(id); if(!e){out[id]=null;continue;} const r=e.getBoundingClientRect(); out[id]=[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];}
  const nav=document.querySelector('aside nav'); const nr=nav?nav.getBoundingClientRect():null;
  out.nav=nr?[Math.round(nr.x),Math.round(nr.y),Math.round(nr.width),Math.round(nr.height)]:null;
  return out;
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(2500);
console.log("CLASSIC", JSON.stringify(await pos()));
await p.goto("http://localhost:8501/app/artikel?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log("REACT  ", JSON.stringify(await pos()));
await b.close();
