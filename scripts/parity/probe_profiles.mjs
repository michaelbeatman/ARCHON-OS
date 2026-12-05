import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const fehler=[];
p.on("response", r=>{ if(r.status()>=400) fehler.push(`${r.status()} ${r.url().replace('http://localhost:8501','')}`); });
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(5000);
const r = await p.evaluate(async()=>{
  const api = await fetch('/api/hermes/profiles').then(x=>x.json()).catch(e=>'ERR');
  const main=document.querySelector('main');
  return {
    apiStatus: Array.isArray(api)? `array ${api.length}` : typeof api,
    textLen: (main.innerText||'').length,
    auszug: (main.innerText||'').replace(/\s+/g,' ').slice(0,200),
    zeilen: main.querySelectorAll('[id^="profile-"], .profile-row, tr').length,
  };
});
console.log(JSON.stringify(r,null,1).slice(0,700));
console.log("HTTP>=400:", JSON.stringify([...new Set(fehler)].slice(0,8)));
await b.close();
