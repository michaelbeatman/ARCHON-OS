import { useEffect, useRef, useState } from "react";
import { Mic, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Button, Input, Tabs } from "@/components/ui";
import type { AgentProfile, KanbanStatsResponse } from "@/lib/api";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { VoiceOverStudioModal } from "@/views/operations/VoiceOverStudioModal";
import {
  COLUMNS,
  EMPTY_FILTERS,
  PRIORITY_OPTIONS,
  SORT_OPTIONS,
  type KanbanFilters,
  type SortMode,
  type TFn,
} from "@/views/operations/shared";
import { normalizeWip, wipFor } from "@/views/operations/format";
import type { ViewMode } from "@/views/operations/useKanban";

export interface ProjectOption {
  id: string;
  /** Kurzer Stand, z. B. „3 von 5, 1 wartet“. */
  state: string;
}

export interface KanbanToolbarProps {
  filters: KanbanFilters;
  onFiltersChange: (next: KanbanFilters) => void;
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
  profiles: readonly AgentProfile[];
  projects: readonly ProjectOption[];
  stepCount: number;
  wip: Record<string, number>;
  onSaveWip: (limits: Record<string, number>) => void;
  stats: KanbanStatsResponse | null;
  archiveOpen: boolean;
  onToggleArchive: () => void;
  onNewTask: () => void;
  t: TFn;
}

const LIMIT_COLUMNS = COLUMNS.filter((column) => column.id !== "backlog");

function countFilters(filters: KanbanFilters): number {
  return [filters.assignee, filters.priority, filters.project, filters.steps, filters.sort !== EMPTY_FILTERS.sort].filter(Boolean).length;
}

/** Eine Zeile: Neue Aufgabe, Suche, Filter, Ansicht, Archiv. Alles Seltene liegt im Filtermenü. */
export function KanbanToolbar(props: KanbanToolbarProps) {
  const { filters, onFiltersChange, mode, onModeChange, stats, archiveOpen, onToggleArchive, onNewTask, t } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const active = countFilters(filters);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="primary" onClick={onNewTask}>
        <Plus className="h-4 w-4" />
        <span>{t("view.operations.action_new_task", "Neue Aufgabe")}</span>
      </Button>

      <div className="relative min-w-[12rem] max-w-xs flex-1">
        <Input
          value={filters.query}
          onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
          placeholder="Aufgaben suchen"
          leadingIcon={<Search className="h-3.5 w-3.5" />}
          aria-label="Aufgaben suchen"
        />
        {filters.query ? (
          <button
            type="button"
            onClick={() => onFiltersChange({ ...filters, query: "" })}
            aria-label={t("view.operations.action_clear_search", "Suche leeren")}
            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-0.5 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      <div ref={menuRef} className="relative">
        <Button onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen}>
          <SlidersHorizontal className="h-4 w-4" />
          <span>Filter</span>
          {active ? <span className="text-[var(--ds-text-muted)]">{active}</span> : null}
        </Button>
        {menuOpen ? <FilterMenu {...props} onOpenStudio={() => setStudioOpen(true)} onDone={() => setMenuOpen(false)} /> : null}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Tabs<ViewMode>
          aria-label={t("view.operations.title_mode", "Ansicht")}
          items={[
            { id: "board", label: "Board" },
            { id: "gantt", label: "Gantt" },
            { id: "graph", label: "Graph" },
            { id: "scrum", label: "Scrum" },
          ]}
          value={mode}
          onChange={onModeChange}
        />
        <Button onClick={onToggleArchive} aria-pressed={archiveOpen}>
          {t("view.operations.action_archive", "Archiv")}
          {stats?.archived_total ? <span className="text-[var(--ds-text-muted)]">{stats.archived_total}</span> : null}
        </Button>
      </div>

      <VoiceOverStudioModal
        open={studioOpen}
        sessionId="standalone-studio"
        title="VoiceOver-Studio (Freie Session)"
        onClose={() => setStudioOpen(false)}
      />
    </div>
  );
}

function FilterMenu({
  filters,
  onFiltersChange,
  profiles,
  projects,
  stepCount,
  wip,
  onSaveWip,
  onOpenStudio,
  onDone,
  t,
}: KanbanToolbarProps & { onOpenStudio: () => void; onDone: () => void }) {
  const [draft, setDraft] = useState<Record<string, number>>(() =>
    Object.fromEntries(LIMIT_COLUMNS.map((column) => [column.id, wipFor(wip, column.id)])),
  );
  const patch = (partial: Partial<KanbanFilters>) => onFiltersChange({ ...filters, ...partial });
  const changed = LIMIT_COLUMNS.some((column) => (draft[column.id] ?? 0) !== wipFor(wip, column.id));

  return (
    <div className="absolute left-0 top-full z-30 mt-1.5 flex w-[360px] max-w-[90vw] flex-col gap-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 shadow-lg">
      <TaskField label="Agent" htmlFor="kanban-filter-agent">
        <select id="kanban-filter-agent" value={filters.assignee} onChange={(e) => patch({ assignee: e.target.value })} className={FIELD_CLASS}>
          <option value="">{t("view.operations.opt_all_agents", "Alle Agenten")}</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.person_name || profile.name || profile.id}
            </option>
          ))}
        </select>
      </TaskField>
      <div className="grid grid-cols-2 gap-3">
        <TaskField label="Priorität" htmlFor="kanban-filter-prio">
          <select id="kanban-filter-prio" value={filters.priority} onChange={(e) => patch({ priority: e.target.value })} className={FIELD_CLASS}>
            <option value="">Alle</option>
            {PRIORITY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </TaskField>
        <TaskField label="Reihenfolge" htmlFor="kanban-filter-sort">
          <select id="kanban-filter-sort" value={filters.sort} onChange={(e) => patch({ sort: e.target.value as SortMode })} className={FIELD_CLASS}>
            {SORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.labelKey, option.fallback)}
              </option>
            ))}
          </select>
        </TaskField>
      </div>
      {projects.length ? (
        <TaskField label="Projekt" htmlFor="kanban-filter-project">
          <select id="kanban-filter-project" value={filters.project} onChange={(e) => patch({ project: e.target.value })} className={FIELD_CLASS}>
            <option value="">Alle Projekte</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.id} ({project.state})
              </option>
            ))}
          </select>
        </TaskField>
      ) : null}
      {stepCount ? (
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" checked={filters.steps} onChange={(e) => patch({ steps: e.target.checked })} />
          Technische Schritte zeigen ({stepCount})
        </label>
      ) : null}

      <TaskField label="Höchstzahl je Spalte" hint="0 heißt ohne Grenze">
        <div className="grid grid-cols-5 gap-1.5">
          {LIMIT_COLUMNS.map((column) => (
            <label key={column.id} className="min-w-0">
              <span className="mb-0.5 block truncate text-[11px] text-[var(--ds-text-muted)]" title={t(column.labelKey, column.labelFallback)}>
                {t(column.labelKey, column.labelFallback)}
              </span>
              <input
                type="number"
                min={0}
                max={99}
                value={String(draft[column.id] ?? 0)}
                onChange={(e) => setDraft((prev) => ({ ...prev, [column.id]: normalizeWip(e.target.value) }))}
                className={`${FIELD_CLASS} px-1.5!`}
              />
            </label>
          ))}
        </div>
      </TaskField>
      {changed ? (
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            onSaveWip(draft);
            onDone();
          }}
        >
          Höchstzahl speichern
        </Button>
      ) : null}

      <div className="flex items-center justify-between border-t border-[var(--ds-border)] pt-3">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onDone();
            onOpenStudio();
          }}
        >
          <Mic className="h-3.5 w-3.5" />
          VoiceOver-Studio
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onFiltersChange({ ...EMPTY_FILTERS, query: filters.query })}>
          {t("view.operations.action_reset_filters", "Filter zurücksetzen")}
        </Button>
      </div>
    </div>
  );
}
