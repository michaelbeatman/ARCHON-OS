// Verifikation Design B: Nach dem Tab-Klick (Substate-Tausch) muss die
// sichtbare Ansicht LIVE-Daten zeigen — bewiesen gegen Ground-Truth-Marker,
// die live aus der API geholt werden (kein Text-Raten).
// Aufruf: node scripts/parity/verify_live_tabs.mjs [batchA|batchB]
// Ausgabe: scripts/parity/live-tabs-report.json
import { chromium } from "playwright";
import fs from "node:fs";

const VIEW_SPECS = {
  // batchA
  operations: {
    route: "/operations",
    marker: [
      { api: "/api/operations/projects/overview", tab: "#ops-subtab-projects" },
      { api: "/api/operations/kanban/tasks", tab: "#ops-subtab-kanban" },
      { api: "/api/operations/org-chart", tab: "#ops-subtab-org" },
    ],
  },
  watchdog: {
    route: "/internet-watchdog",
    marker: [
      { api: "/api/v1/watchdog/alarms", tab: "#watchdog-subtab-btn-radar" },
      { api: "/api/v1/watchdog/alarms", tab: "#watchdog-subtab-btn-sources" },
    ],
  },
  addresses: {
    route: "/crm",
    marker: [
      { api: "/api/crm/contacts", tab: "#crm-tab-btn-kontakte" },
      { api: "/api/crm/contacts", tab: "#crm-tab-btn-kunden" },
    ],
  },
  research: {
    route: "/research-lab",
    marker: [{ api: "/api/v1/research/sources", tab: "auto" }],
  },
  library: {
    route: "/zentralbibliothek",
    marker: [{ api: "/api/v1/library/books", tab: "auto" }],
  },
  inbox: {
    route: "/eingang",
    marker: [{ api: "/api/views/inbox/items", tab: "auto" }],
  },
  // batchB
  "log-stream": {
    route: "/telemetrie",
    marker: [{ api: "/api/v1/container/all-logs", tab: "auto" }],
  },
  finance: {
    route: "/rechnungswesen",
    marker: [{ api: "/api/operations/receipts", tab: "auto" }],
  },
  guardian: {
    route: "/token-guard",
    marker: [{ api: "/api/guardian/stats", tab: "auto", slow: true }],
  },
  showroom: {
    route: "/showroom",
    marker: [{ api: "/api/views/showroom/tree", tab: "auto", slow: true }],
  },
  "agent-profiles": {
    route: "/agenten-kader",
    marker: [{ api: "/api/hermes/profiles", tab: null }], // Basisliste 72 muss bleiben
  },
  items: {
    route: "/artikel",
    marker: [{ api: "/api/erp/items", tab: "auto" }],
  },
  "approval-policies": {
    route: "/autonomie",
    marker: [{ api: "/api/operations/approvals/policies", tab: "auto" }],
  },
  "ai-mastermind": {
    route: "/ai-boardroom",
    marker: [{ api: "/api/boardroom/frameworks", tab: "auto" }],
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

// Marker aus der API ziehen: erster "textartiger" String-Wert aus dem JSON
const markerFromApi = async (api) => {
  try {
    const r = await p.evaluate(async (u) => {
      const res = await fetch(u, { signal: AbortSignal.timeout(20000) });
      const j = await res.json();
      const vals = [];
      const walk = (v) => {
        if (typeof v === "string" && v.trim().length >= 5 && /[a-zA-Zäöüß]/.test(v)) vals.push(v);
        else if (v && typeof v === "object") {
          if (Array.isArray(v)) v.slice(0, 5).forEach(walk);
          else Object.values(v).slice(0, 8).forEach(walk);
        }
      };
      walk(j);
      return { status: res.status, marker: vals.find((x) => !/^[0-9\s.:-]+$/.test(x)) || null };
    }, api);
    return r;
  } catch (e) {
    return { status: 0, marker: null, error: String(e).slice(0, 120) };
  }
};

const waitMarker = async (marker, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const hit = await p.evaluate((m) => {
      const main = document.querySelector("#root main") || document.querySelector("main");
      return !!(main && (main.innerText || "").includes(m));
    }, marker);
    if (hit) return { ok: true, ms: Date.now() - t0 };
    await p.waitForTimeout(400);
  }
  return { ok: false, ms: Date.now() - t0 };
};

const report = { batch, errors, views: [] };

for (const name of ORDER) {
  const spec = VIEW_SPECS[name];
  const url = `http://localhost:8501/app${spec.route}?v=${Date.now()}`;
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3500);
  const entry = { view: name, base: {}, tabs: [] };

  for (const m of spec.marker) {
    const gt = await markerFromApi(m.api);
    const base = { api: m.api, status: gt.status, marker: gt.marker ? gt.marker.slice(0, 60) : null };
    if (!gt.marker) {
      base.verdict = "kein Marker extrahierbar (API leer/Fehler?)";
      if (m.tab === null) entry.base = base;
      else entry.tabs.push({ ...base, tab: m.tab });
      continue;
    }
    const r = await waitMarker(gt.marker, m.slow ? 15000 : 8000);
    base.verdict = r.ok ? `BASIS LIVE (${r.ms} ms)` : "Basis zeigt Marker nicht";
    if (m.tab === null) entry.base = base;
    else entry.tabs.push({ ...base, tab: m.tab });
    if (m.tab === null) continue;

    // Tab klicken -> Substate-Tausch -> Marker muss erneut erscheinen
    let el = null;
    if (m.tab === "auto") {
      el = await p.$('main [role="tab"]:not([aria-selected="true"])');
    } else {
      el = await p.$(m.tab);
    }
    if (!el) {
      entry.tabs.push({ api: m.api, tab: String(m.tab), verdict: "Tab-Element nicht gefunden" });
      continue;
    }
    const tabLabel = (await el.innerText()).replace(/\s+/g, " ").trim().slice(0, 30);
    await el.click({ timeout: 4000 });
    await p.waitForTimeout(1200); // Tausch + Remount laufen lassen
    const r2 = await waitMarker(gt.marker, m.slow ? 20000 : 12000);
    entry.tabs.push({
      api: m.api,
      tab: tabLabel || String(m.tab),
      verdict: r2.ok ? `SUBSTATE LIVE (${r2.ms} ms)` : "Substate zeigt Marker NICHT (Capture/leer)",
    });
    // zurück frisch laden für den nächsten Marker
    await p.goto(`http://localhost:8501/app${spec.route}?v=${Date.now()}`, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(2500);
  }
  report.views.push(entry);
  console.log(`${name}:`);
  if (entry.base.verdict) console.log(`  Basis: ${entry.base.verdict}`);
  for (const t of entry.tabs) console.log(`  Tab "${t.tab}": ${t.verdict}`);
}

fs.writeFileSync(`scripts/parity/live-tabs-report${batch === "batchA" ? "" : "-B"}.json`, JSON.stringify(report, null, 2));
console.log(`\nPage-Errors: ${errors.length}${errors.length ? "\n  " + errors.slice(0, 5).join("\n  ") : ""}`);
await b.close();
console.log(`Fertig (Batch ${batch}).`);
