import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
await p.click('#btn-sidebar-settings'); await p.waitForTimeout(1500);
await p.click('#btn-tab-design'); await p.waitForTimeout(1000);
const r=await p.evaluate(()=>{
  const els=[...document.querySelectorAll('[id="settings-tab-design"]')];
  return els.map(e=>{
    const par=e.parentElement;
    return {tag:e.tagName, display:getComputedStyle(e).display, h:Math.round(e.getBoundingClientRect().height),
            parent: par? par.id||par.className.slice(0,30):null,
            parentDisplay: par? getComputedStyle(par).display : null,
            grandDisplay: par?.parentElement? getComputedStyle(par.parentElement).display : null};
  });
});
console.log("design-Panels:", JSON.stringify(r));
await b.close();
