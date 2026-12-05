/**
 * CSS-Live-Studio — Nachbau des klassischen Studios (static/js/css_live_studio.js).
 *
 * Das Original baut seine Oberfläche komplett per JavaScript auf (2.324 Zeilen,
 * kein Markup in index.html) — es gibt also nichts zu konvertieren. Diese
 * Komponente deckt den Kern ab: CSS live schreiben, sofort sehen, als Theme
 * speichern. Endpunkte wie im Original: GET /api/themes, POST /api/themes/{name}.
 *
 * Öffnen: Palette-Knopf im Sidebar-Footer oder Alt+S.
 */
import { useCallback, useEffect, useRef, useState } from "react";

const DRAFT_KEY = "archon_css_studio_draft";
const STYLE_ID = "archon-css-studio-preview";

type Theme = { name: string; css?: string };

function injectCss(css: string) {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

export function CssLiveStudio({ onClose }: { onClose: () => void }) {
  const [css, setCss] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [name, setName] = useState("archon-live");
  const [status, setStatus] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement | null>(null);

  // Entwurf wiederherstellen und laufend anwenden
  useEffect(() => {
    const draft = localStorage.getItem(DRAFT_KEY) || "";
    setCss(draft);
    if (draft) injectCss(draft);
    area.current?.focus();
  }, []);

  useEffect(() => {
    injectCss(css);
    localStorage.setItem(DRAFT_KEY, css);
  }, [css]);

  // Theme-Liste
  useEffect(() => {
    fetch("/api/themes", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setThemes(
          Array.isArray(d?.themes)
            // API liefert String-Liste (["archon-live"]) — normalisieren, sonst
            // rendert die Option nur „undefined" (leerer Eintrag im Dropdown).
            ? d.themes.map((t: unknown) => (typeof t === "string" ? { name: t } : (t as Theme)))
            : [],
        ),
      )
      .catch(() => setThemes([]));
  }, []);

  const themeLaden = useCallback(async (wert: string) => {
    if (!wert) return;
    setName(wert);
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(wert)}`, { headers: { Accept: "application/json" } });
      if (!r.ok) {
        setStatus(`Theme nicht ladbar (${r.status})`);
        return;
      }
      const d = await r.json();
      setCss(d?.css || d?.content || "");
      setStatus(`Theme „${wert}" geladen`);
    } catch {
      setStatus("Theme: Netzwerkfehler");
    }
  }, []);

  const speichern = useCallback(async () => {
    setStatus("speichere …");
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(name)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ css }),
      });
      const text = r.ok ? `gespeichert als „${name}"` : `Fehler ${r.status}`;
      setStatus(text);
      if (r.ok) setGespeichert(name);
    } catch {
      setStatus("Speichern: Netzwerkfehler");
    }
  }, [css, name]);

  const zuruecksetzen = useCallback(() => {
    setCss("");
    localStorage.removeItem(DRAFT_KEY);
    injectCss("");
    setStatus("Zurückgesetzt — Vorschau entfernt");
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9998,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(15,23,42,.45)",
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: 720,
          maxWidth: "94vw",
          maxHeight: "86vh",
          display: "flex",
          flexDirection: "column",
          background: "var(--card, #fff)",
          color: "var(--foreground, #0f172a)",
          border: "1px solid var(--border, #e2e8f0)",
          borderRadius: 12,
          boxShadow: "0 24px 64px rgba(0,0,0,.28)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "10px 14px",
            borderBottom: "1px solid var(--border, #e2e8f0)",
          }}
        >
          <strong style={{ fontSize: 12, letterSpacing: ".06em", textTransform: "uppercase" }}>
            CSS-Live-Studio
          </strong>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, color: "var(--muted-foreground, #94a3b8)" }}>Alt+S</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              style={{
                border: "1px solid var(--border, #e2e8f0)",
                borderRadius: 6,
                background: "transparent",
                cursor: "pointer",
                padding: "2px 8px",
                color: "inherit",
              }}
            >
              ✕
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 14px", flexWrap: "wrap" }}>
          <select
            value=""
            onChange={(e) => themeLaden(e.target.value)}
            style={{
              padding: "4px 8px",
              borderRadius: 6,
              border: "1px solid var(--border, #e2e8f0)",
              background: "transparent",
              color: "inherit",
              fontSize: 12,
              minWidth: 170,
            }}
          >
            <option value="">Theme laden …</option>
            {themes.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Theme-Name"
            style={{
              padding: "4px 8px",
              borderRadius: 6,
              border: "1px solid var(--border, #e2e8f0)",
              background: "transparent",
              color: "inherit",
              fontSize: 12,
              width: 160,
            }}
          />

          <button type="button" onClick={speichern} style={btnPrimary}>
            Speichern
          </button>
          <button type="button" onClick={zuruecksetzen} style={btn}>
            Zurücksetzen
          </button>
          {status && (
            <span
              style={{
                fontSize: 11,
                color: /Fehler|fehl|nicht/.test(status) ? "#dc2626" : "var(--muted-foreground, #64748b)",
              }}
            >
              {status}
            </span>
          )}
        </div>

        <textarea
          ref={area}
          value={css}
          onChange={(e) => setCss(e.target.value)}
          spellCheck={false}
          placeholder={`/* Live-CSS — gilt sofort, z. B. */
:root { --accent: #4F46E5; }
#view-artikel .chip { border-radius: 3px; }`}
          style={{
            flex: 1,
            minHeight: 320,
            margin: "0 14px 14px",
            padding: 12,
            fontFamily: "'JetBrains Mono', ui-monospace, monospace",
            fontSize: 12.5,
            lineHeight: 1.55,
            color: "inherit",
            background: "var(--page-bg, #f8fafc)",
            border: "1px solid var(--border, #e2e8f0)",
            borderRadius: 8,
            resize: "vertical",
          }}
        />

        <div style={{ display: "flex", justifyContent: "space-between", padding: "0 14px 12px", fontSize: 11, color: "var(--muted-foreground, #94a3b8)" }}>
          <span>Vorschau wird sofort angewendet (Entwurf bleibt lokal gespeichert).</span>
          {gespeichert && <span>Zuletzt gespeichert: {gespeichert}</span>}
        </div>
      </div>
    </div>
  );
}

const btn: React.CSSProperties = {
  padding: "4px 10px",
  borderRadius: 6,
  border: "1px solid var(--border, #e2e8f0)",
  background: "transparent",
  color: "inherit",
  fontSize: 12,
  cursor: "pointer",
};

const btnPrimary: React.CSSProperties = {
  ...btn,
  background: "var(--accent, #4F46E5)",
  borderColor: "var(--accent, #4F46E5)",
  color: "#fff",
  fontWeight: 600,
};
