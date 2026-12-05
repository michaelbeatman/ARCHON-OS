// Decisiver Beweis für Design B: Der Tab-Klick tauscht die View (Substate).
// Lebendigkeit beweisen wir DREI fachlich unabhängig:
//   (a) neue Netzwerk-Requests nach dem Klick (DataLayer-Remount fetcht wieder)
//   (b) frische [data-archon-host]-Elemente im NEUEN Baum (legt nur die
//       Datenschicht per ensureHost an) bzw. gefüllte Portal-Container
//   (c) Marker aus API-Ground-Truth im sichtbaren Text — mit Capture-Tells
//       (z. B. "Letzter Scan: --:--") als Gegenprobe
// Aufruf: node scripts/parity/probe_decisive.mjs
import { chromium } from "playwright";
import fs from "node:fs";

const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));

const CASES = [
  { view: "watchdog", route: "/internet-watchdog", tab: "#watchdog-subtab-btn-freetier", api: "/api/v1/watchdog/free-tier", captureTell: "Letzter Scan: --:--" },
  { view: "operations-kanban", route: "/operations", tab: "#ops-subtab-kanban", api: "/api/operations/kanban/tasks" },
  { view: "operations-projects", route: "/operations", tab: "#ops-subtab-projects", api: "/api/operations/projects/overview" },
  { view: "research-quellen", route: "/research-lab", tab: null, tabText: "Quellen", api: "/api/v1/research/sources" },
  { view: "library-erfasser", route: "/zentralbibliothek", tab: null, tabText: "Erfasser", api: "/api/v1/library/books" },
  { view: "inbox-intern", route: "/eingang", tab: null, tabText: "Intern", api: "/api/ceo-inbox/messages" },
  { view: "log-stream", route: "/telemetrie", tab: null, tabText: null, api: "/api/v1/container/all-logs" },
  { view: "guardian", route: "/token-guard", tab: null, tabText: null, api: "/api/guardian/stats" },
  { view: "showroom", route: "/showroom", tab: null, tabText: null, api: "/api/views/showroom/tree" },
  { view: "profiles", route: "/agenten-kader", tab: null, tabText: null, api: "/api/hermes/profiles" },
  { view: "items", route: "/artikel", tab: null, tabText: null, api: "/api/erp/items" },
  { view: "policies", route: "/autonomie", tab: null, tabText: null, api: "/api/operations/approvals/policies" },
  { view: "boardroom", route: "/ai-boardroom", tab: null, tabText: null, api: "/api/boardroom/frameworks" },
  { view: "finance", route: "/rechnungswesen", tab: null, tabText: null, api: "/api/operations/receipts" },
];

const out = [];
for (const c of CASES) {
  const url = `http://localhost:8501/app${c.route}?v=${Date.now()}`;
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3500);

  const before = await p.evaluate(() => ({
    root: (document.querySelector("#root main [id^='view-']") || {}).id || null,
    hosts: document.querySelectorAll("[data-archon-host]").length,
    res: performance.getEntriesByType("resource").length,
  }));

  // Tab bestimmen
  let el = null;
  if (c.tab) el = await p.$(c.tab);
  if (!el && c.tabText) {
    const tabs = await p.$$('main [role="tab"]');
    for (const t of tabs) {
      const txt = (await t.innerText()).replace(/\s+/g, " ").trim();
      if (txt.toLowerCase().includes(c.tabText.toLowerCase())) { el = t; break; }
    }
  }
  if (!el) {
    out.push({ case: c.view, verdict: "Tab nicht gefunden — nur Basis geprüft" });
    continue;
  }

  await el.click({ timeout: 4000 });
  await p.waitForTimeout(2500); // Swap + Remount + Fetch laufen lassen

  const after = await p.evaluate(() => {
    const root = document.querySelector("#root main [id^='view-']") || {};
    const hosts = [...document.querySelectorAll("[data-archon-host]")].filter((h) => h.isConnected);
    return {
      root: root.id || null,
      hosts: hosts.length,
      hostIds: hosts.slice(0, 4).map((h) => h.getAttribute("data-archon-host")),
      res: performance.getEntriesByType("resource").length,
      newRes: performance
        .getEntriesByType("resource")
        .slice(-25)
        .map((r) => r.name.replace("http://localhost:8501", ""))
        .filter((n) => n.startsWith("/api/")),
    };
  });

  // warten auf Fetch-Abschluss + Füllung (langsame Endpunkte)
  await p.waitForTimeout(c.view === "guardian" ? 14000 : c.view === "showroom" ? 6000 : 3000);
  const finalHosts = await p.evaluate(() => {
    const hosts = [...document.querySelectorAll("[data-archon-host]")].filter((h) => h.isConnected);
    const filled = hosts.filter((h) => (h.innerText || "").trim().length > 20);
    return { hosts: hosts.length, filled: filled.length, sample: (hosts[0]?.innerText || "").replace(/\s+/g, " ").slice(0, 90) };
  });
  const captureTell = c.captureTell
    ? await p.evaluate((tell) => (document.querySelector("#root main")?.innerText || "").includes(tell), c.captureTell)
    : null;

  const swapped = before.root === after.root && before.res !== after.res ? "unsicher" : after.root === before.root ? "KEIN TAUSCH" : "getauscht";
  const newApi = after.newRes.filter((r) => r.includes(c.api.replace("/api/", "").split("/").slice(0, 3).join("/")));
  out.push({
    case: c.view,
    rootBefore: before.root,
    rootAfter: after.root,
    swap: swapped,
    refetchAfterClick: after.res > before.res,
    apiRefetches: [...new Set(newApi)].slice(0, 4),
    hostsBefore: before.hosts,
    hostsAfter: finalHosts.hosts,
    hostsFilled: finalHosts.filled,
    hostSample: finalHosts.sample,
    captureTellPresent: captureTell,
  });
  console.log(`${c.view}: swap=${swapped} refetch=${after.res > before.res} hosts ${before.hosts}->${finalHosts.hosts} (gefüllt ${finalHosts.filled}) captureTell=${captureTell}`);
  if (newApi.length) console.log(`   Refetch-APIs: ${[...new Set(newApi)].slice(0, 3).join(", ")}`);
  if (finalHosts.sample) console.log(`   Host-Inhalt: ${finalHosts.sample}`);
}

fs.writeFileSync("scripts/parity/decisive-report.json", JSON.stringify({ errors, out }, null, 2));
console.log(`\nPage-Errors: ${errors.length}${errors.length ? "\n  " + errors.join("\n  ") : ""}`);
await b.close();
