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
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const ids = ["operations-projects-container", "master-chat-sessions-list", "ops-workflow-templates-mount", "uc-grid"];
    const find = () => {
      if (!alive) return;
      const gef: Record<string, HTMLElement> = {};
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) gef[id] = el;
      });
      setZiele((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(gef);
        if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] === gef[k])) {
          return prev;
        }
        return gef;
      });
    };
    find();
    const obs = new MutationObserver(() => find());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { alive = false; obs.disconnect(); };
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
        document.querySelectorAll<HTMLElement>("#operations-projects-container > div").forEach((el) => {
          if ((el.textContent || "").includes("Fehler beim Laden der Projekte")) el.remove();
        });
        setProjekte([...(p.data?.in_progress || []), ...(p.data?.completed || [])]);
      }
      setEvents(e.data?.events || []);
      setSitzungen(s.data?.sessions || []);
    };
    laden();
    const iv = window.setInterval(laden, 25000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  // Legacy-Handler `loadOperationsData()` löst dieselbe echte Ladewelle aus.
  useEffect(() => {
    if (viewId !== "operations") return;
    const onRefresh = async () => {
      const [p, e, s] = await Promise.all([
        hole<{ total?: number; in_progress?: Projekt[]; completed?: Projekt[] }>("/api/operations/projects/overview"),
        hole<{ events?: Event[] }>("/api/v2/workflows/events?limit=20"),
        hole<{ sessions?: Sitzung[] }>("/api/chat/sessions"),
      ]);
      setProjekte([...(p.data?.in_progress || []), ...(p.data?.completed || [])]);
      document.querySelectorAll<HTMLElement>("#operations-projects-container > div").forEach((el) => {
        if ((el.textContent || "").includes("Fehler beim Laden der Projekte")) el.remove();
      });
      setEvents(e.data?.events || []);
      setSitzungen(s.data?.sessions || []);
    };
    window.addEventListener("archon:operations-refresh", onRefresh);
    return () => window.removeEventListener("archon:operations-refresh", onRefresh);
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
      const wfMount = document.getElementById("ops-workflow-templates-mount");
      if (wfMount && wfMount.dataset.studioMounted !== "1") {
        try {
          await scriptLaden("/static/js/workflow_templates_studio.js");
        } catch {
          return;
        }
        if (!alive) return;
        const fn = (window as { initWorkflowTemplatesStudio?: () => void }).initWorkflowTemplatesStudio;
        if (typeof fn === "function") fn();
      }
      const ucHost = document.getElementById("ops-view-usecase");
      if (ucHost && ucHost.dataset.ucMounted !== "1") {
        ucHost.dataset.ucMounted = "1";
        try {
          await scriptLaden("/static/js/usecase_catalog.js");
        } catch {
          return;
        }
        if (!alive) return;
        const fn = (window as { initUsecaseCatalogView?: () => Promise<void> | void }).initUsecaseCatalogView;
        if (typeof fn === "function") void fn();
      }
    };
    void tipp();
    const obs = new MutationObserver(() => { void tipp(); });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [viewId]);

  if (viewId !== "operations") return null;

  const pZiel = ziele["operations-projects-container"];
  const sZiel = ziele["master-chat-sessions-list"];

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
    </>
  );
}
