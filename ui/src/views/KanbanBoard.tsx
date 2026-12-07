/**
 * KanbanBoard — 1:1 nativer React-Nachbau des 5-Spalten-Kanban-Boards
 * (Posteo-Regenbogen-Palette, Drag & Drop, reiche Karten, Live-Filter, Bulk-Aktionen).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertOctagon, CheckCheck, ChevronRight, Circle, Eye, PlayCircle, Plus } from "lucide-react";
import { ensureHost } from "@/views/clearPlaceholder";

interface Task {
  id: string;
  seq_number?: number;
  title?: string;
  body?: string;
  status?: string;
  assignee?: string;
  assignee_name?: string;
  assignee_avatar?: string;
  priority?: string;
  tags?: string[] | string;
  created_at?: string;
  obsidian?: string;
  model?: string;
  block_kind?: string;
  decision_status?: string;
  decision_type?: string;
}

interface ColConfig {
  id: "todo" | "in_progress" | "review" | "blocked" | "done";
  label: string;
  headerColor: string;
  headerTextColor: string;
  bodyBg: string;
  statuses: readonly string[];
}

const COLUMNS_CONFIG: readonly ColConfig[] = [
  {
    id: "todo",
    label: "To-Do",
    headerColor: "#F3E8DE",
    headerTextColor: "#6b5d4f",
    bodyBg: "rgba(243, 232, 222, 0.10)",
    statuses: ["todo", "ready", "triage", "scheduled", "queued", "awaiting_gate"],
  },
  {
    id: "in_progress",
    label: "In Bearbeitung",
    headerColor: "#EED65B",
    headerTextColor: "#6b5c10",
    bodyBg: "rgba(238, 214, 91, 0.10)",
    statuses: ["in_progress"],
  },
  {
    id: "review",
    label: "Review & QA",
    headerColor: "#7CA982",
    headerTextColor: "#2f4a33",
    bodyBg: "rgba(124, 169, 130, 0.10)",
    statuses: ["review"],
  },
  {
    id: "blocked",
    label: "Blockiert / Eskalation",
    headerColor: "#C15C53",
    headerTextColor: "#ffffff",
    bodyBg: "rgba(193, 92, 83, 0.10)",
    statuses: ["blocked", "failed", "cancelled", "paused"],
  },
  {
    id: "done",
    label: "Abgeschlossen",
    headerColor: "#4A6D88",
    headerTextColor: "#ffffff",
    bodyBg: "rgba(74, 109, 136, 0.10)",
    statuses: ["done"],
  },
];

function ColIcon({ id }: { id: ColConfig["id"] }) {
  if (id === "in_progress") return <PlayCircle className="w-5 h-5 mb-1 opacity-40" />;
  if (id === "review") return <Eye className="w-5 h-5 mb-1 opacity-40" />;
  if (id === "blocked") return <AlertOctagon className="w-5 h-5 mb-1 opacity-40" />;
  if (id === "done") return <CheckCheck className="w-5 h-5 mb-1 opacity-40" />;
  return <Circle className="w-5 h-5 mb-1 opacity-40" />;
}

function formatKanbanDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}. ${hh}:${min}`;
}

function prioBadge(p?: string): { text: string; cls: string } {
  const s = String(p || "p3").toLowerCase();
  if (s === "p1" || s === "high" || s === "urgent") {
    return { text: "P1", cls: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30" };
  }
  if (s === "p2" || s === "medium") {
    return { text: "P2", cls: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30" };
  }
  return { text: "P3", cls: "bg-zinc-500/10 text-[var(--muted-foreground)] border-[var(--border)]" };
}

const toast = (msg: string) => {
  const id = "archon-kanban-toast";
  document.getElementById(id)?.remove();
  const box = document.createElement("div");
  box.id = id;
  box.textContent = msg;
  box.style.cssText =
    "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;background:#18181b;" +
    "color:#fff;font:600 13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;padding:10px 18px;" +
    "border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.25)";
  document.body.appendChild(box);
  window.setTimeout(() => box.remove(), 2400);
};

export function KanbanBoard({ viewId }: { viewId: string }) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [columns, setColumns] = useState<Record<string, Task[]> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("todo");
  const [profiles, setProfiles] = useState<{ id: string; name?: string; person_name?: string; avatar_url?: string; avatar?: string }[]>([]);
  const [assignee, setAssignee] = useState("");
  const [tag, setTag] = useState("");
  const [search, setSearch] = useState("");
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [filterPrio, setFilterPrio] = useState("all");

  useEffect(() => {
    let alive = true;
    const find = () => {
      const el = document.getElementById("ops-kanban-columns-container");
      if (el && alive) {
        const host = ensureHost(el);
        host.style.display = "flex";
        host.style.flexDirection = "column";
        host.style.flex = "1 1 0%";
        host.style.minHeight = "0px";
        host.style.height = "100%";
        setContainer(host);
        return true;
      }
      return false;
    };
    if (find()) return () => { alive = false; };
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [viewId]);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/operations/kanban/tasks", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal,
      });
      if (!res.ok) {
        setError(res.status === 401 ? "Login erforderlich" : `Fehler ${res.status}`);
        return;
      }
      const data = await res.json();
      setColumns((data.columns || {}) as Record<string, Task[]>);
      setError(null);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Netzwerkfehler");
    }
  }, []);

  useEffect(() => {
    if (!container) return;
    const ctl = new AbortController();
    void load(ctl.signal);
    fetch("/api/agents/profiles", { credentials: "same-origin", headers: { Accept: "application/json" }, signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        const list = Array.isArray(d) ? d : d.profiles || d.items || [];
        setProfiles(list);
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setProfiles([]);
      });
    return () => ctl.abort();
  }, [container, load]);

  // Toolbar-Suche & Filter anbinden
  useEffect(() => {
    const onInput = (ev: Event) => {
      const el = ev.target as HTMLInputElement | null;
      if (el && el.id === "ops-kanban-search") setSearch(el.value || "");
    };
    const onChange = (ev: Event) => {
      const el = ev.target as HTMLSelectElement | null;
      if (!el) return;
      if (el.id === "ops-kanban-filter-assignee") setFilterAssignee(el.value || "all");
      else if (el.id === "ops-kanban-filter-prio") setFilterPrio(el.value || "all");
    };
    const onRefresh = () => { void load(); };
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onChange, true);
    window.addEventListener("archon:operations-refresh", onRefresh);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onChange, true);
      window.removeEventListener("archon:operations-refresh", onRefresh);
    };
  }, [load]);

  const profileMap = useMemo(() => {
    const m = new Map<string, { name: string; avatar: string }>();
    for (const p of profiles) {
      m.set(p.id, {
        name: p.person_name || p.name || p.id,
        avatar: p.avatar_url || p.avatar || "/static/avatars/hermes_default_avatar.png",
      });
    }
    return m;
  }, [profiles]);

  const allTasks = useMemo(() => Object.values(columns || {}).flat(), [columns]);

  const groupedColumns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: Record<ColConfig["id"], Task[]> = {
      todo: [],
      in_progress: [],
      review: [],
      blocked: [],
      done: [],
    };
    for (const col of COLUMNS_CONFIG) {
      const raw = col.statuses.flatMap((st) => columns?.[st] || []);
      out[col.id] = raw.filter((t) => {
        if (q) {
          const hit =
            (t.title || "").toLowerCase().includes(q) ||
            (t.body || "").toLowerCase().includes(q) ||
            (t.id || "").toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (filterAssignee !== "all" && t.assignee !== filterAssignee) return false;
        if (filterPrio !== "all" && String(t.priority || "p3").toLowerCase() !== filterPrio.toLowerCase()) return false;
        return true;
      });
    }
    return out;
  }, [columns, search, filterAssignee, filterPrio]);

  const moveTask = async (taskId: string, targetCol: string) => {
    try {
      const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}/status`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetCol }),
      });
      if (res.ok) {
        toast(`Task nach '${targetCol}' verschoben.`);
        void load();
      } else {
        toast(`Verschieben fehlgeschlagen (${res.status})`);
      }
    } catch {
      toast("Netzwerkfehler beim Verschieben");
    }
  };

  const approveTask = async (taskId: string) => {
    try {
      const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}/approve`, {
        method: "POST",
        credentials: "same-origin",
      });
      if (res.ok) {
        toast("Freigegeben & gestartet");
        void load();
      } else {
        toast(`Freigabe fehlgeschlagen (${res.status})`);
      }
    } catch {
      toast("Netzwerkfehler bei Freigabe");
    }
  };

  const bulk = async (body: Record<string, unknown>, label: string) => {
    if (!selected.size) {
      toast("Keine Aufgabe ausgewählt");
      return;
    }
    try {
      const res = await fetch("/api/operations/kanban/bulk", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task_ids: [...selected], ...body }),
      });
      const data = await res.json().catch(() => ({}));
      toast(res.ok ? `${label}: ${data.updated ?? selected.size} aktualisiert` : `${label} fehlgeschlagen (${res.status})`);
      if (res.ok) {
        setSelected(new Set());
        setAssignee("");
        setTag("");
        void load();
      }
    } catch {
      toast(`${label}: Netzwerkfehler`);
    }
  };

  if (!container) return null;

  if (error) {
    return createPortal(
      <div className="p-6 text-center text-xs font-mono text-[var(--muted-foreground)]">{error}</div>,
      container,
    );
  }
  if (!columns) {
    return createPortal(
      <div className="p-6 text-center text-xs font-mono text-[var(--muted-foreground)]">Lade Kanban-Aufgaben…</div>,
      container,
    );
  }

  return createPortal(
    <div data-archon-kanban="1" className="flex flex-col gap-2.5 flex-1 min-h-0 h-full">
      {selected.size > 0 && (
        <div className="flex gap-2 items-center flex-wrap text-xs px-3 py-2 rounded-xl border border-indigo-500/30 bg-indigo-500/5 shrink-0">
          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
            {selected.size} / {allTasks.length} ausgewählt
          </span>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            className="h-7 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs"
          >
            {COLUMNS_CONFIG.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void bulk({ action: "move", payload: { status: target } }, "Verschieben")}
            className="h-7 px-2.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold cursor-pointer"
          >
            Verschieben
          </button>
          <input
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="Tag"
            className="h-7 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs w-28"
          />
          <button
            type="button"
            onClick={() => void bulk({ action: "tag", payload: { tag, tag_mode: "add" } }, "Tag")}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs cursor-pointer"
          >
            Tag setzen
          </button>
          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            className="h-7 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs max-w-[180px]"
          >
            <option value="">Profil…</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.person_name || p.name || p.id}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!assignee) { toast("Kein Profil gewählt"); return; }
              void bulk({ action: "assign", payload: { assignee } }, "Zuweisen");
            }}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs cursor-pointer"
          >
            Zuweisen
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="h-7 px-2.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer ml-auto"
          >
            Auswahl aufheben
          </button>
        </div>
      )}

      <div className="flex gap-2.5 flex-1 min-h-0 overflow-x-auto pb-1">
        {COLUMNS_CONFIG.map((col) => {
          const items = groupedColumns[col.id];
          return (
            <div
              key={col.id}
              onDragOver={(e) => { e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                const tid = e.dataTransfer.getData("text/plain");
                if (tid) void moveTask(tid, col.id);
              }}
              className="flex-1 min-w-[200px] max-w-[360px] flex flex-col h-full rounded-xl sm:rounded-2xl border overflow-hidden shadow-2xs"
              style={{ backgroundColor: col.bodyBg, borderColor: col.headerColor }}
            >
              <div
                className="px-2.5 py-1.5 min-h-[40px] flex items-center justify-between border-b shrink-0"
                style={{ backgroundColor: col.headerColor, color: col.headerTextColor, borderColor: col.headerColor }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-bold font-mono uppercase tracking-tight truncate">
                    {col.label}
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-bold bg-[var(--card)] text-[var(--muted-foreground)] border border-[var(--border)] shrink-0">
                    {items.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openNewTaskModal", args: [col.id] } }))}
                  className="p-1 rounded-lg hover:bg-[var(--card)]/60 transition cursor-pointer shrink-0"
                  style={{ color: col.headerTextColor }}
                  title="Aufgabe hier hinzufügen"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex-1 p-2 overflow-y-auto space-y-2 min-h-[150px] custom-scrollbar">
                {items.length === 0 ? (
                  <div className="h-32 border-2 border-dashed border-[var(--border)]/60 rounded-xl flex flex-col items-center justify-center text-center p-3 text-[var(--muted-foreground)]/60 pointer-events-none">
                    <ColIcon id={col.id} />
                    <span className="text-[11px] font-mono">Keine Aufgaben</span>
                  </div>
                ) : (
                  items.map((t, idx) => {
                    const isSelected = selected.has(t.id);
                    const prio = prioBadge(t.priority);
                    const dateStr = formatKanbanDate(t.created_at);
                    const tagsList = Array.isArray(t.tags)
                      ? t.tags
                      : typeof t.tags === "string" && t.tags.trim()
                        ? t.tags.split(",").map((s) => s.trim()).filter(Boolean)
                        : [];
                    const prof = t.assignee ? profileMap.get(t.assignee) : undefined;
                    const assigneeDisplay = t.assignee_name || prof?.name || t.assignee || "Unzugewiesen";
                    const avatarUrl = t.assignee_avatar || prof?.avatar || "/static/avatars/hermes_default_avatar.png";
                    const showApprove = t.block_kind === "approval" || (t.block_kind && String(t.block_kind).endsWith("_hitl"));

                    return (
                      <div
                        key={t.id}
                        data-task-id={t.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/plain", t.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOpsDetailModal", args: [t.id] } }))}
                        className={`group rounded-xl border bg-[var(--card)] hover:border-indigo-500/40 hover:shadow-md transition-all duration-150 cursor-pointer overflow-hidden relative select-none ${
                          isSelected ? "ring-2 ring-indigo-500 border-indigo-500" : "border-[var(--border)]"
                        }`}
                      >
                        <div className="p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-xs font-semibold text-[var(--foreground)] leading-snug line-clamp-2 flex-1 min-w-0">
                              {t.title || t.id}
                            </h4>
                            <input
                              type="checkbox"
                              className="kanban-card-checkbox w-4 h-4 rounded border border-[var(--border)] bg-[var(--background)] opacity-70 group-hover:opacity-100 shrink-0 cursor-pointer"
                              checked={isSelected}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() =>
                                setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(t.id)) next.delete(t.id);
                                  else next.add(t.id);
                                  return next;
                                })
                              }
                            />
                          </div>

                          <div className="flex items-center justify-between flex-wrap gap-1 text-[10px] font-mono">
                            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 shrink-0">
                                #{t.seq_number || idx + 1}
                              </span>
                              <span className="text-[9.5px] font-mono text-[var(--muted-foreground)] opacity-75 shrink-0 select-all">
                                {t.id}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {dateStr && (
                                <span className="text-[9.5px] text-[var(--muted-foreground)]">{dateStr}</span>
                              )}
                              <span className={`px-1.5 py-0.2 rounded border text-[9.5px] ${prio.cls}`}>
                                {prio.text}
                              </span>
                            </div>
                          </div>

                          {tagsList.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {tagsList.slice(0, 4).map((tg) => (
                                <span
                                  key={tg}
                                  className="px-1.5 py-0.2 rounded text-[9px] font-mono text-[var(--muted-foreground)] bg-[var(--secondary)] border border-[var(--border)]"
                                >
                                  {tg}
                                </span>
                              ))}
                            </div>
                          )}

                          {t.body && (
                            <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2 leading-tight">
                              {t.body}
                            </p>
                          )}

                          {t.obsidian && (
                            <div className="inline-block max-w-full truncate px-1.5 py-0.5 rounded text-[9px] font-mono text-[var(--muted-foreground)] bg-[var(--secondary)] border border-[var(--border)]">
                              📁 {t.obsidian}
                            </div>
                          )}

                          {showApprove && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void approveTask(t.id);
                              }}
                              className="w-full mt-1 px-2 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-[10px] font-bold transition cursor-pointer"
                            >
                              🔓 Freigeben &amp; starten
                            </button>
                          )}

                          <div className="pt-1 flex items-center justify-between border-t border-[var(--border)]/50 text-[10px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <img
                                src={avatarUrl}
                                alt=""
                                loading="lazy"
                                className="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--border)]"
                              />
                              <span className="truncate text-[var(--muted-foreground)] font-medium">
                                {assigneeDisplay}
                              </span>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-[var(--muted-foreground)]/40 group-hover:text-indigo-500 transition-colors shrink-0" />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>,
    container,
  );
}
