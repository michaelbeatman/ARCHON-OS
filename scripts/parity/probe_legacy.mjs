import { chromium } from "playwright";
const b=await chromium.launch();
const p=await b.newPage({viewport:{width:1600,height:1000}});
const errs=[];
p.on("pageerror", e=>errs.push("PAGEERROR: "+e.message.slice(0,160)));
p.on("console", m=>{ if(m.type()==="error") errs.push("CONSOLE: "+m.text().slice(0,160)); });
p.on("requestfailed", r=>errs.push("FAILED: "+r.url().slice(0,120)+" "+r.failure()?.errorText));
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"});
await p.waitForTimeout(4000);
const st = await p.evaluate(()=>({
  title: document.title,
  sidebar: !!document.querySelector('aside'),
  navCount: document.querySelectorAll('aside button').length,
  hasSetTab: typeof window.setTab,
  viewVisible: [...document.querySelectorAll('[id^="view-"]')].filter(v=>v.getBoundingClientRect().width>200).map(v=>v.id),
}));
console.log("state:", JSON.stringify(st));
console.log("fehler:", JSON.stringify(errs.slice(0,6), null, 1));
await b.close();
