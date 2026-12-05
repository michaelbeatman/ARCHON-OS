import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
const logs=[]; p.on("console", m=>{ if(["error","warning"].includes(m.type())) logs.push(m.type()+": "+m.text().slice(0,120)); });
p.on("pageerror", e=>logs.push("pageerror: "+e.message.slice(0,160)));
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(5500);
const r = await p.evaluate(async()=>{
  const j=async(u)=>{try{const r=await fetch(u);return r.status;}catch(e){return 'ERR '+e.message;}};
  return {
    health: await j('/api/system/health'),
    guardian: await j('/api/guardian/stats'),
    profiles: await j('/api/hermes/profiles'),
    approvals: await j('/api/operations/approvals/requests'),
    kanban: await j('/api/operations/kanban/tasks'),
    audit: await j('/api/operations/governance/audit-log?limit=8'),
  };
});
console.log("endpunkte:", JSON.stringify(r));
console.log("logs:", JSON.stringify(logs.slice(0,5)));
await b.close();
