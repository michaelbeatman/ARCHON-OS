/**
 * BoardroomData — AI-Boardroom mit echten Daten.
 *
 * Quellen:
 *   GET /api/boardroom/frameworks → { "<Kategorie>": { "<Framework>": "<Prompt>" } }
 *   GET /api/boardroom/history    → [] (derzeit leer)
 *
 * Ziele und ihre Behandlungsart (wichtig!):
 *   #boardroom-history-list        → React-Portal (normales div)
 *   #boardroom-framework-summary   → Fremd-Schreibzugriff via .value — das
 *                                     Element ist ein <textarea readonly>; ein
 *                                     Element-Portal dort ist ungültiges HTML
 *                                     und bleibt unsichtbar.
 *   #boardroom-history-count-badge → Fremd-Schreibzugriff via .textContent —
 *                                     ein Portal-<span> hängt sich an den
 *                                     Capture-Text („0“) an („00“).
 *   #boardroom-framework-select    → Fremd-Schreibzugriff: echte <option>s.
 *
 * Eigner-Konvention: Diese Container gehören NIEMAND anderem. DataLists hatte
 * früher einen konkurrierenden Eintrag für die History-Liste und räumte die
 * Portal-Kinder hier weg (removeChild-Errors) — der Eintrag ist entfernt.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type History = {
  id?: string | number;
  question?: string;
  topic?: string;
  created_at?: string;
  status?: string;
};

async function hole<T>(url: string, ms = 7000): Promise<{ status: number; data: T | null }> {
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

export function BoardroomData({ viewId }: { viewId: string }) {
  const [liste, setListe] = useState<HTMLElement | null>(null);
  const [fws, setFws] = useState<{ kategorie: string; namen: string[] }[] | null>(null);
  const [flat, setFlat] = useState<{ kategorie: string; name: string }[]>([]);
  const [historie, setHistorie] = useState<History[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  // Einziger Portal-Ziel-Container: die History-Liste. Summary (textarea) und
  // Badge (span) werden bewusst NICHT als Portal-Ziel verwaltet — siehe Kopf.
  useEffect(() => {
    if (viewId !== "ai-mastermind") return;
    let alive = true;
    const find = () => {
      const l = document.getElementById("boardroom-history-list");
      if (!alive) return false;
      if (l) setListe(l);
      return !!l;
    };
    if (!find()) {
      const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
      window.setTimeout(() => window.clearInterval(iv), 8000);
    }
    return () => { alive = false; };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "ai-mastermind") return;
    let alive = true;
    const laden = async () => {
      const [f, h] = await Promise.all([
        hole<Record<string, Record<string, string>>>("/api/boardroom/frameworks"),
        hole<History[]>("/api/boardroom/history"),
      ]);
      if (!alive) return;
      if (f.status !== 200) { setFehler(`Frameworks nicht ladbar (HTTP ${f.status})`); return; }
      setFehler(null);
      const kategorien = Object.entries(f.data || {}).map(([kategorie, gruppe]) => ({
        kategorie,
        namen: Object.keys(gruppe || {}),
      }));
      const flach: { kategorie: string; name: string }[] = [];
      for (const [kategorie, gruppe] of Object.entries(f.data || {})) {
        for (const name of Object.keys(gruppe || {})) flach.push({ kategorie, name });
      }
      const hist = Array.isArray(h.data) ? h.data : [];
      setFws(kategorien);
      setFlat(flach);
      setHistorie(hist);

      // Fremd-Schreibzugriffe (statischer Baum — React rendert diese Knoten
      // nie neu; nach einem Substate-Tausch schreibt der frische Mount erneut):
      const ta = document.getElementById("boardroom-framework-summary") as HTMLTextAreaElement | null;
      if (ta) {
        ta.value =
          `${flach.length} Frameworks in ${kategorien.length} Kategorien\n` +
          kategorien.map((k) => `${k.kategorie}: ${k.namen.join(", ")}`).join("\n");
      }
      const badge = document.getElementById("boardroom-history-count-badge");
      if (badge) badge.textContent = String(hist.length);
      const sel = document.getElementById("boardroom-framework-select") as HTMLSelectElement | null;
      if (sel) {
        sel.textContent = "";
        const def = document.createElement("option");
        def.value = "";
        def.textContent = "Framework wählen …";
        sel.appendChild(def);
        for (const fw of flach) {
          const o = document.createElement("option");
          o.value = fw.name;
          o.textContent = `[${fw.kategorie}] ${fw.name}`;
          sel.appendChild(o);
        }
      }
    };
    laden();
    const iv = window.setInterval(laden, 45000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  if (viewId !== "ai-mastermind") return null;

  const gesamt = flat.length;

  return (
    <>
      {liste &&
        createPortal(
          <>
            {historie === null && !fehler && (
              <div style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Sitzungen werden geladen …</div>
            )}
            {fehler && <div style={{ fontSize: 11, color: "#dc2626" }}>{fehler}</div>}
            {historie && historie.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--muted-foreground)", marginBottom: 8 }}>
                Noch keine Boardroom-Sitzung protokolliert.
              </div>
            )}
            {/* Frameworks: der Summary-Container liegt im Debatte-Tab und ist
                hier unsichtbar — deshalb direkt in der sichtbaren Liste zeigen. */}
            {fws && fws.length > 0 && (
              <div>
                <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--muted-foreground)", margin: "6px 0 4px" }}>
                  Verfügbare Frameworks ({gesamt}) · {fws.length} Kategorien
                </div>
                {fws.map((x) => (
                  <details key={x.kategorie} open={false} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px", marginBottom: 6, background: "var(--card)" }}>
                    <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      {x.kategorie} <span style={{ color: "var(--muted-foreground)", fontWeight: 400 }}>({x.namen.length})</span>
                    </summary>
                    <ul style={{ margin: "6px 0 0 16px", padding: 0, fontSize: 11, color: "var(--muted-foreground)" }}>
                      {x.namen.map((n) => (
                        <li key={n} style={{ marginBottom: 2 }}>{n}</li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            )}
            {(historie || []).map((h, i) => (
              <div
                key={String(h.id ?? i)}
                style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "6px 9px", marginBottom: 6, background: "var(--card)" }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{h.question || h.topic || "Sitzung"}</div>
                <div style={{ fontSize: 10, color: "var(--muted-foreground)" }}>
                  {(h.created_at || "").slice(0, 16).replace("T", " ")}
                  {h.status ? ` · ${h.status}` : ""}
                </div>
              </div>
            ))}
          </>,
          liste,
        )}
    </>
  );
}
