import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const posts=[], statuses=[];
p.on("request", r=>{ if(r.url().includes("/kanban/bulk")) posts.push(r.postData()); });
p.on("response", r=>{ if(r.url().includes("/kanban/bulk")) statuses.push(r.status()); });
await p.goto("http://localhost:8501/app/operations?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(6000);
const info = await p.evaluate(()=>{
  const h=document.getElementById('ops-kanban-columns-container-host');
  return {buttons:[...h.querySelectorAll('button')].map(b=>b.textContent.trim().slice(0,14)),
          selects:[...h.querySelectorAll('select')].map(s=>s.options.length)};
});
console.log("dom:", JSON.stringify(info));
// select per JS auf React setzen: nativer Setter + input/change
const ok = await p.evaluate(async()=>{
  const h=document.getElementById('ops-kanban-columns-container-host');
  const cb=h.querySelector('input[type=checkbox]'); cb.click();
  const sels=[...h.querySelectorAll('select')];
  const prof=sels.reduce((a,b)=>b.options.length>a.options.length?b:a, sels[0]);
  const setter=Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value').set;
  setter.call(prof, prof.options[1].value);
  prof.dispatchEvent(new Event('input',{bubbles:true}));
  prof.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,400));
  const btn=[...h.querySelectorAll('button')].find(b=>b.textContent.trim()==='Zuweisen');
  btn.click();
  await new Promise(r=>setTimeout(r,2500));
  return {profil:prof.options[1].textContent, toast:document.getElementById('archon-kanban-toast')?.textContent||null};
});
console.log("aktion:", JSON.stringify(ok));
console.log("posts:", JSON.stringify(posts), "status:", JSON.stringify(statuses));
await b.close();
