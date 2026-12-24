import { useMemo } from "react";
import { ArrowRight, GitBranch, Network } from "lucide-react";
import { Badge, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanGanttItem, KanbanGanttResponse, KanbanGraphResponse } from "@/lib/api";
import { GanttBar } from "@/views/operations/GanttBar";
import {
  STATUS_BADGES,
  columnForStatus,
  normalizePriority,
  priorityShort,
  priorityTone,
  type TFn,
} from "@/views/operations/shared";
import {
  formatRelative,
  truncate,
} from "@/views/operations/format";

const COLUMN_TONE: Record<string, string> = {
  backlog: "bg-[var(--border-strong)]",
  todo: "bg-[var(--status-info)]",
  in_progress: "bg-[var(--accent-primary)]",
  review: "bg-[var(--status-warning)]",
  blocked: "bg-[var(--status-danger)]",
  done: "bg-[var(--status-success)]",
};

function timeMs(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const ms = Date.parse(raw.includes("T") ? raw : raw.replace(" ", "T"));
  return Number.isFinite(ms) ? ms : null;
}

export interface GanttPanelProps {
  data: KanbanGanttResponse | undefined;
  loading: boolean;
  t: TFn;
  onOpen: (taskId: string) => void;
}

/**
 * Gantt als reine Tabelle mit Balken — kein absolute-positioniertes Layout
 * mit Inline-Styles. Der Balken ist ein `<progress>`-Ersatz aus zwei
 * Spalten-Anteilen: Position ueber leeres Vorfeld (`flex-1`), Laenge ueber
 * einen zweiten Flex-Anteil. Dadurch bleibt alles token-basiert.
 */
export function GanttPanel({ data, loading, t, onOpen }: GanttPanelProps) {
  const items = Array.isArray(data?.items) ? data.items : [];

  const { origin, span } = useMemo(() => {
    const starts: number[] = [];
    const ends: number[] = [];
    for (const item of items) {
      const start = timeMs(item.start);
      const end = timeMs(item.end);
      if (start !== null) starts.push(start);
      if (end !== null) ends.push(end);
    }
    if (starts.length === 0 || ends.length === 0) return { origin: 0, span: 0 };
    const min = Math.min(...starts);
    const max = Math.max(...ends);
    return { origin: min, span: Math.max(1, max - min) };
  }, [items]);

  if (loading) {
    return (
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<GitBranch className="w-5 h-5" />}
        title={t("view.operations.gantt_empty", "Keine Zeitachse verfügbar")}
        description={t("view.operations.gantt_empty_hint", "Sobald Aufgaben Start- oder Fälligkeitsdaten haben, erscheinen hier Balken.")}
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)]">
      <table className="w-full min-w-[42rem] border-collapse text-xs">
        <thead>
          <tr className="border-b border-[var(--border-subtle)] text-left text-xs uppercase tracking-wide text-[var(--text-muted)]">
            <th className="px-2 py-1.5 font-semibold">{t("view.operations.field_title", "Titel")}</th>
            <th className="px-2 py-1.5 font-semibold">{t("ui.operations_kanban.assign_agent", "Agent")}</th>
            <th className="px-2 py-1.5 font-semibold">{t("view.operations.label_start", "Start")}</th>
            <th className="px-2 py-1.5 font-semibold">{t("ui.operations_kanban.due_label", "Fällig")}</th>
            <th className="px-2 py-1.5 text-right font-semibold">{t("view.operations.label_duration", "Dauer")}</th>
            <th className="w-[38%] px-2 py-1.5 font-semibold">{t("view.operations.label_timeline", "Zeitachse")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item: KanbanGanttItem) => {
            const id = String(item.id ?? "");
            const startMs = timeMs(item.start);
            const endMs = timeMs(item.end);
            const column = columnForStatus(item.status);
            const priority = normalizePriority(item.priority);
            const duration = typeof item.duration_hours === "number" ? item.duration_hours : null;

            let leftPct = 0;
            let widthPct = 4;
            if (startMs !== null && endMs !== null && span > 0) {
              leftPct = Math.max(0, Math.min(100, ((startMs - origin) / span) * 100));
              widthPct = Math.max(2, Math.min(100 - leftPct, ((endMs - startMs) / span) * 100));
            }

            const badge = STATUS_BADGES[String(item.status ?? "").toLowerCase()];

            return (
              <tr
                key={id}
                onClick={() => id && onOpen(id)}
                className="cursor-pointer border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--surface-subtle)]"
              >
                <td className="max-w-[16rem] px-2 py-1">
                  <div className="flex items-center gap-1">
                    <Badge tone={priorityTone(priority)} className="text-xs font-mono font-sans!">
                      {priorityShort(priority)}
                    </Badge>
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {truncate(String(item.title ?? id), 52)}
                    </span>
                    {!item.has_explicit_dates && (
                      <span className="shrink-0 text-xs italic text-[var(--text-muted)]">
                        {t("view.operations.gantt_estimated", "geschätzt")}
                      </span>
                    )}
                  </div>
                </td>
                <td className="max-w-[9rem] truncate px-2 py-1 text-[var(--text-secondary)]">
                  {truncate(String(item.assignee ?? "—"), 24)}
                </td>
                <td className="whitespace-nowrap px-2 py-1 font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {formatRelative(item.start)}
                </td>
                <td className="whitespace-nowrap px-2 py-1 font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {formatRelative(item.end)}
                </td>
                <td className="whitespace-nowrap px-2 py-1 text-right font-mono font-sans! text-xs text-[var(--text-secondary)]">
                  {duration === null ? "—" : `${duration} h`}
                </td>
                <td className="px-2 py-1">
                  <div className="gantt-track">
                    <GanttBar
                      start={leftPct}
                      width={widthPct}
                      column={column}
                      label={`${leftPct.toFixed(0)}% → ${(leftPct + widthPct).toFixed(0)}%`}
                    />
                  </div>
                  {badge && (
                    <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">
                      {t(badge.key, badge.fallback)}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export interface GraphPanelProps {
  data: KanbanGraphResponse | undefined;
  loading: boolean;
  t: TFn;
  onOpen: (taskId: string) => void;
}

/**
 * Abhaengigkeitsgraph als geschichtete Liste (Layer-weise). Bewusst kein
 * SVG-Canvas: die Liste bleibt lesbar, kopierbar und ohne absolute
 * Koordinaten — Kanten stehen als Pfeile am Knoten.
 */
export function GraphPanel({ data, loading, t, onOpen }: GraphPanelProps) {
  const nodes = Array.isArray(data?.nodes) ? data.nodes : [];

  const layers = useMemo(() => {
    const byLayer = new Map<number, typeof nodes>();
    for (const node of nodes) {
      const layer = typeof node.layer === "number" ? node.layer : 0;
      const bucket = byLayer.get(layer);
      if (bucket) bucket.push(node);
      else byLayer.set(layer, [node]);
    }
    return [...byLayer.entries()].sort((a, b) => a[0] - b[0]);
  }, [nodes]);

  if (loading) {
    return (
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (nodes.length === 0) {
    return (
      <EmptyState
        icon={<Network className="w-5 h-5" />}
        title={t("view.operations.graph_empty", "Keine Abhängigkeiten")}
        description={t("view.operations.graph_empty_hint", "Ketten entstehen, sobald Aufgaben von anderen abhängen.")}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {layers.map(([layer, layerNodes]) => (
        <section key={layer} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2">
          <header className="mb-1 flex items-center gap-1.5">
            <Badge tone="neutral" className="text-xs font-mono font-sans!">
              L{layer}
            </Badge>
            <span className="text-xs uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.operations.graph_layer", "Ebene")} {layer} · {layerNodes.length}
            </span>
          </header>
          <ul className="flex flex-col gap-1">
            {layerNodes.map((node) => {
              const id = String(node.id ?? "");
              const column = columnForStatus(node.status);
              const blockedBy = Array.isArray(node.blocked_by) ? node.blocked_by : [];
              const blocks = Array.isArray(node.blocks) ? node.blocks : [];
              return (
                <li
                  key={id}
                  onClick={() => id && onOpen(id)}
                  className="flex cursor-pointer flex-wrap items-center gap-1.5 rounded-[var(--radius-xs)] bg-[var(--surface-subtle)] px-1.5 py-1 text-xs hover:bg-[var(--surface-muted)]"
                >
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-[var(--radius-full)]", COLUMN_TONE[column] ?? COLUMN_TONE.todo)} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">
                    {truncate(String(node.title ?? id), 56)}
                  </span>
                  {blockedBy.length > 0 && (
                    <span className="flex items-center gap-0.5 text-xs text-[var(--status-warning)]">
                      {t("view.operations.graph_blocked_by", "wartet auf")}
                      <span className="font-mono font-sans!">{blockedBy.length}</span>
                    </span>
                  )}
                  {blocks.length > 0 && (
                    <span className="flex items-center gap-0.5 text-xs text-[var(--status-info)]">
                      <ArrowRight className="w-2.5 h-2.5" />
                      <span className="font-mono font-sans!">{blocks.length}</span>
                    </span>
                  )}
                  <span className="truncate text-xs text-[var(--text-muted)]">
                    {truncate(String(node.assignee ?? "—"), 18)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
