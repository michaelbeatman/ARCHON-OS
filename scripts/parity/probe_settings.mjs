import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const errs=[]; p.on("pageerror",e=>errs.push(e.message.slice(0,140)));
await p.goto("http://localhost:8501/app/settings?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
const r=await p.evaluate(()=>{
  const m=document.getElementById('system-settings-modal');
  const btns=[...(m?m.querySelectorAll('[data-legacy-click]'):[])].map(b=>({
    label:(b.textContent||'').trim().slice(0,28), click:b.getAttribute('data-legacy-click').slice(0,50)
  }));
  return {modal:!!m, sichtbar: m? m.getBoundingClientRect().height : 0, textLen:(m?.innerText||'').length,
          knoepfe: btns.slice(0,10), anzahl: btns.length};
});
console.log(JSON.stringify(r,null,1).slice(0,1200));
console.log("fehler:", JSON.stringify(errs.slice(0,3)));
await b.close();
