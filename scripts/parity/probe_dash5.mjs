import { chromium } from "playwright";
import fs from "node:fs";
const st=JSON.parse(fs.readFileSync("scripts/parity/session.json","utf8"));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:1600,height:1000},storageState:st});
const p=await ctx.newPage();
await p.goto("http://localhost:8501/app/dashboard?v="+Date.now(),{waitUntil:"domcontentloaded"});
await p.waitForTimeout(3000);
const r=await p.evaluate(async()=>{
  const urls=['/api/system/health','/api/guardian/stats','/api/hermes/profiles','/api/operations/approvals/requests','/api/operations/kanban/tasks','/api/operations/governance/audit-log?limit=8'];
  const out={};
  for(const u of urls){
    const t0=performance.now();
    try{ const c=new AbortController(); const to=setTimeout(()=>c.abort(),8000);
      const res=await fetch(u,{signal:c.signal}); clearTimeout(to);
      out[u]=Math.round(performance.now()-t0)+'ms '+res.status;
    }catch(e){ out[u]='FEHLER '+e.name+' '+Math.round(performance.now()-t0)+'ms'; }
  }
  return out;
});
console.log(JSON.stringify(r,null,1));
await b.close();
