import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(700);
await p.evaluate(()=>window.setTab&&window.setTab('items')); await p.waitForTimeout(3500);
console.log(await p.evaluate(()=>{
  const cards=[...document.querySelectorAll('#erp-items-list-container div.p-3')];
  const prod=cards.find(c=>/Stk\.|Lagerbestand/.test(c.innerText)) || cards[0];
  const kpi=document.querySelector('#items-main-subtitle')?.innerText || document.body.innerText.match(/\d+ Positionen[^\n]*/)?.[0];
  const chip=[...document.querySelectorAll('*')].filter(b=>b.children.length===0 && /von \d+ Artikeln|Positionen ·/.test(b.innerText||'')).map(b=>b.outerHTML.replace(/\s+/g,' ').slice(0,260));
  return JSON.stringify({kpi, chip, prodCard: prod?prod.outerHTML.replace(/\s+/g,' ').slice(0,3000):null},null,1);
}));
await b.close();
