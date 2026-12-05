import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const urls=[];
p.on("request", r => { const u=r.url(); if(u.includes("/api/")) urls.push(u.replace("http://localhost:8501","")); });
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(600);
await p.evaluate(()=>window.setTab&&window.setTab('watchdog')); await p.waitForTimeout(5000);
const info=await p.evaluate(()=>{
  const bad=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && /SOFORT-ALARM/.test(e.textContent||''));
  let node=bad[0], chain=[];
  for(let i=0;i<5&&node;i++){chain.push(node.tagName+(node.id?'#'+node.id:'')); node=node.parentElement;}
  return {karten: bad.length, kette: chain};
});
console.log("API:", JSON.stringify([...new Set(urls)].filter(u=>/watchdog|news|radar|feed/i.test(u))));
console.log("DOM:", JSON.stringify(info));
await b.close();
