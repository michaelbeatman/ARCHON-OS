import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const fehler=[];
p.on("response", r=>{ if(r.status()>=400) fehler.push(`${r.status()} ${r.url().replace('http://localhost:8501','')}`); });
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
const tabs = await p.evaluate(()=>[...document.querySelectorAll('[id^="ops-subtab"]')].map(e=>({id:e.id,t:e.textContent.trim().slice(0,18)})));
console.log("Tabs:", JSON.stringify(tabs));
for (const t of tabs.slice(0,4)) {
  await p.click('#'+t.id).catch(()=>{});
  await p.waitForTimeout(1500);
  const txt = await p.evaluate(()=>document.querySelector('main').innerText.replace(/\s+/g,' ').slice(0,80));
  console.log(`  ${t.id}: ${txt}`);
}
console.log("HTTP>=400:", JSON.stringify([...new Set(fehler)].slice(0,12), null, 0));
await b.close();
