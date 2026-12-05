import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/artikel?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log(JSON.stringify(await p.evaluate(()=>{
  const nav=document.querySelector('aside nav');
  return [...nav.children].slice(0,4).map(c=>{
    const r=c.getBoundingClientRect(); const cs=getComputedStyle(c);
    return {tag:c.tagName, cls:(c.className||'').toString().slice(0,40), h:Math.round(r.height), mb:cs.marginBottom, mt:cs.marginTop,
            kids:c.children.length};
  });
}),null,1));
await b.close();
