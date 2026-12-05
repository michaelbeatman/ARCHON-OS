// Verifikation Design B (feldgenau): Nach jedem Tab-Klick (Substate-Tausch +
// DataLayer-Remount) muss die sichtbare Ansicht LIVE-Daten zeigen. Marker werden
// live aus der API gezogen (explizite Feld-Extraktion, kein Raten). Leere APIs
// werden als Leerzustand protokolliert (Text zur manuellen Sichtung).
// Aufruf: node scripts/parity/verify_live_tabs2.mjs [batchA|batchB]
// Ausgabe: scripts/parity/live-tabs-report[-B].json
import { chromium } from "playwright";
import fs from "node:fs";

// Extraktoren laufen IM BROWSER (Cookie vorhanden), liefern {c: count, m: marker}
const SPECS = {
  operations: {
    route: "/operations",
    markers: [
      { api: "/api/operations/projects/overview", ex: "j=>{const t=(j.in_progress||[]).concat(j.completed||[])[0];return{c:(j.in_progress||[]).length+(j.completed||[]).length,m:t&&t.title}}" },
      { api: "/api/operations/kanban/tasks", ex: "j=>{const cols=Object.values(j.columns||{});const col=cols.find(c=>c.length);return{c:cols.reduce((a,b)=>a+b.length,0),m:col&&col[0].title}}" },
      { api: "/api/operations/org-chart", ex: "j=>({c:Object.keys(j).length,m:j.tier1_executive&&j.tier1_executive.chairman&&j.tier1_executive.chairman.name})" },
    ],
  },
  watchdog: {
    route: "/internet-watchdog",
    markers: [
      { api: "/api/v1/watchdog/config", ex: "j=>{const f=j.recent_findings||[];const first=f[0]||{};return{c:f.length,m:first.title||first.name||first.url||first.summary||null}}" },
      { api: "/api/v1/watchdog/free-tier", ex: "j=>{const ls=(j.last_scan||'').match(/T(\\d{2}:\\d{2})/);return{c:1,m:ls?'Letzter Scan: '+ls[1]:null}}" },
    ],
  },
  addresses: {
    route: "/crm",
    markers: [
      { api: "/api/crm/contacts", ex: "j=>{const it=(j.items||[])[0]||{};return{c:j.total||0,m:it.name||it.firm||it.email||null}}" },
      { api: "/api/crm/report", ex: "j=>({c:j.total_contacts||0,m:null})" },
    ],
  },
  research: {
    route: "/research-lab",
    markers: [
      { api: "/api/v1/research/sources", ex: "j=>{const s=(j.sources||[])[0]||{};return{c:(j.sources||[]).length,m:s.name||s.domain}}" },
    ],
  },
  library: {
    route: "/zentralbibliothek",
    markers: [
      { api: "/api/v1/library/books", ex: "j=>{const bk=(j.books||[])[0]||{};return{c:j.count||0,m:bk.title||bk.filename}}" },
    ],
  },
  inbox: {
    route: "/eingang",
    markers: [
      { api: "/api/ceo-inbox/messages", ex: "j=>{const m=(j.messages||[])[0]||{};return{c:(j.messages||[]).length,m:m.payload&&m.payload.text?m.payload.text.slice(0,40):null}}" },
    ],
  },
  "log-stream": {
    route: "/telemetrie",
    markers: [
      { api: "/api/v1/container/all-logs", ex: "j=>{const l=(j.logs||'').split('\\n').filter(Boolean);const hit=l.find(x=>x.includes('ARCHON-OS'))||l[0]||'';return{c:l.length,m:hit?hit.slice(0,50):null}}" },
    ],
  },
  finance: {
    route: "/rechnungswesen",
    markers: [
      { api: "/api/operations/receipts", ex: "j=>{const r=(j.receipts||[])[0]||{};return{c:j.count||0,m:r.title||r.vendor||null}}" },
    ],
  },
  guardian: {
    route: "/token-guard",
    markers: [
      { api: "/api/guardian/stats", ex: "j=>({c:1,m:j.timeframe?'Zeitraum':null})", slow: true },
    ],
  },
  showroom: {
    route: "/showroom",
    markers: [
      { api: "/api/views/showroom/tree", ex: "j=>{const s=JSON.stringify(j);const m=s.match(/\\\"title\\\"\\s*:\\s*\\\"([^\\\"]{5,60})\\\"/);return{c:1,m:m?m[1]:null}}", slow: true },
    ],
  },
  "agent-profiles": {
    route: "/agenten-kader",
    markers: [
      { api: "/api/hermes/profiles", ex: "j=>{const a=Array.isArray(j)?j:j.items||[];return{c:a.length,m:a[0]&&a[0].name}}" },
    ],
  },
  items: {
    route: "/artikel",
    markers: [
      { api: "/api/erp/items", ex: "j=>{const i=(j.items||[])[0]||{};return{c:j.total||0,m:i.title}}" },
    ],
  },
  "approval-policies": {
    route: "/autonomie",
    markers: [
      { api: "/api/operations/approvals/policies", ex: "j=>{const p=(j.policies||[])[0]||{};return{c:(j.policies||[]).length,m:p.label}}" },
    ],
  },
  "ai-mastermind": {
    route: "/ai-boardroom",
    markers: [
      { api: "/api/boardroom/frameworks", ex: "j=>({c:Object.keys(j||{}).length,m:Object.keys(j||{})[0]||null})" },
    ],
  },
};

const batch = process.argv[2] || "batchA";
const ORDER =
  batch === "batchA"
    ? ["operations", "watchdog", "addresses", "research", "library", "inbox"]
    : ["log-stream", "finance", "guardian", "showroom", "agent-profiles", "items", "approval-policies", "ai-mastermind"];

const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

const fetchMarker = async (spec) => {
  try {
    return await p.evaluate(async ({ api, ex }) => {
      const res = await fetch(api, { signal: AbortSignal.timeout(25000) });
      const j = await res.json();
      const fn = eval(ex);
      const r = fn(j) || {};
      return { status: res.status, count: r.c ?? null, marker: r.m ? String(r.m).slice(0, 60) : null };
    }, spec);
  } catch (e) {
    return { status: 0, count: null, marker: null, error: String(e).slice(0, 100) };
  }
};

const visibleMarkers = async (markers) => {
  return p.evaluate((ms) => {
    const main = document.querySelector("#root main") || document.querySelector("main");
    const t = main?.innerText || "";
    return ms.filter((m) => m && t.includes(m));
  }, markers.filter(Boolean));
};

const waitAnyMarker = async (markers, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const vis = await visibleMarkers(markers);
    if (vis.length) return { ok: true, vis, ms: Date.now() - t0 };
    await p.waitForTimeout(400);
  }
  return { ok: false, vis: await visibleMarkers(markers), ms: Date.now() - t0 };
};

const report = { batch, errors, views: [] };

for (const name of ORDER) {
  const spec = SPECS[name];
  const entry = {
    view: name,
    groundTruth: [],
    base: null,
    tabs: [],
  };

  // ERST navigieren (Cookie/Origin!), dann Ground-Truth im Seitenkontext holen.
  const url = `http://localhost:8501/app${spec.route}?v=${Date.now()}`;
  try {
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  } catch {
    // Server unter Last (Docker/WSL) — einmal wiederholen statt abzubrechen.
    await p.waitForTimeout(4000);
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  }
  await p.waitForTimeout(1200);
  const gts = [];
  for (const m of spec.markers) {
    const gt = await fetchMarker(m);
    gts.push({ ...gt, api: m.api, slow: !!m.slow });
  }
  const liveMarkers = gts.filter((g) => g.marker && g.count > 0).map((g) => g.marker);
  entry.groundTruth = gts.map(({ api, status, count, marker }) => ({ api, status, count, marker }));

  await p.waitForTimeout(2300);

  if (liveMarkers.length) {
    const r = await waitAnyMarker(liveMarkers, 10000);
    entry.base = r.ok ? `BASIS LIVE: ${r.vis.join(" | ").slice(0, 70)}` : `Basis OHNE Marker (${liveMarkers.join(" | ").slice(0, 70)})`;
  } else {
    const head = await p.evaluate(() => (document.querySelector("#root main")?.innerText || "").replace(/\s+/g, " ").slice(0, 130));
    entry.base = `API leer (keine Marker) — Basistext: ${head}`;
  }

  const tabs = await p.evaluate(() =>
    [...(document.querySelector("#root main") || document).querySelectorAll('[role="tab"]')]
      .filter((e) => e.getBoundingClientRect().height > 6 && e.getAttribute("aria-selected") !== "true")
      .map((e) => ({ id: e.id || null, text: (e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 26) })),
  );
  for (const t of tabs.slice(0, 6)) {
    let el = null;
    if (t.id) el = await p.$(`main [id="${t.id}"]`);
    if (!el) continue;
    try {
      await el.click({ timeout: 4000 });
    } catch {
      entry.tabs.push({ tab: t.text, verdict: "Klick fehlgeschlagen" });
      continue;
    }
    await p.waitForTimeout(1200);
    if (liveMarkers.length) {
      const r = await waitAnyMarker(liveMarkers, 12000);
      entry.tabs.push({
        tab: t.text,
        verdict: r.ok ? `SUBSTATE LIVE (${r.ms} ms): ${r.vis.join(" | ").slice(0, 60)}` : `Substate OHNE Marker — ${liveMarkers.join(" | ").slice(0, 60)}`,
      });
    } else {
      const head = await p.evaluate(() => (document.querySelector("#root main")?.innerText || "").replace(/\s+/g, " ").slice(0, 110));
      entry.tabs.push({ tab: t.text, verdict: `API leer — Substate-Text: ${head}` });
    }
  }
  report.views.push(entry);
  console.log(`${name}:`);
  console.log(`  Basis: ${entry.base}`);
  for (const t of entry.tabs) console.log(`  Tab "${t.tab}": ${t.verdict}`);
}

fs.writeFileSync(`scripts/parity/live-tabs-report${batch === "batchA" ? "" : "-B"}.json`, JSON.stringify(report, null, 2));
console.log(`\nPage-Errors: ${errors.length}${errors.length ? "\n  " + errors.slice(0, 5).join("\n  ") : ""}`);
await b.close();
console.log(`Fertig (Batch ${batch}).`);
