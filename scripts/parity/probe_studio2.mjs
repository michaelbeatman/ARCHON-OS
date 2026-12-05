import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(3500);
await p.click('#btn-sidebar-css-studio');
await p.waitForTimeout(1200);
await p.evaluate(()=>{
  const ta=document.querySelector('[role=dialog] textarea');
  const setter=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;
  setter.call(ta,'body{--probe:1;}'); ta.dispatchEvent(new Event('input',{bubbles:true}));
});
await p.waitForTimeout(300);
await p.click('[role=dialog] button:has-text("Speichern")');
await p.waitForTimeout(2000);
const st2 = await p.evaluate(()=>{
  const d=document.querySelector('[role=dialog]');
  const txt=(d?.innerText||'').split('\n').filter(l=>/gespeichert|Fehler|Netzwerk/.test(l));
  return txt.join(' | ');
});
console.log("Speichern:", st2 || "(keine Meldung)");
await b.close();
