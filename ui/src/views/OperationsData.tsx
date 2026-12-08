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
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, ArchiveRestore, FileCheck2, FileText, FolderOpen, ListChecks, MessageSquare, X } from "lucide-react";
import { clearPlaceholder } from "@/views/clearPlaceholder";

const OrgOperationsView = lazy(() => import("@/views/org/OrgOperationsView"));
const CalendarView = lazy(() => import("@/views/calendar/CalendarView"));
const WorkflowsView = lazy(() =>
  import("@/views/workflows/WorkflowsView").then((m) => ({ default: m.WorkflowsView })),
);
const UsecaseCatalogView = lazy(() =>
  import("@/views/usecases/UsecaseCatalogView").then((m) => ({ default: m.UsecaseCatalogView })),
);

type AssigneeObj = { id: string; person_name?: string; avatar_url?: string };
type Projekt = {
  id: string;
  name?: string;
  title?: string;
  status?: string;
  progress?: number;
  archived?: boolean;
  created_at?: string;
  updated_at?: string;
  task_number?: string;
  seq_number?: number | string;
  lead_agent?: string;
  lead_agent_display?: string;
  assignees?: string[];
  assignee_objects?: AssigneeObj[];
  tasks_total?: number;
  tasks_completed?: number;
  files_summary?: { zwischenberichte?: number; medien?: number; endprodukte?: number };
  primary_document?: string;
  has_html_report?: boolean;
  description?: string;
};
type ProjectsOverview = {
  total?: number;
  all?: Projekt[];
  in_progress?: Projekt[];
  completed?: Projekt[];
  planned?: Projekt[];
  archived?: Projekt[];
};
type Sitzung = { id?: string; session_id?: string; title?: string; updated_at?: string };
type ProjFilter = "all" | "in_progress" | "completed" | "planned" | "archived";

async function hole<T>(url: string, ms = 20000): Promise<{ status: number; data: T | null }> {
  const ctl = new AbortController();
  const to = window.setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, credentials: "same-origin", headers: { Accept: "application/json" } });
    if (!r.ok) return { status: r.status, data: null };
    return { status: r.status, data: (await r.json()) as T };
  } catch {
    return { status: 0, data: null };
  } finally {
    window.clearTimeout(to);
  }
}

function formatTaskNum(iso?: string): string {
  if (!iso) return "";
  return iso.replace(/[-:TZ.]/g, "").slice(0, 14);
}

function formatOpDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getFullYear()}`;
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
  const [overview, setOverview] = useState<ProjectsOverview | null>(null);
  const [projError, setProjError] = useState<string | null>(null);
  const [projFilter, setProjFilter] = useState<ProjFilter>("all");
  const [projQuery, setProjQuery] = useState("");
  const [detailProj, setDetailProj] = useState<{ project: Projekt; tab: "overview" | "files" | "report" } | null>(null);
  const [reportState, setReportState] = useState<{ path: string; loading: boolean; content: string; error: string | null } | null>(null);
  const [sitzungen, setSitzungen] = useState<Sitzung[] | null>(null);

  const openProjectReport = useCallback(async (proj: Projekt) => {
    setDetailProj({ project: proj, tab: "report" });
    const docPath = (proj.primary_document || "").trim();
    if (!docPath) {
      setReportState({ path: "", loading: false, content: "", error: "Kein Hauptdokument für dieses Projekt hinterlegt." });
      return;
    }
    setReportState({ path: docPath, loading: true, content: "", error: null });
    try {
      const r = await fetch(`/api/operations/vault/file?path=${encodeURIComponent(docPath)}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.detail || `HTTP ${r.status}`);
      }
      const d = (await r.json()) as { content?: string; text?: string };
      setReportState({ path: docPath, loading: false, content: d.content ?? d.text ?? "", error: null });
    } catch (e) {
      setReportState({
        path: docPath,
        loading: false,
        content: "",
        error: e instanceof Error ? e.message : "Bericht konnte nicht geladen werden.",
      });
    }
  }, []);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const ids = [
      "operations-projects-container",
      "master-chat-sessions-list",
      "ops-view-org",
      "ops-workflow-templates-mount",
      "ops-view-usecase",
      "ops-view-calendar",
    ];
    const find = () => {
      if (!alive) return;
      const gef: Record<string, HTMLElement> = {};
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          if (id !== "master-chat-sessions-list") clearPlaceholder(el);
          gef[id] = el;
        }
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

  const loadProjects = useCallback(async (forceRefresh = false) => {
    const url = forceRefresh ? "/api/operations/projects/overview?refresh=1" : "/api/operations/projects/overview";
    const [p, s] = await Promise.all([
      hole<ProjectsOverview>(url),
      hole<{ sessions?: Sitzung[] }>("/api/chat/sessions"),
    ]);
    if (p.status !== 200 || !p.data) {
      // Bereits geladene Projekte bei transientem Abort/Timeout (HTTP 0) nicht loeschen!
      setOverview((prev) => {
        if (!prev) {
          setProjError(
            p.status === 401
              ? "Nicht angemeldet (HTTP 401)"
              : p.status === 0
                ? "Zeitüberschreitung beim Laden der Projekte — bitte Sync klicken."
                : `Fehler beim Laden der Projekte: HTTP ${p.status}`,
          );
        }
        return prev;
      });
    } else {
      setProjError(null);
      setOverview(p.data);
      const setBadge = (id: string, val: number) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setBadge("badge-count-all", p.data.total ?? (p.data.all || []).filter((x) => !x.archived).length);
      setBadge("badge-count-prog", (p.data.in_progress || []).length);
      setBadge("badge-count-comp", (p.data.completed || []).length);
      setBadge("badge-count-plan", (p.data.planned || []).length);
      setBadge("badge-count-arch", (p.data.archived || []).length);
    }
    if (s.data?.sessions) setSitzungen(s.data.sessions);
  }, []);

  useEffect(() => {
    if (viewId !== "operations") return;
    void loadProjects(false);
  }, [viewId, loadProjects]);

  useEffect(() => {
    if (viewId !== "operations") return;
    const onRefresh = () => { void loadProjects(true); };
    window.addEventListener("archon:operations-refresh", onRefresh);
    return () => window.removeEventListener("archon:operations-refresh", onRefresh);
  }, [viewId, loadProjects]);

  // Filter-Buttons, Suchfeld und Sync-Button aus AutomationView in React bedienen
  useEffect(() => {
    if (viewId !== "operations") return;
    const AKTIV = "proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs transition cursor-pointer flex items-center gap-1.5";
    const INAKTIV = "proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5";

    const applyFilter = (f: ProjFilter) => {
      setProjFilter(f);
      document.querySelectorAll<HTMLElement>(".proj-filter-btn").forEach((b) => {
        b.className = b.dataset.filter === f ? AKTIV : INAKTIV;
      });
    };

    const onClick = (ev: MouseEvent) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>(".proj-filter-btn[data-filter]");
      if (btn) {
        const f = btn.dataset.filter as ProjFilter | undefined;
        if (f) {
          ev.preventDefault();
          ev.stopPropagation();
          applyFilter(f);
        }
        return;
      }
      const syncBtn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-legacy-click*="loadOperationsProjects"]');
      if (syncBtn) {
        ev.preventDefault();
        ev.stopPropagation();
        void loadProjects(true);
      }
    };

    const onInput = (ev: Event) => {
      const t = ev.target as HTMLInputElement | null;
      if (t && t.id === "operations-projects-search") {
        setProjQuery(t.value || "");
      }
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("input", onInput, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("input", onInput, true);
    };
  }, [viewId, loadProjects]);

  const toggleArchive = async (proj: Projekt) => {
    try {
      const r = await fetch(`/api/operations/projects/${encodeURIComponent(proj.id)}/archive`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: !proj.archived }),
      });
      if (r.ok) void loadProjects(true);
    } catch {
      /* optional */
    }
  };

  const visibleProjects = useMemo(() => {
    if (!overview) return [];
    let list: Projekt[] = (overview.all || []).filter((p) => !p.archived);
    if (projFilter === "in_progress") list = overview.in_progress || [];
    else if (projFilter === "completed") list = overview.completed || [];
    else if (projFilter === "planned") list = overview.planned || [];
    else if (projFilter === "archived") list = overview.archived || [];
    const q = projQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        (p.title || p.name || "").toLowerCase().includes(q) ||
        (p.id || "").toLowerCase().includes(q) ||
        (p.lead_agent_display || p.lead_agent || "").toLowerCase().includes(q) ||
        (p.assignees || []).some((a) => a.toLowerCase().includes(q)),
    );
  }, [overview, projFilter, projQuery]);

  // ---- n8n-Automation: Iframe src setzen -----------------------------------
  useEffect(() => {
    if (viewId !== "operations") return;
    const syncN8n = () => {
      const fr = document.getElementById("automation-n8n-iframe") as HTMLIFrameElement | null;
      if (!fr) return;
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
    };
    syncN8n();
    const obs = new MutationObserver(() => syncN8n());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [viewId]);

  if (viewId !== "operations") return null;

  const pZiel = ziele["operations-projects-container"];
  const sZiel = ziele["master-chat-sessions-list"];
  const orgZiel = ziele["ops-view-org"];
  const wfZiel = ziele["ops-workflow-templates-mount"];
  const ucZiel = ziele["ops-view-usecase"];
  const calZiel = ziele["ops-view-calendar"];
  const fallbackNode = (
    <div className="p-6 text-xs font-mono text-[var(--text-muted)]">Lade React-Ansicht…</div>
  );

  return (
    <>
      {pZiel &&
        createPortal(
          <div data-archon-datalist="1" style={{ display: "contents" }}>
            {projError && (
              <div className="col-span-full py-12 px-6 rounded-xl border border-red-500/20 bg-red-500/10 text-center text-red-400 text-xs font-mono">
                {projError}
              </div>
            )}
            {!projError && !overview && (
              <div className="col-span-full py-16 text-center text-xs font-mono text-[var(--muted-foreground)]">
                Lade Projekte und Artefakte aus dem Vault...
              </div>
            )}
            {!projError && overview && visibleProjects.length === 0 && (
              <div className="col-span-full py-16 text-center text-xs font-mono text-[var(--muted-foreground)]">
                Keine Projekte in dieser Kategorie gefunden.
              </div>
            )}
            {!projError &&
              visibleProjects.map((p) => {
                const isDone = p.status === "completed";
                const isProg = p.status === "in_progress";
                const progress = typeof p.progress === "number" ? p.progress : isDone ? 100 : 0;
                const progressColor = isDone ? "bg-emerald-500" : progress > 50 ? "bg-sky-500" : "bg-amber-500";
                const files = p.files_summary || { zwischenberichte: 0, medien: 0, endprodukte: 0 };
                const totalFiles = (files.zwischenberichte || 0) + (files.medien || 0) + (files.endprodukte || 0);
                const taskNum = p.task_number || formatTaskNum(p.created_at) || String(p.seq_number || "");
                const dateStr = formatOpDate(p.created_at);
                const leadDisplay = p.lead_agent_display || p.lead_agent || "—";
                const title = p.title || p.name || p.id || "Projekt";

                return (
                  <div
                    key={p.id}
                    onClick={() => setDetailProj({ project: p, tab: "overview" })}
                    className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5 flex flex-col justify-between shadow-xs hover:border-sky-500/40 hover:shadow-sm transition group cursor-pointer"
                    title="Projekt-Detail öffnen"
                  >
                    <div>
                      <div className="space-y-1.5 mb-2.5">
                        <h3 className="text-sm sm:text-base font-black text-zinc-950 dark:text-zinc-50 tracking-tight truncate group-hover:text-sky-500 transition" title={title}>
                          {title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] font-mono text-[var(--muted-foreground)] truncate min-w-0" title={leadDisplay}>
                            Lead: <strong className="text-[var(--foreground)] font-semibold">{leadDisplay}</strong>
                          </span>
                          <div className="shrink-0">
                            {isDone ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Abgeschlossen
                              </span>
                            ) : isProg ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" /> In Bearbeitung
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" /> Geplant
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-[var(--muted-foreground)] pt-0.5">
                          <span>{taskNum}</span>
                          <span>{dateStr}</span>
                        </div>
                      </div>

                      <div className="my-3">
                        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--muted-foreground)] mb-1">
                          <span>Fortschritt</span>
                          <span className="font-bold text-[var(--foreground)]">{progress}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden">
                          <div className={`${progressColor} h-full rounded-full transition-all duration-300`} style={{ width: `${progress}%` }} />
                        </div>
                      </div>

                      {(p.tasks_total || 0) > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-mono text-[var(--muted-foreground)] mb-2">
                          <span className="inline-flex items-center gap-1.5">
                            <ListChecks className="w-3 h-3" /> Aufgaben
                          </span>
                          <span className="font-bold text-[var(--foreground)]">
                            {p.tasks_completed || 0}/{p.tasks_total || 0}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 mb-3">
                        {p.assignee_objects && p.assignee_objects.length > 0 ? (
                          p.assignee_objects.map((a) => (
                            <span key={a.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--secondary)] text-[10px] font-mono text-[var(--foreground)]">
                              {a.avatar_url && <img src={a.avatar_url} alt="" className="w-3.5 h-3.5 rounded-full object-cover" />}
                              <span>{a.person_name || a.id}</span>
                            </span>
                          ))
                        ) : p.assignees && p.assignees.length > 0 ? (
                          p.assignees.map((a) => (
                            <span key={a} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--secondary)] text-[10px] font-mono text-[var(--foreground)]">
                              {a}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] text-[var(--muted-foreground)] italic">Kernteam</span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--border)] flex items-center justify-between gap-1.5 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setDetailProj({ project: p, tab: "files" });
                          }}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
                          <span>{totalFiles} Dateien</span>
                        </button>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            const chatBtn = document.getElementById("ops-subtab-btn-chat");
                            chatBtn?.click();
                          }}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Chat</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {p.primary_document && (
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              void openProjectReport(p);
                            }}
                            className={
                              p.has_html_report
                                ? "h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                                : "h-8 px-3 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                            }
                          >
                            {p.has_html_report ? <FileCheck2 className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5 text-sky-500" />}
                            <span>Bericht</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            void toggleArchive(p);
                          }}
                          className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
                        >
                          {p.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          <span>{p.archived ? "Wiederherstellen" : "Archiv"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>,
          pZiel,
        )}

      {detailProj && (
        <div
          onClick={() => setDetailProj(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 90, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(ev) => ev.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div>
                <h3 className="text-base font-black">{detailProj.project.title || detailProj.project.name || detailProj.project.id}</h3>
                <div className="text-xs font-mono text-[var(--muted-foreground)]">
                  ID: {detailProj.project.id} · Lead: {detailProj.project.lead_agent_display || detailProj.project.lead_agent || "—"}
                </div>
              </div>
              <button type="button" onClick={() => setDetailProj(null)} className="p-1.5 rounded-lg hover:bg-[var(--secondary)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDetailProj({ ...detailProj, tab: "overview" })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${detailProj.tab === "overview" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "border border-[var(--border)]"}`}
              >
                Übersicht
              </button>
              <button
                type="button"
                onClick={() => setDetailProj({ ...detailProj, tab: "files" })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${detailProj.tab === "files" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "border border-[var(--border)]"}`}
              >
                Dateien
              </button>
              {detailProj.project.primary_document && (
                <button
                  type="button"
                  onClick={() => void openProjectReport(detailProj.project)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${detailProj.tab === "report" ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : "border border-[var(--border)]"}`}
                >
                  Bericht
                </button>
              )}
            </div>
            {detailProj.tab === "overview" ? (
              <div className="space-y-2 text-xs">
                <div><strong>Status:</strong> {detailProj.project.status || "—"}</div>
                <div><strong>Fortschritt:</strong> {detailProj.project.progress ?? 0}%</div>
                {detailProj.project.description && (
                  <p className="text-[var(--muted-foreground)] whitespace-pre-wrap">{detailProj.project.description}</p>
                )}
              </div>
            ) : detailProj.tab === "report" ? (
              <div className="space-y-2 text-xs">
                {reportState?.path && (
                  <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] truncate" title={reportState.path}>
                    Vault: {reportState.path}
                  </div>
                )}
                {reportState?.loading && (
                  <div className="py-8 text-center font-mono text-[var(--muted-foreground)]">Lade Bericht aus dem Obsidian-Vault…</div>
                )}
                {reportState?.error && (
                  <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-400 font-mono">
                    {reportState.error}
                  </div>
                )}
                {!reportState?.loading && !reportState?.error && (
                  <pre className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[12px] leading-relaxed whitespace-pre-wrap font-sans max-h-[58vh] overflow-y-auto">
                    {reportState?.content || "Bericht ist leer."}
                  </pre>
                )}
              </div>
            ) : (
              <div className="space-y-2 text-xs font-mono">
                <div>Zwischenberichte: {detailProj.project.files_summary?.zwischenberichte ?? 0}</div>
                <div>Medien: {detailProj.project.files_summary?.medien ?? 0}</div>
                <div>Endprodukte: {detailProj.project.files_summary?.endprodukte ?? 0}</div>
                {detailProj.project.primary_document && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => void openProjectReport(detailProj.project)}
                      className="text-sky-500 hover:underline cursor-pointer"
                    >
                      Hauptdokument im Viewer öffnen ({detailProj.project.primary_document})
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {orgZiel &&
        createPortal(
          <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
            <Suspense fallback={fallbackNode}>
              <OrgOperationsView />
            </Suspense>
          </div>,
          orgZiel,
        )}

      {wfZiel &&
        createPortal(
          <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
            <Suspense fallback={fallbackNode}>
              <WorkflowsView />
            </Suspense>
          </div>,
          wfZiel,
        )}

      {ucZiel &&
        createPortal(
          <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
            <Suspense fallback={fallbackNode}>
              <UsecaseCatalogView />
            </Suspense>
          </div>,
          ucZiel,
        )}

      {calZiel &&
        createPortal(
          <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
            <Suspense fallback={fallbackNode}>
              <CalendarView />
            </Suspense>
          </div>,
          calZiel,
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
