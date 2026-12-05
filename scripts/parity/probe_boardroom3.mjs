// Kurzdiagnose Boardroom 3: was steht wirklich in den Portal-Zielen?
import { chromium } from "playwright";
import fs from "node:fs";
const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 150)); });
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(7000);
const r = await p.evaluate(async () => {
  const dump = (id) => {
    const el = document.getElementById(id);
    if (!el) return { found: false };
    const kinder = [...el.childNodes].map((k) => ({
      typ: k.nodeType,
      tag: k.tagName || "(text)",
      klasse: (k.className || "").slice?.(0, 40) || "",
      text: (k.textContent || "").replace(/\s+/g, " ").slice(0, 70),
      html: (k.outerHTML || JSON.stringify(k.textContent)).slice(0, 120),
      display: k.nodeType === 1 ? getComputedStyle(k).display : "-",
    }));
    return { found: true, html: el.outerHTML.slice(0, 200), kinder };
  };
  // Netzwerk: haben die fetches stattgefunden und was kam zurück?
  const apis = {};
  for (const u of ["/api/boardroom/frameworks", "/api/boardroom/history"]) {
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(8000) });
      const j = await res.json();
      apis[u] = { status: res.status, art: Array.isArray(j) ? "array" : typeof j, laenge: Array.isArray(j) ? j.length : Object.keys(j || {}).length };
    } catch (e) { apis[u] = { fehler: String(e).slice(0, 80) }; }
  }
  const res = performance.getEntriesByType("resource").filter((r2) => r2.name.includes("/api/boardroom")).map((r2) => r2.name.split("/").slice(-2).join("/"));
  return {
    liste: dump("boardroom-history-list"),
    badge: dump("boardroom-history-count-badge"),
    summary: dump("boardroom-framework-summary"),
    apis,
    boardroomFetches: res.slice(0, 6),
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
