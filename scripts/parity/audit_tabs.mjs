// Klickt auf jeder Ansicht alle Tab-Steuerelemente und misst, ob sich der
// sichtbare Inhalt ändert. Ergebnis: scripts/parity/tabs-audit.json
import { chromium } from "playwright";
import fs from "node:fs";

const ROUTES = [
  ["dashboard", "/dashboard"],
  ["operations", "/operations"],
  ["inbox", "/eingang"],
  ["agent-profiles", "/agenten-kader"],
  ["showroom", "/showroom"],
  ["watchdog", "/internet-watchdog"],
  ["research", "/research-lab"],
  ["library", "/zentralbibliothek"],
  ["ai-mastermind", "/ai-boardroom"],
  ["items", "/artikel"],
  ["operations-erp", "/vorgaenge"],
  ["finance", "/rechnungswesen"],
  ["plugins", "/plugins"],
  ["approval-policies", "/autonomie"],
  ["guardian", "/token-guard"],
  ["log-stream", "/telemetrie"],
  ["addresses", "/crm"],
];

const st = JSON.parse(fs.readFileSync("scripts/parity/session.json", "utf8"));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, storageState: st });
const p = await ctx.newPage();
const out = [];

const fingerprint = () => p.evaluate(() => {
  const main = document.querySelector("#root main") || document.querySelector("main") || document.body;
  const t = (main.innerText || "").replace(/\s+/g, " ").trim();
  const sichtbar = [...main.querySelectorAll("[id]")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.height > 8 && r.width > 8 && getComputedStyle(e).display !== "none";
  }).map((e) => e.id).join(",");
  return { len: t.length, head: t.slice(0, 120), ids: sichtbar.slice(0, 400) };
});

for (const [name, route] of ROUTES) {
  const url = `http://localhost:8501/app${route}?v=${Date.now()}`;
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3200);

  const kandidaten = await p.evaluate(() => {
    const main = document.querySelector("#root main") || document.querySelector("main");
    if (!main) return [];
    const sel = '[data-legacy-click*="Tab"], [data-legacy-click*="tab"], [id*="subtab"], [role="tab"]';
    return [...main.querySelectorAll(sel)]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.height <= 6 || r.width <= 6) return false;
        if (/-nav$|subtabs-nav/.test(e.id || "")) return false;
        if (e.getAttribute("aria-selected") === "true") return false;
        const cls = typeof e.className === "string" ? e.className : "";
        if (/active|bg-\[var\(--accent\)\]/.test(cls)) return false;
        // Bereits gewählter Tab: eingefärbter Hintergrund (Akzent) oder Fettschrift
        const cs = getComputedStyle(e);
        const bg = cs.backgroundColor || "";
        const m = bg.match(/rgba?\((\d+), (\d+), (\d+)/);
        if (m) {
          const [r, g, bl] = [+m[1], +m[2], +m[3]];
          if (bl > 120 && bl > r + 20 && cs.backgroundColor !== "rgba(0, 0, 0, 0)") return false;
        }
        // Label steht schon im Kopf der Ansicht -> Tab ist bereits aktiv
        const kopf = (document.querySelector("main")?.innerText || "").slice(0, 120).toLowerCase();
        const label = (e.textContent || "").trim().toLowerCase();
        if (label.length >= 4 && kopf.includes(label)) return false;
        return true;
      })
      .slice(0, 8)
      .map((e) => ({ id: e.id || "", text: (e.textContent || "").trim().slice(0, 26) }));
  });

  const ergebnisse = [];
  for (const k of kandidaten) {
    // Frische Seite je Tab: sonst misst man den Zustand des vorherigen Klicks
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(3000);
    const vorher = await fingerprint();
    const geklickt = await p.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      el.click();
      return true;
    }, k.id);
    await p.waitForTimeout(1100);
    const nachher = await fingerprint();
    ergebnisse.push({
      ziel: k.id,
      text: k.text,
      geklickt,
      geaendert: geklickt && (nachher.len !== vorher.len || nachher.head !== vorher.head || nachher.ids !== vorher.ids),
      delta: nachher.len - vorher.len,
      danach: nachher.head.slice(0, 70),
    });
  }

  out.push({ view: name, route, anzahl: ergebnisse.length, tabs: ergebnisse });
  const ok = ergebnisse.filter((e) => e.geaendert).length;
  console.log(`${name}: ${ok}/${ergebnisse.length} Tabs wirksam`);
  fs.writeFileSync("scripts/parity/tabs-audit.json", JSON.stringify(out, null, 1));
}

const gesamt = out.reduce((a, v) => a + v.tabs.length, 0);
const wirksam = out.reduce((a, v) => a + v.tabs.filter((t) => t.geaendert).length, 0);
console.log(`\nGESAMT: ${wirksam}/${gesamt} Tabs ändern den Inhalt`);
await b.close();
