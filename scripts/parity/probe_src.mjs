import { chromium } from "playwright";
const b=await chromium.launch();
const p=await b.newPage();
await p.goto("http://localhost:8501/",{waitUntil:"domcontentloaded"}); await p.waitForTimeout(3000);
console.log(JSON.stringify(await p.evaluate(()=>{
  const hits=[];
  for (const sheet of document.styleSheets) {
    let rules; try { rules=sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.selectorText && /(^|,)\s*(html|:root|body)\s*(,|$)/.test(r.selectorText) && /font-size/.test(r.cssText)) {
        hits.push({src: (sheet.href||'inline'), txt: r.cssText.slice(0,120)});
      }
    }
  }
  return {hits, fs: getComputedStyle(document.documentElement).getPropertyValue('--font-size'), html: getComputedStyle(document.documentElement).fontSize};
}),null,1));
await b.close();
