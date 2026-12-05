import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);

// 1) Palette-Knopf im Footer vorhanden?
const knopf = await p.evaluate(()=>{
  const b=document.getElementById('btn-sidebar-css-studio');
  return {da:!!b, titel:b?.getAttribute('title'), hTextWeg: !document.querySelector('#btn-sidebar-css-studio')?.textContent?.includes('H')};
});

// 2) Alt+S öffnet
await p.keyboard.press('Alt+s');
await p.waitForTimeout(900);
const perTaste = await p.evaluate(()=>{
  const d=[...document.querySelectorAll('[role=dialog]')].find(x=>/CSS-Live-Studio/.test(x.textContent||''));
  return !!d;
});

// 3) CSS live anwenden
await p.evaluate(()=>{
  const ta=document.querySelector('[role=dialog] textarea');
  const setter=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;
  setter.call(ta,'body{outline:7px solid rgb(1,2,3);}');
  ta.dispatchEvent(new Event('input',{bubbles:true}));
});
await p.waitForTimeout(600);
const angewandt = await p.evaluate(()=>{
  const s=document.getElementById('archon-css-studio-preview');
  return {style: !!s, inhalt:(s?.textContent||'').slice(0,40), outline:getComputedStyle(document.body).outlineWidth};
});

// 4) Schließen per ✕
await p.click('[role=dialog] button[aria-label="Schließen"]');
await p.waitForTimeout(500);
const zu = await p.evaluate(()=>![...document.querySelectorAll('[role=dialog]')].some(x=>/CSS-Live-Studio/.test(x.textContent||'')));

console.log("Knopf:", JSON.stringify(knopf));
console.log("Alt+S öffnet:", perTaste, "| CSS aktiv:", JSON.stringify(angewandt), "| schließt:", zu);
await b.close();
