import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1,storageState:st});
const p=await ctx.newPage();
for (const u of ["/app/agenten-kader","/app/telemetrie","/app/artikel"]) {
  await p.goto("http://localhost:8501"+u,{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3200);
  console.log(u, JSON.stringify(await p.evaluate(()=>({
    iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio,
    bodyZoom: getComputedStyle(document.body).zoom, htmlZoom: getComputedStyle(document.documentElement).zoom,
    bodyW: Math.round(document.body.getBoundingClientRect().width),
    aside: (()=>{const a=document.querySelector('aside'); return a?Math.round(a.getBoundingClientRect().width):null;})(),
    meta: document.querySelector('meta[name=viewport]')?.content || null,
  }))));
}
await b.close();
