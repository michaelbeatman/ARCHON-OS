import { chromium } from "playwright";
import fs from "node:fs";
const BASE="http://localhost:8501";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000}, storageState: st});
const p=await ctx.newPage();
const info=()=>p.evaluate(()=>({url:location.pathname,
  views:[...document.querySelectorAll('[id^="view-"]')].filter(v=>v.getBoundingClientRect().width>200).map(v=>v.id),
  login: !!document.querySelector('input[type=password]'),
  items: null}));
await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(2500);
console.log("CLASSIC", JSON.stringify(await info()), "api:", await p.evaluate(async()=>(await fetch('/api/erp/items')).status));
await p.goto(BASE+"/app/dashboard",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log("REACT  ", JSON.stringify(await info()), "api:", await p.evaluate(async()=>(await fetch('/api/erp/items')).status));
await b.close();
