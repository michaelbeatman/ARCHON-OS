import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"}); await p.waitForTimeout(5000);
console.log(JSON.stringify(await p.evaluate(async()=>{
  const host=document.getElementById('ops-kanban-columns-container-host');
  const sel=host?[...host.querySelectorAll('select')][1]:null;
  const res=await fetch('/api/hermes/profiles');
  const d=await res.json();
  return {status:res.status, typ:Array.isArray(d)?'array':typeof d, n:Array.isArray(d)?d.length:Object.keys(d).length,
          optionen: sel?sel.options.length:null};
})));
await b.close();
