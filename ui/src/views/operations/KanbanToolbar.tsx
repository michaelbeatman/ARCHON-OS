import { useState } from "react";
import { BarChart3, Blocks, GanttChartSquare, Mic, Plus, RefreshCw, Repeat, Search, SlidersHorizontal, X } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile, KanbanStatsResponse } from "@/lib/api";
import { VoiceOverStudioModal } from "@/views/operations/VoiceOverStudioModal";
import {
  COLUMNS,
  PRIORITY_OPTIONS,
  SORT_OPTIONS,
  type KanbanFilters,
  type SortMode,
  type TFn,
} from "@/views/operations/shared";
import {
  normalizeWip,
  wipFor,
} from "@/views/operations/format";
import type { ViewMode } from "@/views/operations/useKanban";

export interface KanbanToolbarProps {
  filters: KanbanFilters;
  onFiltersChange: (next: KanbanFilters) => void;
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
  profiles: readonly AgentProfile[];
  wip: Record<string, number>;
  onSaveWip: (limits: Record<string, number>) => void;
  stats: KanbanStatsResponse | null;
  loading: boolean;
  archiveOpen: boolean;
  onToggleArchive: () => void;
  onNewTask: () => void;
  onReload: () => void;
  t: TFn;
}

const MODES: readonly { id: ViewMode; labelKey: string; fallback: string; icon: typeof Blocks }[] = [
  { id: "board", labelKey: "view.operations.mode_board", fallback: "Board", icon: Blocks },
  { id: "gantt", labelKey: "view.operations.mode_gantt", fallback: "Gantt", icon: GanttChartSquare },
  { id: "graph", labelKey: "view.operations.mode_graph", fallback: "Graph", icon: BarChart3 },
  { id: "scrum", labelKey: "view.operations.mode_scrum", fallback: "Scrum", icon: Repeat },
] as const;

/** Werkzeugleiste: Suche, Filter, Sortierung, Modus, WIP-Limits. */
export function KanbanToolbar({
  filters,
  onFiltersChange,
  mode,
  onModeChange,
  profiles,
  wip,
  onSaveWip,
  stats,
  loading,
  archiveOpen,
  onToggleArchive,
  onNewTask,
  onReload,
  t,
}: KanbanToolbarProps) {
  const [wipOpen, setWipOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [studioOpen, setStudioOpen] = useState(false);

  const openWip = () => {
    const next: Record<string, number> = {};
    for (const column of COLUMNS) next[column.id] = wipFor(wip, column.id);
    setDraft(next);
    setWipOpen(true);
  };

  const patch = (partial: Partial<KanbanFilters>) => onFiltersChange({ ...filters, ...partial });

  const activeFilters =
    (filters.assignee ? 1 : 0) + (filters.priority ? 1 : 0) + (filters.query.trim() ? 1 : 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onNewTask}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t("view.operations.action_new_task", "Neue Aufgabe")}</span>
        </button>

        <button
          type="button"
          onClick={() => setStudioOpen(true)}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 text-xs font-semibold text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-danger)]"
          title="Persistentes 3-Spur VoiceOver-Studio (Mini-DAW) öffnen"
        >
          <Mic className="w-3.5 h-3.5" />
          <span>VoiceOver-Studio</span>
        </button>

        <VoiceOverStudioModal
          open={studioOpen}
          sessionId="standalone-studio"
          title="VoiceOver-Studio (Freie Session)"
          onClose={() => setStudioOpen(false)}
        />

        <div className="relative min-w-[12rem] flex-1 max-w-xs">
          <Input
            value={filters.query}
            onChange={(event) => patch({ query: event.target.value })}
            placeholder={t("view.operations.ph_search", "Suchen… (Titel, Text, ID)")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            className="h-8 text-xs"
            aria-label={t("view.operations.ph_search", "Suchen… (Titel, Text, ID)")}
          />
          {filters.query && (
            <button
              type="button"
              onClick={() => patch({ query: "" })}
              aria-label={t("view.operations.action_clear_search", "Suche leeren")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <Select
          value={filters.assignee}
          onChange={(event) => patch({ assignee: event.target.value })}
          title={t("ui.operations_kanban.assign_agent", "Agent zuweisen")}
          aria-label={t("view.operations.opt_all_agents", "Alle Agenten")}
          className="h-8 w-[10.5rem] text-xs"
        >
          <option value="">{t("view.operations.opt_all_agents", "Alle Agenten")}</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.name || profile.id}
            </option>
          ))}
        </Select>

        <Select
          value={filters.priority}
          onChange={(event) => patch({ priority: event.target.value })}
          title={t("view.operations.title_filter_prio", "Priorität filtern")}
          aria-label={t("view.operations.opt_all_priorities", "Alle Prioritäten")}
          className="h-8 w-[9.5rem] text-xs"
        >
          <option value="">{t("view.operations.opt_all_priorities", "Alle Prioritäten")}</option>
          {PRIORITY_OPTIONS.map((option) => (
            <option key={option.id} value={option.id}>
              {t(option.labelKey, option.fallback)}
            </option>
          ))}
        </Select>

        <Select
          value={filters.sort}
          onChange={(event) => patch({ sort: event.target.value as SortMode })}
          title={t("view.operations.title_sort", "Sortierung in den Spalten")}
          aria-label={t("view.operations.title_sort", "Sortierung in den Spalten")}
          className="h-8 w-[9.5rem] text-xs"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.id} value={option.id}>
              {t(option.labelKey, option.fallback)}
            </option>
          ))}
        </Select>

        {activeFilters > 0 && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onFiltersChange({ query: "", assignee: "", priority: "", sort: filters.sort })}
            title={t("view.operations.action_reset_filters", "Filter zurücksetzen")}
          >
            <X className="w-3 h-3" />
            {activeFilters}
          </Button>
        )}

        <div className="ml-auto flex items-center gap-1">
          <div
            role="group"
            aria-label={t("view.operations.title_mode", "Ansicht")}
            className="flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5"
          >
            {MODES.map((entry) => {
              const Icon = entry.icon;
              const active = mode === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onModeChange(entry.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
                    active
                      ? "bg-[var(--ds-accent)] text-white shadow-xs"
                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]",
                  )}
                >
                  <Icon className="w-3 h-3" />
                  {t(entry.labelKey, entry.fallback)}
                </button>
              );
            })}
          </div>

          <Button
            variant={archiveOpen ? "primary" : "ghost"}
            size="xs"
            onClick={onToggleArchive}
            aria-pressed={archiveOpen}
            title={t("view.operations.archive_title", "Archivierte Tasks")}
          >
            {t("view.operations.action_archive", "Archiv")}
            {typeof stats?.archived_total === "number" && stats.archived_total > 0 && (
              <span className="font-mono font-sans! text-xs opacity-70">{stats.archived_total}</span>
            )}
          </Button>

          <Button variant="secondary" size="xs" onClick={openWip} title={t("view.operations.title_wip", "WIP-Limit je Spalte (0 = aufheben)")}>
            <SlidersHorizontal className="w-3 h-3" />
            {t("view.operations.label_wip", "WIP")}
          </Button>

          <Button variant="secondary" size="xs" onClick={onReload} disabled={loading} title={t("view.operations.title_refresh", "Aktualisieren")}>
            <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {wipOpen && (
        <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-elevated)] p-2">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {t("view.operations.title_wip", "WIP-Limit je Spalte (0 = aufheben)")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {COLUMNS.map((column) => (
              <label key={column.id} className="flex flex-col gap-0.5">
                <span className="text-xs text-[var(--text-muted)]">
                  {t(column.labelKey, column.labelFallback)}
                </span>
                <Input
                  type="number"
                  min={0}
                  max={99}
                  value={String(draft[column.id] ?? 0)}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, [column.id]: normalizeWip(event.target.value) }))
                  }
                  className="h-7 text-xs"
                  aria-label={t(column.labelKey, column.labelFallback)}
                />
              </label>
            ))}
          </div>
          <div className="flex items-center justify-end gap-1">
            <Button variant="ghost" size="xs" onClick={() => setWipOpen(false)}>
              {t("view.operations.action_cancel", "Abbrechen")}
            </Button>
            <Button
              variant="primary"
              size="xs"
              title={t("view.operations.title_wip_save", "WIP-Limit speichern")}
              onClick={() => {
                onSaveWip(draft);
                setWipOpen(false);
              }}
            >
              {t("ui.operations_kanban.save", "Speichern")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
