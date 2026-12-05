import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const grab=()=>p.evaluate(()=>{
  const v=document.getElementById('view-agent-profiles'); if(!v) return null;
  const hdr=v.querySelector('header') || v;
  const img=hdr.querySelector('img');
  const inputs=[...hdr.querySelectorAll('input')].slice(0,4).map(i=>[i.id||i.name||'', i.value, i.placeholder||'']);
  const tabs=[...v.querySelectorAll('[class*="header-tile"],button')].filter(e=>e.getBoundingClientRect().height>20&&e.getBoundingClientRect().height<90).slice(0,8).map(e=>e.innerText.replace(/\s+/g,' ').trim().slice(0,18));
  const title=(hdr.querySelector('h1,h2,strong')||{}).innerText||'';
  return {img: img?img.getAttribute('src'):null, imgBox: img?[Math.round(img.getBoundingClientRect().width),Math.round(img.getBoundingClientRect().height)]:null,
          inputs, title: title.slice(0,40), tabs};
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('agent-profiles')); await p.waitForTimeout(3200);
console.log("CLASSIC", JSON.stringify(await grab()));
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3600);
console.log("REACT  ", JSON.stringify(await grab()));
await b.close();
