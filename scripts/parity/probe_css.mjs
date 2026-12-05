import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/agenten-kader?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3200);
console.log(JSON.stringify(await p.evaluate(()=>{
  const v=document.getElementById('view-agent-profiles');
  const el=v?.children[1];
  if(!el) return {none:true};
  const cs=getComputedStyle(el);
  const rule=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}})
    .filter(r=>r.cssText && r.cssText.includes('nth-child(2)') && r.cssText.includes('agent-profiles'))
    .map(r=>r.cssText.slice(0,120));
  return {tag:el.tagName, cls:(el.className||'').toString().slice(0,50), h:Math.round(el.getBoundingClientRect().height),
          cssH:cs.height, inline:el.getAttribute('style'), rule};
}),null,1));
await b.close();
