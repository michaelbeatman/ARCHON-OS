// Kern-Analyse (Handoff Schritt 1): Wann ersetzt SubStateSwitch die Basis-Ansicht
// durch einen statischen Substate-Snapshot — und vernichtet damit Live-Daten?
// Methode: Basis-Wurzel markieren -> jeden Tab klicken -> prüfen, ob die
// Markierung noch im DOM hängt und welche Container sichtbar sind.
// Ausgabe: scripts/parity/substate-core.json
import { chromium } from "playwright";
import fs from "node:fs";

const ROUTES = [
  ["operations", "/operations"],
  ["addresses", "/crm"],
  ["ai-mastermind", "/ai-boardroom"],
  ["agent-profiles", "/agenten-kader"],
  ["items", "/artikel"],
  ["approval-policies", "/autonomie"],
  ["research", "/research-lab"],
  ["log-stream", "/telemetrie"],
  ["inbox", "/eingang"],
  ["library", "/zentralbibliothek"],
  ["finance", "/rechnungswesen"],
  ["guardian", "/token-guard"],
  ["watchdog", "/internet-watchdog"],
  ["showroom", "/showroom"],
  ["dashboard", "/dashboard"],
];

const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("  [pageerror]", String(e).slice(0, 160)));

// Hilfs-Evaluation: Wurzel markieren und Zustand erfassen
const setupMarker = () =>
  p.evaluate(() => {
    const main = document.querySelector("#root main") || document.querySelector("main");
    if (!main) return { ok: false };
    const root = main.querySelector('[id^="view-"]');
    if (!root) return { ok: false, hasViewRoot: false };
    const m = root;
    m.setAttribute("data-hermes-base", "1");
    // Zusätzlich: alle Kandidaten-Tab-Elemente erfassen
    const tabs = [...main.querySelectorAll('[role="tab"], [data-legacy-click]')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.height <= 6 || r.width <= 6) return false;
        if (/subtabs-nav$|-nav$/.test(e.id || "")) return false;
        const dc = e.getAttribute("data-legacy-click") || "";
        const istTab =
          e.getAttribute("role") === "tab" ||
          /-sub?tab(-btn)?|subtab-btn|tab-btn/.test(e.id || "") ||
          /Tab\(/i.test(dc);
        return istTab;
      })
      .map((e) => ({
        id: e.id || null,
        text: (e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 40),
        role: e.getAttribute("role"),
        dataTab: e.getAttribute("data-tab"),
        legacy: e.getAttribute("data-legacy-click"),
      }));
    const txt = (main.innerText || "").replace(/\s+/g, " ").trim();
    return { ok: true, rootId: root.id, tabs, textLen: txt.length };
  });

// Zustand NACH einem Tab-Klick
const measure = () =>
  p.evaluate(() => {
    const main = document.querySelector("#root main") || document.querySelector("main");
    if (!main) return { ok: false };
    const marker = document.querySelector("[data-hermes-base]");
    const curRoot = main.querySelector('[id^="view-"]');
    const txt = (main.innerText || "").replace(/\s+/g, " ").trim();
    return {
      ok: true,
      baseStillConnected: !!marker && marker.isConnected,
      baseId: marker ? marker.id : null,
      curRootId: curRoot ? curRoot.id : null,
      curRootIsBase: !!marker && curRoot === marker,
      textLen: txt.length,
      textHead: txt.slice(0, 90),
    };
  });

const out = [];
for (const [name, route] of ROUTES) {
  const url = `http://localhost:8501/app${route}?v=${Date.now()}`;
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3500);
  const s = await setupMarker();
  if (!s.ok) {
    out.push({ view: name, error: s.hasViewRoot === false ? "keine view-* Wurzel" : "kein main" });
    continue;
  }
  const entry = {
    view: name,
    rootId: s.rootId,
    baseTextLen: s.textLen,
    tabTests: [],
  };

  for (const t of s.tabs.slice(0, 12)) {
    // Tab-Element frisch suchen (DOM kann inzwischen neu gerendert sein)
    const sel = t.id ? `main [id="${t.id.replace(/"/g, '\\"')}"]` : null;
    let el = null;
    if (sel) el = await p.$(sel);
    if (!el) {
      // über Text + legacy-Attribut suchen
      const legacySel = t.legacy ? `[data-legacy-click="${t.legacy.replace(/"/g, '\\"')}"]` : null;
      if (legacySel) {
        const els = await p.$$(legacySel);
        for (const e of els) {
          const txt = (await e.innerText()).replace(/\s+/g, " ").trim();
          if (txt === t.text) { el = e; break; }
        }
      }
    }
    if (!el) {
      entry.tabTests.push({ tab: t, result: "element nicht wieder gefunden" });
      continue;
    }
    try {
      await el.click({ timeout: 4000 });
    } catch (e) {
      entry.tabTests.push({ tab: t, result: "Klick fehlgeschlagen: " + String(e).slice(0, 80) });
      continue;
    }
    await p.waitForTimeout(1100);
    const m = await measure();
    entry.tabTests.push({
      tab: t,
      baseStillConnected: m.baseStillConnected,
      curRootIsBase: m.curRootIsBase,
      curRootId: m.curRootId,
      textLenDelta: m.textLen - s.textLen,
      textHead: m.textHead,
      verdict:
        m.curRootIsBase === false
          ? "SUBSTATE-TAUSCH (Basis ersetzt!)"
          : m.textLenDelta === 0
            ? "keine Reaktion"
            : m.textLenDelta > 0
              ? "Inhalt gewachsen (Panel gewechselt?)"
              : "Inhalt geschrumpft",
    });
    // Zurück zur Route frisch laden, damit Tab-Tests einander nicht beeinflussen
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(2600);
    const s2 = await setupMarker();
    if (!s2.ok) { entry.tabTests.push({ result: "Re-Setup fehlgeschlagen" }); break; }
  }
  out.push(entry);
  console.log(`${name}: ${entry.tabTests.filter((x) => x.verdict === "SUBSTATE-TAUSCH (Basis ersetzt!)").length}/${entry.tabTests.length} Tab-Klicks tauschen die Basis`);
}

fs.writeFileSync("scripts/parity/substate-core.json", JSON.stringify(out, null, 2));
await b.close();
console.log("Fertig. Ausgabe: scripts/parity/substate-core.json");
