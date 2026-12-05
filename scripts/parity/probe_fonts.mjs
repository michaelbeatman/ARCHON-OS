import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const check=()=>p.evaluate(()=>{
  const el=document.querySelector('#view-items') || document.body;
  const mono=[...el.querySelectorAll('*')].find(x=>getComputedStyle(x).fontFamily.includes('Mono'));
  return {
    monoLoaded: document.fonts.check('12px "JetBrains Mono"'),
    outfitLoaded: document.fonts.check('12px "Outfit"'),
    monoFamily: mono?getComputedStyle(mono).fontFamily.slice(0,60):null,
    faces: [...document.fonts].map(f=>f.family+' '+f.status).slice(0,8),
  };
});
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3000);
console.log("CLASSIC", JSON.stringify(await check()));
await p.goto("http://localhost:8501/app/artikel",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3500);
console.log("REACT  ", JSON.stringify(await check()));
await b.close();
