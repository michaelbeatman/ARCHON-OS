/**
 * OperationsData — füllt die Operations-Untertabs mit echten Daten.
 *
 * Quellen (alle 200):
 *   GET /api/operations/projects/overview        → { total, in_progress, completed }
 *   GET /api/operations/org-chart                → { tier1_executive, teams, total_agents }
 *   GET /api/v2/workflows/events?limit=20        → { events: [...] }
 *   GET /api/v2/workflows/templates              → { templates: [...] }
 *   GET /api/usecases/query?limit=60             → { total, items: [...] }
 *   GET /api/chat/sessions                       → { sessions: [...] }
 *
 * Ziele: #operations-projects-container (Standard-Tab, sichtbar),
 *        #master-chat-sessions-list,
 *        #ops-workflow-templates-mount (Workflows-Tab; Capture-Fehlermeldung
 *                                        wird beim Laden verdeckt),
 *        #uc-grid + #uc-count (Usecases-Tab, Grid ist im Capture leer),
 *        #ops-view-org (Organisation-Tab: Live-Streifen als erstes Kind des
 *                       Pane-Roots — der erfasste Flow-Chart darunter bleibt
 *                       unangetastet; Grid-Modus-Container sind modusabhängig
 *                       sichtbar/versteckt und deshalb KEIN Portal-Ziel).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { scriptLaden } from "@/lib/classicScripts";

type Projekt = { id?: string; name?: string; title?: string; status?: string; updated_at?: string; created_at?: string };
type Event = { id?: string; source?: string; event_type?: string; created_at?: string; ts?: string };
type Sitzung = { id?: string; session_id?: string; title?: string; updated_at?: string };
type OrgChart = {
  tier1_executive?: { chairman?: { name?: string; category?: string } };
  teams?: { id?: string; name?: string; color?: string; lead?: { name?: string } }[];
  total_agents?: number;
};
type Template = { id?: string; title?: string; category?: string; description?: string; schedule_hint?: string };
type Usecase = { id?: string; name?: string; category?: string; job_to_be_done?: string };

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

const box: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "7px 10px",
  marginBottom: 6,
  background: "var(--card)",
};
const klein: React.CSSProperties = { fontSize: 10, color: "var(--muted-foreground)" };

export function OperationsData({ viewId }: { viewId: string }) {
  const [ziele, setZiele] = useState<Record<string, HTMLElement>>({});
  const [projekte, setProjekte] = useState<Projekt[] | null>(null);
  const [events, setEvents] = useState<Event[] | null>(null);
  const [sitzungen, setSitzungen] = useState<Sitzung[] | null>(null);
  const [org, setOrg] = useState<OrgChart | null>(null);
  const [tpls, setTpls] = useState<Template[] | null>(null);
  const [usecases, setUsecases] = useState<Usecase[] | null>(null);
  const [ucTotal, setUcTotal] = useState(0);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const ids = ["operations-projects-container", "master-chat-sessions-list", "ops-workflow-templates-mount", "uc-grid", "ops-org-live-strip"];
    const find = () => {
      const gef: Record<string, HTMLElement> = {};
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) gef[id] = el;
      });
      // Org-Streifen einmalig anlegen
      const pane = document.getElementById("ops-view-org");
      if (pane && !document.getElementById("ops-org-live-strip")) {
        const strip = document.createElement("div");
        strip.id = "ops-org-live-strip";
        strip.setAttribute("data-archon-ops", "org");
        pane.insertBefore(strip, pane.firstChild);
      }
      const strip = document.getElementById("ops-org-live-strip");
      if (strip) gef["ops-org-live-strip"] = strip;
      if (!alive) return false;
      if (Object.keys(gef).length) setZiele(gef);
      return !!gef["operations-projects-container"];
    };
    if (!find()) {
      const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
      window.setTimeout(() => window.clearInterval(iv), 8000);
    }
    return () => { alive = false; };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const laden = async () => {
      const [p, e, s] = await Promise.all([
        hole<{ total?: number; in_progress?: Projekt[]; completed?: Projekt[] }>("/api/operations/projects/overview"),
        hole<{ events?: Event[] }>("/api/v2/workflows/events?limit=20"),
        hole<{ sessions?: Sitzung[] }>("/api/chat/sessions"),
      ]);
      if (!alive) return;
      if (p.status !== 200) { setFehler(`Projekte: HTTP ${p.status}`); } else {
        setFehler(null);
        setProjekte([...(p.data?.in_progress || []), ...(p.data?.completed || [])]);
      }
      setEvents(e.data?.events || []);
      setSitzungen(s.data?.sessions || []);
    };
    laden();
    const iv = window.setInterval(laden, 25000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    // Zweite, unabhängige Lade-Welle (Handoff-Fallstrick 4: kein einziges
    // Promise.all über alles — ein langsamer Endpunkt darf die schnellen
    // Daten nicht blockieren).
    const laden2 = async () => {
      const [o, t, u] = await Promise.all([
        hole<OrgChart>("/api/operations/org-chart"),
        hole<{ templates?: Template[] }>("/api/v2/workflows/templates"),
        hole<{ total?: number; items?: Usecase[] }>("/api/usecases/query?limit=60"),
      ]);
      if (!alive) return;
      if (o.status === 200 && o.data) {
        setOrg(o.data);
        // Frozen-Kinder des Streifens (Capture enthält den Streifen samt
        // „werden geladen …") verdecken, sobald echte Daten da sind —
        // gleiches Muster wie ops-workflow-templates-mount.
        const strip = document.getElementById("ops-org-live-strip");
        if (strip && !strip.hasAttribute("data-archon-ops-org")) {
          [...strip.children].forEach((k) => {
            if (k.nodeType === 1 && !(k as HTMLElement).hasAttribute("data-archon-ops-org-live")) {
              (k as HTMLElement).style.display = "none";
            }
          });
          strip.setAttribute("data-archon-ops-org", "1");
        }
      }
      if (t.status === 200) {
        setTpls(t.data?.templates || []);
        // Capture-Fehlermeldung im Mount verdecken (einmalig, idempotent).
        // WICHTIG: kein clearPlaceholder() — das würde auch das eigene Portal-
        // Div verdecken (das bereits mit dem Ladetext gerendert hat). Gezielt
        // nur unmarkierte Kinder verstecken.
        const mount = document.getElementById("ops-workflow-templates-mount");
        if (mount && !mount.hasAttribute("data-archon-ops-wf")) {
          [...mount.children].forEach((k) => {
            if (k.nodeType === 1 && !(k as HTMLElement).hasAttribute("data-archon-ops-wf-portal")) {
              (k as HTMLElement).style.display = "none";
            }
          });
          mount.setAttribute("data-archon-ops-wf", "1");
        }
      }
      if (u.status === 200) {
        setUsecases(u.data?.items || []);
        setUcTotal(u.data?.total || 0);
        const cnt = document.getElementById("uc-count");
        if (cnt) cnt.textContent = `${(u.data?.items || []).length} / ${u.data?.total ?? 0} Einträge`;
      }
    };
    laden2();
    const iv2 = window.setInterval(laden2, 20000);
    return () => { alive = false; window.clearInterval(iv2); };
  }, [viewId]);

  // ---- Kalender & n8n-Automation: Original-Module nachladen ----------------
  // Beide Subtabs sind im Classic 2.000+-Zeilen-JS-Module, die ihr UI selbst
  // bauen (operations_calendar.js mountet in #ops-view-calendar; n8n ist ein
  // Iframe auf /n8n-proxy/). /app liefert nur die leere Hülle — hier wird das
  // Original on-demand geladen und angestoßen. Läuft pro Epoche (Tab-Klick);
  // scriptLaden gleicht Doppel-Loads aus, dataset.calMounted Doppel-Mounts.
  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    let kalenderVersuch = false;
    const tipp = async () => {
      // n8n: Capture-Iframe hat kein src — genau wie im Original setzen.
      const fr = document.getElementById("automation-n8n-iframe") as HTMLIFrameElement | null;
      if (fr) {
        const ext = document.getElementById("n8n-external-link") as HTMLAnchorElement | null;
        if (ext) ext.href = "/n8n-proxy/";
        const loader = document.getElementById("n8n-loading-overlay");
        if (!fr.src || fr.src === "about:blank" || !fr.src.includes("/n8n-proxy")) {
          if (loader) loader.classList.remove("hidden");
          fr.src = "/n8n-proxy/";
          fr.addEventListener(
            "load",
            () => {
              const l = document.getElementById("n8n-loading-overlay");
              if (l) l.classList.add("hidden");
            },
            { once: true },
          );
        } else if (loader) {
          loader.classList.add("hidden");
        }
      }
      // Kalender: Modul einmalig laden, dann in den (evtl. frischen) Host mounten.
      // ACHTUNG: Der erfasste JSX-Baum trägt data-cal-mounted="1" als FROZEN
      // Capture-Attribut — daran darf sich nichts orientieren. Wir löschen das
      // Fake-Flag, markieren mit calReal und lassen das Original frisch mounten
      // (renderCalendarHostShell ersetzt das Capture-Markup komplett).
      const host = document.getElementById("ops-view-calendar");
      if (host && !host.dataset.calReal && !kalenderVersuch) {
        kalenderVersuch = true;
        try {
          await scriptLaden("/static/js/operations_calendar.js");
        } catch {
          return;
        }
        if (!alive) return;
        const fn = (window as { renderEmbeddedOperationsCalendar?: () => boolean }).renderEmbeddedOperationsCalendar;
        if (typeof fn === "function") {
          host.dataset.calReal = "1";
          host.removeAttribute("data-cal-mounted");
          fn();
        }
      }
      // Organisation: Das Original rendert die Org-Chart-Kacheln erst per JS
      // (renderOpsOrgFlowchart ← loadOrgHierarchyData ← operations_kanban.js).
      // Der Capture liefert nur das leere Punkteraster. Gezielt NUR die
      // Hierarchie laden — loadOperationsData() würde zusätzlich das Kanban-
      // Board rendern (Duell mit KanbanBoard/OperationsData!). Marker auf dem
      // Flow-Container verhindert Doppel-Init pro Host.
      const orgHost = document.getElementById("ops-org-flow-container");
      if (orgHost && !orgHost.dataset.opsOrgLoaded) {
        orgHost.dataset.opsOrgLoaded = "1";
        try {
          await scriptLaden("/static/js/operations_kanban.js");
        } catch {
          return;
        }
        if (!alive) return;
        const fn = (window as { loadOrgHierarchyData?: () => Promise<void> | void }).loadOrgHierarchyData;
        if (typeof fn === "function") void fn();
      }
    };
    void tipp();
    const iv = window.setInterval(tipp, 500);
    // 30 s statt 8 s: Der Org-Flow-Container existiert erst im Substate (nach
    // Tab-Klick + Lazy-Chunk) — das Fenster muss den Klick abdecken dürfen.
    const to = window.setTimeout(() => window.clearInterval(iv), 30000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [viewId]);

  if (viewId !== "operations") return null;

  const pZiel = ziele["operations-projects-container"];
  const sZiel = ziele["master-chat-sessions-list"];
  const wfZiel = ziele["ops-workflow-templates-mount"];
  const ucZiel = ziele["uc-grid"];
  const orgZiel = ziele["ops-org-live-strip"];

  return (
    <>
      {pZiel &&
        createPortal(
          <>
            <div style={{ ...klein, marginBottom: 6 }}>
              {fehler ? <span style={{ color: "#dc2626" }}>{fehler}</span> : `${projekte?.length ?? "…"} Projekte aus /api/operations/projects/overview`}
            </div>
            {projekte === null && !fehler && <div style={klein}>Projekte werden geladen …</div>}
            {projekte && projekte.length === 0 && <div style={klein}>Keine Projekte vorhanden.</div>}
            {(projekte || []).map((x, i) => (
              <div key={String(x.id ?? i)} style={box}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{x.name || x.title || x.id || "Projekt"}</div>
                <div style={klein}>
                  {(x.status || "—")}
                  {x.updated_at || x.created_at ? ` · ${(x.updated_at || x.created_at || "").slice(0, 16).replace("T", " ")}` : ""}
                </div>
              </div>
            ))}
            {events && events.length > 0 && (
              <>
                <div style={{ ...klein, margin: "10px 0 4px", textTransform: "uppercase", letterSpacing: ".06em" }}>
                  Letzte Workflow-Events ({events.length})
                </div>
                {events.slice(0, 8).map((ev, i) => (
                  <div key={String(ev.id ?? i)} style={{ ...box, padding: "5px 9px" }}>
                    <div style={{ fontSize: 11 }}>
                      <span style={{ fontWeight: 600 }}>{ev.source || "workflow"}</span> · {ev.event_type || "event"}
                    </div>
                    <div style={klein}>{(ev.created_at || ev.ts || "").slice(0, 19).replace("T", " ")}</div>
                  </div>
                ))}
              </>
            )}
          </>,
          pZiel,
        )}

      {sZiel &&
        createPortal(
          <>
            {sitzungen === null && <div style={klein}>Sitzungen werden geladen …</div>}
            {sitzungen && sitzungen.length === 0 && <div style={klein}>Keine Chat-Sitzung vorhanden.</div>}
            {(sitzungen || []).map((x, i) => (
              <div key={String(x.id ?? x.session_id ?? i)} style={box}>
                <div style={{ fontSize: 12 }}>{x.title || x.id || x.session_id}</div>
                <div style={klein}>{(x.updated_at || "").slice(0, 16).replace("T", " ")}</div>
              </div>
            ))}
          </>,
          sZiel,
        )}

      {orgZiel &&
        createPortal(
          <div data-archon-ops-org-live="" style={{ padding: "10px 14px", borderBottom: "1px solid var(--border)", background: "var(--secondary)" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--muted-foreground)" }}>
              Org-Chart live · /api/operations/org-chart
            </div>
            {org === null && <div style={klein}>Organisationsdaten werden geladen …</div>}
            {org && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                <span style={{ ...box, marginBottom: 0, fontWeight: 600, background: "var(--card)" }}>
                  {org.tier1_executive?.chairman?.name || "CEO"}
                  <span style={klein}> · {org.total_agents ?? "?"} Agenten</span>
                </span>
                {(org.teams || []).map((t) => (
                  <span key={t.id || t.name} style={{ ...box, marginBottom: 0, background: "var(--card)" }}>
                    {t.name || t.id}
                    {t.lead?.name ? <span style={klein}> · Lead: {t.lead.name}</span> : null}
                  </span>
                ))}
              </div>
            )}
          </div>,
          orgZiel,
        )}

      {wfZiel &&
        createPortal(
          <div data-archon-ops-wf-portal="" style={{ padding: 14, overflowY: "auto" }}>
            <div style={{ ...klein, marginBottom: 8, textTransform: "uppercase", letterSpacing: ".06em" }}>
              Workflow-Vorlagen · /api/v2/workflows/templates
            </div>
            {tpls === null && <div style={klein}>Vorlagen werden geladen …</div>}
            {tpls && tpls.length === 0 && <div style={klein}>Keine Workflow-Vorlagen vorhanden.</div>}
            {(tpls || []).map((t, i) => (
              <div key={t.id || i} style={box}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t.title || t.id || "Vorlage"}</div>
                <div style={klein}>
                  {t.category || "—"}
                  {t.schedule_hint ? ` · Takt: ${t.schedule_hint}` : ""}
                </div>
                {t.description ? (
                  <div style={{ ...klein, marginTop: 3 }}>{t.description}</div>
                ) : null}
              </div>
            ))}
          </div>,
          wfZiel,
        )}

      {ucZiel &&
        createPortal(
          <>
            {usecases === null && (
              <div className="col-span-full text-xs text-[var(--muted-foreground)] font-mono border border-[var(--border)] rounded-lg p-4">
                Usecase-Katalog wird geladen …
              </div>
            )}
            {usecases && usecases.length === 0 && (
              <div className="col-span-full text-xs text-[var(--muted-foreground)] font-mono border border-[var(--border)] rounded-lg p-4">
                Keine Einträge.
              </div>
            )}
            {(usecases || []).map((u, i) => (
              <div
                key={u.id || i}
                style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", background: "var(--card)" }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{u.name || u.id}</div>
                <div style={klein}>{u.category || "—"}</div>
                {u.job_to_be_done ? (
                  <div style={{ ...klein, marginTop: 4 }}>{u.job_to_be_done.slice(0, 140)}</div>
                ) : null}
              </div>
            ))}
            {usecases && usecases.length > 0 && (
              <div className="col-span-full" style={klein}>
                {usecases.length} von {ucTotal || usecases.length} Einträgen (Limit 60)
              </div>
            )}
          </>,
          ucZiel,
        )}
    </>
  );
}
