import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const m=()=>p.evaluate(()=>{
  const v=document.querySelector('#view-agent-profiles') || [...document.querySelectorAll('[id^="view-"]')].find(x=>x.getBoundingClientRect().width>200);
  if(!v) return null;
  const r=v.getBoundingClientRect();
  const hdr=v.querySelector('header') || v.querySelector('[id$="global-header"]');
  const hr=hdr?hdr.getBoundingClientRect():null;
  return {view:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],
          hdr: hr?[Math.round(hr.x),Math.round(hr.y),Math.round(hr.width),Math.round(hr.height)]:null,
          hdrH: hr?getComputedStyle(hdr).height:null};
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('agent-profiles')); await p.waitForTimeout(3000);
console.log("CLASSIC", JSON.stringify(await m()));
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3500);
console.log("REACT  ", JSON.stringify(await m()));
await b.close();
