import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/operations",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3500);
console.log(JSON.stringify(await p.evaluate(async()=>({
  cookie: document.cookie,
  same: (await fetch('/api/erp/items')).status,
  api2: (await fetch('/api/projects')).status,
  origin: location.origin,
})),null,1));
await b.close();
