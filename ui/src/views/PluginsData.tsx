/**
 * PluginsData — Plugins-Ansicht mit echten Daten.
 *
 * Quelle (200, alte Route /api/plugins ist 502 — nicht verwenden):
 *   GET /api/v1/plugins → { status, plugins: [{ id, name, version,
 *        description, author, category, permissions[], hooks[], enabled }] }
 *
 * Ziele:
 *   #plugins-unified-container → Live-Karten; die Capture-Demo-Karten darin
 *                                werden einmalig verdeckt (idempotent über
 *                                data-plugins-capture-hidden).
 *   #plugins-active-badge      → Fremd-Schreibzugriff „<n> aktiv" (Capture: „--").
 *
 * #settings-plugins-registry-list füllt DataLists.tsx (Eigner dort) — hier
 * bewusst kein zweiter Schreiber.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Plugin = {
  id?: string;
  name?: string;
  version?: string;
  description?: string;
  author?: string;
  category?: string;
  permissions?: string[];
  hooks?: string[];
  enabled?: boolean;
};

async function hole<T>(url: string, ms = 8000): Promise<{ status: number; data: T | null }> {
  const ctl = new AbortController();
  const to = window.setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) return { status: r.status, data: null };
    return { status: r.status, data: (await r.json()) as T };
  } catch {
    return { status: 0, data: null };
  } finally {
    window.clearTimeout(to);
  }
}

export function PluginsData({ viewId }: { viewId: string }) {
  const [ziel, setZiel] = useState<HTMLElement | null>(null);
  const [plugins, setPlugins] = useState<Plugin[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "plugins") return;
    let alive = true;
    const find = () => {
      const el = document.getElementById("plugins-unified-container");
      if (!alive) return false;
      if (el) setZiel(el);
      return !!el;
    };
    if (!find()) {
      const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
      window.setTimeout(() => window.clearInterval(iv), 8000);
    }
    return () => { alive = false; };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "plugins") return;
    let alive = true;
    const laden = async () => {
      const p = await hole<{ plugins?: Plugin[] }>("/api/v1/plugins");
      if (!alive) return;
      if (p.status !== 200) { setFehler(`Plugins nicht ladbar (HTTP ${p.status})`); return; }
      setFehler(null);
      const liste = p.data?.plugins || [];
      setPlugins(liste);
      const aktiv = liste.filter((x) => x.enabled).length;
      const badge = document.getElementById("plugins-active-badge");
      if (badge) badge.textContent = `${aktiv} aktiv`;
      // Capture-Demo-Karten einmalig verdecken (unsere Portal-Karten kommen
      // erst danach in den Baum und tragen data-plugins-live).
      const c = document.getElementById("plugins-unified-container");
      if (c && !c.hasAttribute("data-plugins-capture-hidden")) {
        [...c.children].forEach((k) => {
          if (k.nodeType === 1 && !(k as HTMLElement).hasAttribute("data-plugins-live")) {
            (k as HTMLElement).style.display = "none";
          }
        });
        c.setAttribute("data-plugins-capture-hidden", "1");
      }
    };
    laden();
    const iv = window.setInterval(laden, 60000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  if (viewId !== "plugins") return null;

  const karte: React.CSSProperties = {
    border: "1px solid var(--border)",
    borderRadius: 10,
    padding: "10px 12px",
    background: "var(--card)",
  };
  const klein: React.CSSProperties = { fontSize: 10, color: "var(--muted-foreground)" };

  return (
    <>
      {ziel &&
        createPortal(
          <div data-plugins-live="" style={{ display: "block", width: "100%" }}>
            <div style={{ ...klein, marginBottom: 8, textTransform: "uppercase", letterSpacing: ".06em" }}>
              Plugins live · /api/v1/plugins
            </div>
            {fehler && <div style={{ fontSize: 11, color: "#dc2626" }}>{fehler}</div>}
            {plugins === null && !fehler && <div style={klein}>Plugins werden geladen …</div>}
            {plugins && plugins.length === 0 && !fehler && (
              <div style={klein}>Keine Plugins installiert.</div>
            )}
            {(plugins || []).map((p, i) => (
              <div key={p.id || i} style={{ ...karte, marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{p.name || p.id}</span>
                  <span style={{ ...klein, fontFamily: "monospace" }}>v{p.version || "?"}</span>
                  <span style={{ ...klein }}>{p.category || "—"}</span>
                  <span
                    style={{
                      fontSize: 10,
                      fontFamily: "monospace",
                      padding: "1px 6px",
                      borderRadius: 999,
                      border: "1px solid var(--border)",
                      color: p.enabled ? "#059669" : "var(--muted-foreground)",
                    }}
                  >
                    {p.enabled ? "aktiv" : "inaktiv"}
                  </span>
                </div>
                {p.description ? (
                  <div style={{ ...klein, marginTop: 4 }}>{p.description}</div>
                ) : null}
                <div style={{ ...klein, marginTop: 4 }}>
                  {p.author || "—"}
                  {p.permissions?.length ? ` · Rechte: ${p.permissions.join(", ")}` : ""}
                </div>
              </div>
            ))}
          </div>,
          ziel,
        )}
    </>
  );
}
