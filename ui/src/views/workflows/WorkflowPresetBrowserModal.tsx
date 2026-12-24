/**
 * 1:1 Preset-Browser-Modal („📂 Workflow öffnen — Preset-Browser“)
 * Entspricht exakt `openWorkflowPresetBrowser()` in `static/js/workflow_templates_studio.js`.
 */

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Search, Trash2, Upload, X } from "lucide-react";
import type { WorkflowTemplate } from "./contracts";

export interface WorkflowPresetBrowserModalProps {
  templates: ReadonlyArray<WorkflowTemplate>;
  activeId?: string;
  onSelect: (tpl: WorkflowTemplate) => void;
  onDelete?: (tpl: WorkflowTemplate) => void;
  onOpenImport: () => void;
  onClose: () => void;
}

export function WorkflowPresetBrowserModal({
  templates,
  activeId,
  onSelect,
  onDelete,
  onOpenImport,
  onClose,
}: WorkflowPresetBrowserModalProps) {
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [previewId, setPreviewId] = useState<string>(activeId || templates[0]?.id || "");

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of templates) set.add(t.category || "Allgemein");
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [templates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      const cat = t.category || "Allgemein";
      if (catFilter !== "all" && cat !== catFilter) return false;
      if (!q) return true;
      return (
        (t.title || "").toLowerCase().includes(q) ||
        (t.id || "").toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q)
      );
    });
  }, [templates, search, catFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, WorkflowTemplate[]>();
    for (const t of filtered) {
      const cat = t.category || "Allgemein";
      const list = map.get(cat) ?? [];
      list.push(t);
      map.set(cat, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const selected = useMemo(
    () => templates.find((t) => t.id === previewId) ?? filtered[0] ?? null,
    [templates, filtered, previewId],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[min(920px,94vw)] h-[76vh] flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-[var(--ds-warning)]" />
            <span>Workflow öffnen — Preset-Browser</span>
            <span className="text-xs font-mono font-sans! font-normal text-[var(--text-muted)]">
              ({filtered.length} / {templates.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenImport();
              }}
              title="n8n Workflow JSON (z. B. Export von n8n.io/workflows) importieren"
              className="px-2.5 py-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] hover:bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>n8n Import</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--text-muted)] cursor-pointer"
              title="Schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Links Ordnerbaum (280px) + Rechts Detailvorschau */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-[280px] shrink-0 flex flex-col min-h-0 border-r border-[var(--border-subtle)] bg-[var(--surface-base)]">
            <div className="shrink-0 p-2 border-b border-[var(--border-subtle)] space-y-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Preset suchen..."
                  autoFocus
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] text-xs text-[var(--text-primary)]"
              >
                <option value="all">Alle Kategorien ({templates.length})</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
              {grouped.length === 0 ? (
                <div className="p-3 text-xs text-[var(--text-muted)] text-center">
                  Keine passenden Vorlagen gefunden.
                </div>
              ) : (
                grouped.map(([cat, list]) => {
                  const isClosed = Boolean(collapsed[cat]);
                  return (
                    <div key={cat} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setCollapsed((prev) => ({ ...prev, [cat]: !prev[cat] }))}
                        className="w-full flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        {isClosed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        <Folder className="w-3.5 h-3.5 text-[var(--ds-warning)] shrink-0" />
                        <span className="truncate flex-1 text-left">{cat}</span>
                        <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{list.length}</span>
                      </button>
                      {!isClosed && (
                        <div className="pl-4 space-y-0.5">
                          {list.map((tpl) => {
                            const active = selected?.id === tpl.id;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                onClick={() => setPreviewId(tpl.id)}
                                onDoubleClick={() => {
                                  onSelect(tpl);
                                  onClose();
                                }}
                                className={`w-full text-left px-2 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                  active
                                    ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)] font-semibold"
                                    : "hover:bg-[var(--surface-muted)] text-[var(--text-primary)]"
                                }`}
                              >
                                <div className="truncate">{tpl.title || tpl.id}</div>
                                <div
                                  className={`text-xs font-mono font-sans! truncate ${
                                    active ? "text-[var(--ds-bg-page)]" : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {(tpl.nodes || []).length} Stationen
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Rechte Vorschau */}
          {selected ? (
            <div className="flex-1 min-w-0 flex flex-col min-h-0">
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] dark:text-[var(--ds-accent)] text-xs font-mono font-sans! font-semibold">
                      {selected.category || "Allgemein"}
                    </span>
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{selected.id}</span>
                    {selected.builtin && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs font-mono font-sans! text-[var(--text-muted)]">
                        Standard-Vorlage
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-[var(--text-primary)] mt-1.5">
                    {selected.title || selected.id}
                  </h3>
                  {selected.description && (
                    <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                      {selected.description}
                    </p>
                  )}
                </div>

                {/* Stationen-Vorschau */}
                <div className="space-y-2">
                  <div className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Stationen ({(selected.nodes || []).length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(selected.nodes || []).map((n, i) => (
                      <div
                        key={n.id || i}
                        className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-base)] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1 text-xs font-mono font-sans!">
                          <span className="font-bold uppercase text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">
                            {n.type || "agent"}
                          </span>
                          <span className="text-[var(--text-muted)] truncate">{n.agent_id || "default"}</span>
                        </div>
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {n.title || n.id || `Station ${i + 1}`}
                        </div>
                        {n.prompt && (
                          <p className="text-xs text-[var(--text-muted)] line-clamp-2">{n.prompt}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {selected.schedule_hint && (
                  <div className="text-xs font-mono font-sans! text-[var(--text-muted)] bg-[var(--surface-base)] rounded-lg px-3 py-2 border border-[var(--border-subtle)]">
                    Zeitplan-Hinweis: <strong>{selected.schedule_hint}</strong>
                  </div>
                )}
              </div>

              <div className="shrink-0 p-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--surface-card)]">
                {!selected.builtin && onDelete ? (
                  <button
                    type="button"
                    onClick={() => onDelete(selected)}
                    className="px-3 py-1.5 rounded-lg border border-[var(--ds-border)] text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Löschen</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSelect(selected);
                    onClose();
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[var(--ds-text-primary)] hover:bg-[var(--ds-accent)] text-[var(--ds-bg-page)] text-xs font-semibold cursor-pointer"
                >
                  Workflow laden
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
              Bitte links ein Preset auswählen.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
