import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/telemetrie",{waitUntil:"domcontentloaded"});
await p.waitForTimeout(6000);
console.log(JSON.stringify(await p.evaluate(()=>({
  url: location.pathname, views: [...document.querySelectorAll('[id^="view-"]')].map(v=>v.id),
  mainLen: (document.querySelector('main')?.innerText||'').replace(/\s+/g,' ').trim().length,
  snippet: (document.querySelector('main')?.innerText||'').replace(/\s+/g,' ').trim().slice(0,140),
})),null,1));
await b.close();
