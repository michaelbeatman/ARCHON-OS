import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('log-stream')); await p.waitForTimeout(3000);
console.log(JSON.stringify(await p.evaluate(()=>{
  const v=document.getElementById('view-log-stream');
  const cs=v?getComputedStyle(v):null;
  const find=(sel)=>{const e=v?.querySelector(sel); if(!e) return null; const c=getComputedStyle(e); return {bg:c.backgroundColor,color:c.color};};
  return {dark: document.documentElement.classList.contains('dark'),
    viewBg: cs?.backgroundColor, viewColor: cs?.color,
    vars: {bg: getComputedStyle(document.documentElement).getPropertyValue('--background'),
           card: getComputedStyle(document.documentElement).getPropertyValue('--card'),
           fg: getComputedStyle(document.documentElement).getPropertyValue('--foreground')},
    inner: find('pre') || find('div[id*=term]') || find('div[id*=log]')};
}),null,1));
await b.close();
