import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(5000);
console.log(JSON.stringify(await p.evaluate(async()=>{
  const el=document.getElementById('hermes-profiles-list');
  const host=document.getElementById('hermes-profiles-list-host');
  const res=await fetch('/api/agents/profiles'); const d=await res.json();
  const list=Array.isArray(d)?d:(d.profiles||d.items||[]);
  return {api: res.status, anzahl: list.length,
    container: el?{kinder:el.children.length, display:getComputedStyle(el).display}:null,
    host: host?{kinder:host.children.length, h:Math.round(host.getBoundingClientRect().height)}:null,
    ersteTexte: host?[...host.querySelectorAll('button')].slice(0,3).map(x=>x.innerText.replace(/\s+/g,' ').slice(0,40)):[]};
}),null,1));
await b.close();
