// Paritäts-Messwerkzeug: vermisst klassische UI und React-UI bei 1600x1000
// und schreibt eine Abweichungstabelle (Markdown + JSON).
//
// Aufruf:  node scripts/parity/measure.mjs [--views=artikel,items] [--depth=3]
// Ergebnis: scripts/parity/report.md / report.json

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.ARCHON_BASE || "http://localhost:8501";
const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT_DIR = path.join(ROOT, "scripts/parity");

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }),
);
const MAX_VIEWS = args.views ? args.views.split(",").map((s) => s.trim()) : null;
const MAX_ELEMENTS = Number(args.max ?? 60);
// Abweichende klassische Tab-Slugs (setTab-Ziel) je React-View.
const CLASSIC_ALIAS = { dashboard: "mission-control" };
let __fn = null;
function getFn() { __fn = __fn || new Function("return (" + collector().trim() + ")")(); return __fn; }
const SETTLE = Number(args.settle ?? 1200);

// ---- View-Inventar aus der verbindlichen Navigation lesen -------------------
function readViews() {
  const src = fs.readFileSync(path.join(ROOT, "ui/src/nav/navigation.ts"), "utf8");
  const out = [];
  // nur echte Views (id direkt gefolgt von path) — Säulen haben items, keinen path
  const re = /\{\s*id:\s*"([^"]+)",\s*path:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(src))) out.push({ id: m[1], path: m[2] });
  return out.filter(
    (v) => !MAX_VIEWS || MAX_VIEWS.includes(v.id) || MAX_VIEWS.includes(v.path.replace(/^\//, "")),
  );
}

// ---- Messroutine im Browser ------------------------------------------------
function collector(maxElements) {
  // Wird als String in page.evaluate übergeben.
  return `
  (maxElements) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && cs.visibility !== "hidden" && cs.display !== "none";
    };
    const view = [...document.querySelectorAll('[id^="view-"]')]
      .filter((v) => v.getBoundingClientRect().width > 200)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    const root = view || document.querySelector("main") || document.getElementById("root");
    if (!root) return { error: "kein View-Container" };

    const path = (el) => {
      const parts = [];
      let n = el;
      while (n && n !== root && parts.length < 6) {
        const idx = n.parentElement ? [...n.parentElement.children].indexOf(n) : 0;
        parts.unshift(n.tagName.toLowerCase() + ":" + idx);
        n = n.parentElement;
      }
      return parts.join(">");
    };

    // Alles relativ zum View-Container messen: absolute Seitenkoordinaten
    // werden von Scrollbar (7 px) und Login-Overlay (8 px) verschoben und
    // würden die gesamte Ansicht als Abweichung melden.
    const rr = root.getBoundingClientRect();
    const items = [];
    const walk = (el) => {
      for (const child of el.children) {
        if (items.length >= maxElements) return;
        if (!vis(child)) continue;
        const r = child.getBoundingClientRect();
        const cs = getComputedStyle(child);
        items.push({
          p: path(child),
          tag: child.tagName.toLowerCase(),
          cls: (typeof child.className === "string" ? child.className : "").split(/\\s+/).filter(Boolean).slice(0, 3).join("."),
          id: child.id || "",
          x: Math.round(r.x - (child.parentElement ? child.parentElement.getBoundingClientRect().x : rr.x)),
          y: Math.round(r.y - (child.parentElement ? child.parentElement.getBoundingClientRect().y : rr.y)),
          w: Math.round(r.width), h: Math.round(r.height),
          ff: cs.fontFamily.split(",")[0].trim(),
          fs: Math.round(parseFloat(cs.fontSize) * 100) / 100,
          fw: cs.fontWeight,
          color: cs.color,
          bg: cs.backgroundColor,
        });
        walk(child);
      }
    };
    walk(root);

    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };

    return {
      viewId: view ? view.id : null,
      chrome: {
        sidebar: box("aside"),
        header: box("header") || box('[id$="-global-header"]'),
        footer: box("#archon-sidebar-footer"),
      },
      items,
      textLen: (root.innerText || "").replace(/\\s+/g, " ").trim().length,
      has401: /Login erforderlich|401/.test(root.innerText || ""),
    };
  }`;
}

// ---- Abgleich ---------------------------------------------------------------
function compare(classic, react) {
  const rows = [];
  const keyOf = (e) => (e.id ? "id:" + e.id : "cls:" + e.tag + "." + e.cls);

  // 1) Exakte Zuordnung über ID bzw. Tag+Klassen-Signatur (Reihenfolge je Schlüssel)
  const byKey = new Map();
  react.items.forEach((r, i) => {
    const k = keyOf(r);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(i);
  });
  const used = new Set();
  const pairs = [];
  const open = [];
  for (const c of classic.items) {
    const k = keyOf(c);
    const list = byKey.get(k);
    if (list && list.length) {
      const i = list.shift();
      used.add(i);
      pairs.push([c, react.items[i]]);
    } else {
      open.push(c);
    }
  }

  // 2) Rest über Tag + Nähe (max. 40px), damit fehlende Signaturen nicht als
  //    "fehlt" gelten, aber auch kein falsches Element gepaart wird.
  for (const c of open) {
    let best = null;
    let bestScore = Infinity;
    react.items.forEach((r, i) => {
      if (used.has(i) || r.tag !== c.tag) return;
      const dx = Math.abs(r.x - c.x);
      const dy = Math.abs(r.y - c.y);
      if (dx > 6 || dy > 6) return;
      const score = dx + dy;
      if (score < bestScore) {
        bestScore = score;
        best = { r, i };
      }
    });
    if (!best) {
      rows.push({
        sig: keyOf(c).replace(/^(id|cls):/, ""),
        status: "fehlt",
        dx: null, dy: null, dw: null, dh: null,
      });
      continue;
    }
    used.add(best.i);
    pairs.push([c, best.r]);
  }

  for (const [c, r] of pairs) {
    const d = { dx: r.x - c.x, dy: r.y - c.y, dw: r.w - c.w, dh: r.h - c.h };
    const dev = Math.max(Math.abs(d.dx), Math.abs(d.dy), Math.abs(d.dw), Math.abs(d.dh));
    rows.push({
      sig: keyOf(c).replace(/^(id|cls):/, ""),
      status: dev <= 1 ? "ok" : "abweichung",
      dev,
      ...d,
      style: {
        font: c.fs !== r.fs || c.fw !== r.fw ? `${c.fs}/${c.fw} → ${r.fs}/${r.fw}` : null,
        color: c.color !== r.color ? `${c.color} → ${r.color}` : null,
        bg: c.bg !== r.bg ? `${c.bg} → ${r.bg}` : null,
      },
    });
  }

  for (let i = 0; i < react.items.length; i++) {
    if (used.has(i)) continue;
    const r = react.items[i];
    rows.push({
      sig: "nur-react: " + r.tag + (r.cls ? "." + r.cls : ""),
      status: "extra",
      dx: null, dy: null, dw: null, dh: null,
    });
  }
  return rows;
}
// ---- Hauptlauf -------------------------------------------------------------
const views = readViews();
console.log(`${views.length} Views werden vermessen (${BASE})`);

const browser = await chromium.launch();
// Optional: eingeloggte Session wiederverwenden (scripts/parity/session.json).
// Erzeugen im eigenen Browser: DevTools → Application → Cookies, oder per
// Playwright: context.storageState({ path: "scripts/parity/session.json" }).
const sessionFile = path.join(OUT_DIR, "session.json");
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  ...(fs.existsSync(sessionFile) ? { storageState: sessionFile } : {}),
});
const page = await context.newPage();
if (!fs.existsSync(sessionFile)) {
  console.log("Hinweis: keine session.json — Messung läuft ohne Login (Datenzellen bleiben leer).");
}
const results = [];

// Wartet, bis ein sichtbarer View-Container existiert (schwere Views
// hydrieren spät) — feste Timeouts führen sonst zu falschen 0%-Werten.
// Wartet auf GENAU diese View — nicht auf "irgendeine". Sonst misst man bei
// aktiver Session den vorher noch sichtbaren Tab und bekommt 0 %.
async function waitForView(id, timeout = 10000) {
  const sel = "#view-" + id;
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const ok = await page.evaluate((s) => {
      const el = document.querySelector(s);
      return !!el && el.getBoundingClientRect().width > 200 && getComputedStyle(el).display !== "none";
    }, sel);
    if (ok) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

async function measureClassic(slug) {
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const target = CLASSIC_ALIAS[slug] || slug;
  const used = await page.evaluate((s) => {
    if (typeof window.setTab === "function") {
      window.setTab(s);
      return "setTab";
    }
    const btn = document.querySelector('[data-tab="' + s + '"]');
    if (btn) {
      btn.click();
      return "click";
    }
    return null;
  }, target);
  const ready = await waitForView(target);
  if (used && ready) await page.waitForTimeout(SETTLE);
  return page.evaluate(getFn(), MAX_ELEMENTS);
}

async function measureReact(route, expectedId) {
  await page.goto(BASE + "/app" + route, { waitUntil: "domcontentloaded" });
  const ready = await waitForView(expectedId);
  await page.waitForTimeout(SETTLE);
  return page.evaluate(getFn(), MAX_ELEMENTS);
}

for (const v of views) {
  let classic = await measureClassic(v.id);
  if (!classic.items || classic.items.length === 0) {
    await page.waitForTimeout(1500);
    classic = await measureClassic(v.id);
  }
  let react;
  try {
    react = await measureReact(v.path, v.id);
    if (!react.items || react.items.length === 0) {
      await page.waitForTimeout(1500);
      react = await measureReact(v.path, v.id);
    }
  } catch (e) {
    react = { error: String(e) };
  }
  if (classic.error || react.error) {
    console.log(`  ${v.id}: FEHLER ${classic.error || ""} ${react.error || ""}`);
    results.push({ view: v.id, route: v.path, error: classic.error || react.error });
    continue;
  }
  if (classic.items.length === 0 || react.items.length === 0) {
    console.log(`  ${v.id}: n/a (eine Seite ohne Inhalt — Session/Login nötig)`);
    results.push({
      view: v.id,
      route: v.path,
      parity: null,
      note: classic.items.length === 0 ? "klassisch leer (kein Login)" : "react leer",
      elementsClassic: classic.items.length,
      elementsReact: react.items.length,
    });
    continue;
  }
  const rows = compare(classic, react);
  const ok = rows.filter((r) => r.status === "ok").length;
  const total = rows.length || 1;
  const worst = rows
    .filter((r) => typeof r.dev === "number")
    .sort((a, b) => b.dev - a.dev)
    .slice(0, 5);
  results.push({
    view: v.id,
    route: v.path,
    parity: Math.round((ok / total) * 100),
    elementsClassic: classic.items.length,
    elementsReact: react.items.length,
    textLen: [classic.textLen, react.textLen],
    notloggedin: classic.has401 || react.has401,
    chrome: { classic: classic.chrome, react: react.chrome },
    worst,
    rows,
  });
  console.log(`  ${v.id}: ${Math.round((ok / total) * 100)}% (${ok}/${total}) ${classic.has401 || react.has401 ? "[401]" : ""}`);
}

await browser.close();

// ---- Bericht ---------------------------------------------------------------
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(results, null, 1));

const lines = [];
lines.push("# Paritätsbericht (1600×1000)", "");
lines.push("| Ansicht | Route | Parität | Elemente orig/react | größte Abweichung |");
lines.push("|---|---|---|---|---|");
for (const r of results) {
  if (r.error) {
    lines.push(`| ${r.view} | ${r.route} | Fehler | – | ${r.error.slice(0, 50)} |`);
    continue;
  }
  if (r.parity === null) {
    lines.push(`| ${r.view} | ${r.route} | n/a | ${r.elementsClassic}/${r.elementsReact} | ${r.note} |`);
    continue;
  }
  const w = r.worst[0];
  const wtxt = w ? `${w.sig.slice(0, 30)} Δx${w.dx} Δy${w.dy} Δw${w.dw} Δh${w.dh}` : "–";
  lines.push(`| ${r.view} | ${r.route} | ${r.parity}%${r.notloggedin ? " (401)" : ""} | ${r.elementsClassic}/${r.elementsReact} | ${wtxt} |`);
}
lines.push("", "## Details je Ansicht", "");
for (const r of results) {
  if (r.error) continue;
  lines.push(`### ${r.view} — ${r.parity}%`);
  for (const w of r.worst) {
    if (w.status === "ok") continue;
    const st = w.style ? Object.entries(w.style).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(", ") : "";
    lines.push(`- \`${w.sig.slice(0, 60)}\` ${w.status} Δx${w.dx} Δy${w.dy} Δw${w.dw} Δh${w.dh}${st ? " · " + st : ""}`);
  }
  lines.push("");
}
fs.writeFileSync(path.join(OUT_DIR, "report.md"), lines.join("\n"));

const measured = results.filter((r) => typeof r.parity === "number");
const avg = Math.round(measured.reduce((s, r) => s + r.parity, 0) / Math.max(1, measured.length));
console.log(`\nDurchschnitt: ${avg}%  →  ${path.join(OUT_DIR, "report.md")}`);
