// Verifikation der neuen Datenwellen: Boardroom, Operations (Org/Workflows/
// Usecases), CRM-Badges, Plugins. Marker live aus der API geholt.
import { chromium } from "playwright";
import fs from "node:fs";

const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(String(e).slice(0, 150)));
const out = [];
const txt = () => p.evaluate(() => (document.querySelector("#root main")?.innerText || "").replace(/\s+/g, " "));
const waitText = async (needle, maxMs) => {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if ((await txt()).includes(needle)) return true;
    await p.waitForTimeout(400);
  }
  return false;
};

// ============ 1) Boardroom (Basis) ============
await p.goto("http://localhost:8501/app/ai-boardroom?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(5000);
const gtBoard = await p.evaluate(async () => {
  const r = await fetch("/api/boardroom/frameworks");
  const j = await r.json();
  const cats = Object.keys(j);
  let n = 0; for (const c of Object.values(j)) n += Object.keys(c || {}).length;
  return { cats: cats.length, n, erste: cats[0] };
});
const br = await p.evaluate(() => ({
  badge: (document.getElementById("boardroom-history-count-badge")?.innerText || "").trim(),
  liste: (document.getElementById("boardroom-history-list")?.innerHTML || "").replace(/\s+/g, " "),
  selectOptionen: document.querySelectorAll("#boardroom-framework-select option").length,
  summary: (document.getElementById("boardroom-framework-summary"))?.value?.slice(0, 60) || "",
}));
out.push({
  test: "boardroom-basis",
  erwartet: { badge: "0", frameworks: gtBoard.n, kategorien: gtBoard.cats },
  gemessen: { badge: br.badge, selectOptionen: br.selectOptionen, summaryKopf: br.summary, listenKopf: br.liste },
  ok: br.badge === "0" && br.selectOptionen >= gtBoard.n && br.summary.includes("Frameworks") && br.liste.includes("Verfügbare Frameworks"),
});

// Debatte-Tab (Substate-Tausch) — danach muss der frische Mount erneut füllen
const debatteTab = await p.$('main [role="tab"][id="boardroom-subtab-debate"], main #boardroom-subtab-debate');
if (debatteTab) {
  await debatteTab.click();
  await p.waitForTimeout(4000);
  const br2 = await p.evaluate(() => ({
    badge: (document.getElementById("boardroom-history-count-badge")?.innerText || "").trim(),
    selectOptionen: document.querySelectorAll("#boardroom-framework-select option").length,
    summary: (document.getElementById("boardroom-framework-summary"))?.value?.slice(0, 60) || "",
  }));
  out.push({
    test: "boardroom-debatte-substate",
    gemessen: br2,
    ok: br2.badge === "0" && br2.selectOptionen >= gtBoard.n && br2.summary.includes("Frameworks"),
  });
}

// ============ 2) Operations: Org / Workflows / Usecases ============
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(3000);
const gtOps = await p.evaluate(async () => {
  const [o, t, u] = await Promise.all([
    fetch("/api/operations/org-chart").then((r) => r.json()),
    fetch("/api/v2/workflows/templates").then((r) => r.json()),
    fetch("/api/usecases/query?limit=60").then((r) => r.json()),
  ]);
  return {
    ceo: o.tier1_executive?.chairman?.name || "",
    agents: o.total_agents,
    teams: (o.teams || []).length,
    tpl1: t.templates?.[0]?.title || "",
    tplN: (t.templates || []).length,
    uc1: u.items?.[0]?.name || "",
    ucTotal: u.total,
  };
});
const klickTab = async (label) => {
  const els = await p.$$('main [role="tab"]');
  for (const e of els) {
    const t = (await e.innerText()).replace(/\s+/g, " ").trim();
    if (t.toLowerCase().includes(label.toLowerCase())) { await e.click(); return true; }
  }
  return false;
};

// Organisation
if (await klickTab("Organisation")) {
  await p.waitForTimeout(1500);
  const okOrg = await waitText(gtOps.ceo, 9000);
  const orgTxt = await txt();
  out.push({
    test: "operations-organisation",
    erwartet: { ceo: gtOps.ceo, agents: gtOps.agents, teams: gtOps.teams },
    ok: okOrg && orgTxt.includes(String(gtOps.agents) + " Agenten"),
  });
}
// Workflows
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(2500);
if (await klickTab("Workflows")) {
  await p.waitForTimeout(1500);
  const okWf = await waitText(gtOps.tpl1, 9000);
  out.push({ test: "operations-workflows", erwartet: { ersteVorlage: gtOps.tpl1, anzahl: gtOps.tplN }, ok: okWf });
}
// Usecases
await p.goto("http://localhost:8501/app/operations?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(2500);
if (await klickTab("Usecase")) {
  await p.waitForTimeout(1500);
  const okUc = await waitText(gtOps.uc1.slice(0, 25), 9000);
  const ucCount = await p.evaluate(() => (document.getElementById("uc-count")?.innerText || "").trim());
  out.push({
    test: "operations-usecases",
    erwartet: { erster: gtOps.uc1.slice(0, 30), total: gtOps.ucTotal, badgeFormat: "60 / " + gtOps.ucTotal + " Einträge" },
    gemessen: { ucCount },
    ok: okUc && ucCount.includes(String(gtOps.ucTotal)),
  });
}

// ============ 3) CRM ============
await p.goto("http://localhost:8501/app/crm?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(5000);
const crm = await p.evaluate(() => ({
  kopfBadge: (document.getElementById("erp-addr-count-badge")?.innerText || "").trim(),
  hits: (document.getElementById("crm-kontakte-hits-badge")?.innerText || "").trim(),
  leerSichtbar: (document.getElementById("crm-kontakte-table-body")?.innerText || "").includes("Keine Kontakte erfasst"),
}));
out.push({
  test: "crm-standardtab",
  erwartet: { kopfBadge: "0 von 0 Adressen", hits: "0", leerSichtbar: true },
  gemessen: crm,
  ok: crm.kopfBadge === "0 von 0 Adressen" && crm.hits === "0" && crm.leerSichtbar,
});

// ============ 4) Plugins ============
await p.goto("http://localhost:8501/app/plugins?v=" + Date.now(), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(4500);
const gtPlugs = await p.evaluate(async () => {
  const j = await (await fetch("/api/v1/plugins")).json();
  return { n: j.plugins.length, erste: j.plugins[0]?.name || "" };
});
const plug = await p.evaluate(() => ({
  badge: (document.getElementById("plugins-active-badge")?.innerText || "").trim(),
  liveKarten: document.querySelectorAll("[data-plugins-live]").length,
  registrierung: (document.getElementById("settings-plugins-registry-list")?.innerText || "").replace(/\s+/g, " ").slice(0, 60),
}));
const plugTxt = await txt();
out.push({
  test: "plugins",
  erwartet: { badge: "3 aktiv", karten: gtPlugs.n, name: gtPlugs.erste },
  gemessen: plug,
  ok: plug.badge === "3 aktiv" && plug.liveKarten > 0 && plugTxt.includes(gtPlugs.erste),
});

for (const e of out) console.log(`${e.ok ? "PASS" : "FAIL"}  ${e.test}${e.gemessen ? "  gemessen: " + JSON.stringify(e.gemessen).slice(0, 120) : ""}`);
console.log(`\nPage-Errors: ${errors.length}${errors.length ? "\n  " + errors.slice(0, 4).join("\n  ") : ""}`);
fs.writeFileSync("scripts/parity/new-items-report.json", JSON.stringify({ errors, out }, null, 2));
await b.close();
