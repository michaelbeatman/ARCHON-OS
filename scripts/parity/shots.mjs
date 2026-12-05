// Screenshot-Erfassung beider UIs je Ansicht (1600x1000, DPR 1).
// Danach: python3 scripts/parity/diff.py  -> Paritätsbericht.
//
// Aufruf: node scripts/parity/shots.mjs [--views=items,plugins]
// Optional: scripts/parity/session.json (Playwright storageState) für Login.

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.ARCHON_BASE || "http://localhost:8501";
const ROOT = path.resolve(import.meta.dirname, "../..");
const OUT = path.join(ROOT, "scripts/parity/shots");
const CLASSIC_ALIAS = { dashboard: "mission-control" };

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }),
);
const ONLY = args.views ? args.views.split(",").map((s) => s.trim()) : null;
const SETTLE = Number(args.settle ?? 1400);

function readViews() {
  const src = fs.readFileSync(path.join(ROOT, "ui/src/nav/navigation.ts"), "utf8");
  const out = [];
  const re = /\{\s*id:\s*"([^"]+)",\s*path:\s*"([^"]+)"/g;
  let m;
  while ((m = re.exec(src))) out.push({ id: m[1], path: m[2] });
  return out.filter((v) => !ONLY || ONLY.includes(v.id) || ONLY.includes(v.path.slice(1)));
}

async function waitForView(page, id, timeout = 10000) {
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

// Wartet, bis der View-Inhalt stabil ist: kein "wird geladen"-Text mehr und
// drei gleiche Textlängen in Folge. Reine SETTLE-Zeiten reichen für schwere
// Views nicht (beobachtet: Screenshot mitten im Ladeskelett -> 2,6 %).
async function waitStable(id, timeout = 12000) {
  const sel = "#view-" + id;
  const start = Date.now();
  let last = -1;
  let same = 0;
  while (Date.now() - start < timeout) {
    const r = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const t = (el.innerText || "").replace(/\s+/g, " ").trim();
      // Lade-/Verbindungsdialoge liegen oft AUSSERHALB des Views (globales
      // Overlay) -> zusätzlich den Seitentext prüfen.
      const body = (document.body.innerText || "").replace(/\s+/g, " ");
      const overlay = [...document.querySelectorAll("div")].some((d) => {
        const cs = getComputedStyle(d);
        return cs.position === "fixed" && Number(cs.zIndex) > 30 && d.getBoundingClientRect().height > 80
          && /wird geladen|wird verbunden|wird initialisiert|verbinde/i.test(d.innerText || "");
      });
      const loading =
        overlay ||
        /wird geladen|wird verbunden|wird initialisiert|verbinde|lade\.\.\.|loading|initialisiert/i.test(t) ||
        /wird geladen|wird verbunden|wird initialisiert|verbinde/i.test(body);
      return { len: t.length, loading };
    }, sel);
    if (!r) { await page.waitForTimeout(200); continue; }
    if (!r.loading && r.len === last && r.len > 50) {
      same += 1;
      if (same >= 3) return true;
    } else {
      same = 0;
    }
    last = r.len;
    await page.waitForTimeout(300);
  }
  return false;
}

async function normalizeScroll() {
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('#main-viewport-scroll, main, [class*="overflow-y-auto"]')) {
      if (el.scrollHeight > el.clientHeight + 4) el.scrollTop = 0;
    }
    window.scrollTo(0, 0);
  });
}

const views = readViews();
fs.mkdirSync(OUT, { recursive: true });
console.log(`${views.length} Views, Screenshots nach ${OUT}`);

const browser = await chromium.launch();
const sessionFile = path.join(ROOT, "scripts/parity/session.json");
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  deviceScaleFactor: 1,
  ...(fs.existsSync(sessionFile) ? { storageState: sessionFile } : {}),
});
const page = await context.newPage();
if (!fs.existsSync(sessionFile)) console.log("Warnung: keine session.json — Datenzellen bleiben leer.");

const meta = [];

for (const v of views) {
  // klassisch
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  const classicId = CLASSIC_ALIAS[v.id] || v.id;
  await page.evaluate((s) => {
    if (typeof window.setTab === "function") window.setTab(s);
  }, classicId);
  const okClassic = await waitForView(page, classicId);
  if (okClassic) {
    await page.waitForTimeout(SETTLE);
    await waitStable(classicId);
    await normalizeScroll();
  }
  await page.screenshot({ path: path.join(OUT, `${v.id}__classic.png`) });

  // React
  await page.goto(BASE + "/app" + v.path, { waitUntil: "domcontentloaded" });
  const okReact = await waitForView(page, classicId);
  if (okReact) {
    await page.waitForTimeout(SETTLE);
    await waitStable(classicId);
    await normalizeScroll();
  }
  await page.screenshot({ path: path.join(OUT, `${v.id}__react.png`) });

  // Scrollzustand für die Info festhalten
  const info = await page.evaluate(() => ({
    scrollable: document.documentElement.scrollHeight > window.innerHeight + 2,
    height: document.documentElement.scrollHeight,
  }));

  meta.push({ view: v.id, path: v.path, okClassic, okReact, ...info });
  console.log(`  ${v.id}: ${okClassic ? "ok" : "KLASSISCH FEHLT"} / ${okReact ? "ok" : "REACT FEHLT"}`);
}

await browser.close();
fs.writeFileSync(path.join(OUT, "meta.json"), JSON.stringify(meta, null, 1));
console.log("fertig — jetzt: python3 scripts/parity/diff.py");
