import { useState } from "react";
import { BarChart3, Blocks, GanttChartSquare, Plus, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile, KanbanStatsResponse } from "@/lib/api";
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
    <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-[13rem] flex-1">
          <Input
            value={filters.query}
            onChange={(event) => patch({ query: event.target.value })}
            placeholder={t("view.operations.ph_search", "Suchen… (Titel, Text, ID)")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            className="h-8 text-[11px]"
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
          className="h-8 w-[10.5rem] text-[11px]"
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
          className="h-8 w-[9.5rem] text-[11px]"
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
          className="h-8 w-[9.5rem] text-[11px]"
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
                    "flex items-center gap-1 rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[10.5px] font-semibold transition-colors cursor-pointer",
                    "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
                    active
                      ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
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
              <span className="font-mono text-[9.5px] opacity-70">{stats.archived_total}</span>
            )}
          </Button>

          <Button variant="secondary" size="xs" onClick={openWip} title={t("view.operations.title_wip", "WIP-Limit je Spalte (0 = aufheben)")}>
            <SlidersHorizontal className="w-3 h-3" />
            {t("view.operations.label_wip", "WIP")}
          </Button>

          <Button variant="secondary" size="xs" onClick={onReload} disabled={loading} title={t("view.operations.title_refresh", "Aktualisieren")}>
            <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
          </Button>

          <Button variant="primary" size="xs" onClick={onNewTask}>
            <Plus className="w-3 h-3" />
            {t("view.operations.action_new_task", "Neue Aufgabe")}
          </Button>
        </div>
      </div>

      {stats && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-1.5">
          <Badge tone="neutral" className="text-[9.5px]">
            {t("ui.operations_kanban.tasks", "Aufgaben")}: <span className="ml-1 font-mono">{stats.active_total ?? 0}</span>
          </Badge>
          <Badge tone="danger" className="text-[9.5px]">
            {t("view.operations.opt_col_blocked", "Blockiert")}: <span className="ml-1 font-mono">{stats.blocked ?? 0}</span>
          </Badge>
          <Badge tone="success" className="text-[9.5px]">
            {t("ui.operations_kanban.done_last_7d", "Erledigt in den letzten 7 Tagen")}:{" "}
            <span className="ml-1 font-mono">{stats.done_7d ?? 0}</span>
          </Badge>
          <Badge tone="info" className="text-[9.5px]">
            {t("ui.operations_kanban.avg_cycle_time", "Ø Durchlaufzeit (Start → Ende)")}:{" "}
            <span className="ml-1 font-mono">
              {stats.avg_cycle_hours == null ? "—" : `${stats.avg_cycle_hours} h`}
            </span>
          </Badge>
          <Badge tone="neutral" className="text-[9.5px]">
            {t("ui.operations_kanban.created_at", "Erstellt am")} 7d:{" "}
            <span className="ml-1 font-mono">{stats.created_7d ?? 0}</span>
          </Badge>
        </div>
      )}

      {wipOpen && (
        <div className="flex flex-col gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-elevated)] p-2">
          <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
            {t("view.operations.title_wip", "WIP-Limit je Spalte (0 = aufheben)")}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {COLUMNS.map((column) => (
              <label key={column.id} className="flex flex-col gap-0.5">
                <span className="text-[9.5px] text-[var(--text-muted)]">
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
                  className="h-7 text-[11px]"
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
