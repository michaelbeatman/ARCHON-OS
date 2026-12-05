import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const faelle=[["research","/research-lab","research-subtab-btn-labor"],["approval-policies","/autonomie","approvals-subtab-btn-finance"],["library","/zentralbibliothek","library-tab-btn-rag"]];
for (const [name,route,btn] of faelle){
  await p.goto("http://localhost:8501/app"+route+"?v="+Date.now(),{waitUntil:"domcontentloaded"});
  await p.waitForTimeout(3500);
  const vor = await p.evaluate(()=>document.querySelector('main').innerText.replace(/\s+/g,' ').slice(0,90));
  const ok = await p.evaluate(id=>{const e=document.getElementById(id); if(!e) return false; e.click(); return true;}, btn);
  await p.waitForTimeout(1200);
  const nach = await p.evaluate(()=>document.querySelector('main').innerText.replace(/\s+/g,' ').slice(0,90));
  console.log(`${name}: geklickt=${ok} geändert=${vor!==nach}`);
  console.log("   vorher:", vor.slice(0,70));
  console.log("   nachher:", nach.slice(0,70));
}
await b.close();
