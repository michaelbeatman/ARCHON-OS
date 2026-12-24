/* Tab 2 — the run list.
 *
 * Rows come from `list_workflow_runs` (flat, no node map) and are ordered by
 * `updated_at DESC` server-side, so the list needs no client sorting beyond
 * the status filter. Resume is offered only where the backend would accept it,
 * but the decision stays a server decision — a stale row still shows the real
 * answer (`already_terminal`, `resume_blocked`, …).
 */

import { useMemo, useState } from "react";
import { Activity, RotateCcw, Search } from "lucide-react";
import { Badge, Button, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { ErrorBanner, IdChip, Panel, StatusPill, formatTimestamp, relativeAge } from "./WorkflowsKit";
import type { WorkflowRunSummary } from "./contracts";
import type { WfError } from "./errors";

export interface RunListPanelProps {
  runs: WorkflowRunSummary[];
  isLoading: boolean;
  error: WfError | null;
  busyKey: string | null;
  onReload: () => void;
  onOpen: (runId: string) => void;
  onResume: (runId: string) => void;
  lang: string;
}

const STATUS_FILTERS = [
  { value: "all", label: "Alle Status" },
  { value: "running", label: "running" },
  { value: "paused", label: "paused" },
  { value: "suspended", label: "suspended" },
  { value: "completed", label: "completed" },
  { value: "failed", label: "failed" },
  { value: "cancelled", label: "cancelled" },
  { value: "blocked", label: "blocked" },
] as const;

/** `resume` (paused/running) vs `resume-suspended` (suspended) — the runner's own rule. */
function resumeMode(status?: string): "run" | "suspended" | null {
  const value = (status ?? "").toLowerCase();
  if (value === "paused" || value === "running") return "run";
  if (value === "suspended") return "suspended";
  return null;
}

function costLabel(value?: number): string | null {
  if (value === undefined || value === null) return null;
  if (value === 0) return null;
  return `$${value.toFixed(4)}`;
}

export function RunListPanel({
  runs,
  isLoading,
  error,
  busyKey,
  onReload,
  onOpen,
  onResume,
  lang,
}: RunListPanelProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");
  const now = Date.now();

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return runs.filter((run) => {
      if (status !== "all" && (run.status ?? "").toLowerCase() !== status) return false;
      if (!needle) return true;
      return `${run.run_id} ${run.workflow_id ?? ""}`.toLowerCase().includes(needle);
    });
  }, [runs, search, status]);

  return (
    <Panel
      title="Runs"
      description="Neueste Läufe zuerst (max. 50). Status und Kosten stammen aus workflow_runs; die Knoten-Details öffnen sich per Klick."
      actions={
        <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
          Neu laden
        </Button>
      }
    >
      {error && <ErrorBanner error={error} />}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Run-ID oder Workflow-ID…"
          leadingIcon={<Search className="w-3.5 h-3.5" />}
          className="max-w-xs"
          aria-label="Runs durchsuchen"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filtern">
          {STATUS_FILTERS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        <span className="ml-auto text-xs font-mono font-sans! text-[var(--text-muted)]">
          {filtered.length} / {runs.length}
        </span>
      </div>

      {isLoading && runs.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!isLoading && runs.length === 0 && !error && (
        <EmptyState
          icon={<Activity className="w-5 h-5" />}
          title="Noch keine Runs"
          description="Starte eine Vorlage oder einen Ad-hoc-DAG — der Lauf erscheint hier mit Statusverlauf."
        />
      )}

      {!isLoading && runs.length > 0 && filtered.length === 0 && (
        <p className="px-1 py-3 text-xs text-[var(--text-muted)]">
          Kein Run passt zum aktuellen Filter.
        </p>
      )}

      <ul className="space-y-1.5">
        {filtered.map((run) => {
          const mode = resumeMode(run.status);
          const busy = busyKey === `run:${run.run_id}` || busyKey === `suspended:${run.run_id}`;
          const cost = costLabel(run.total_cost_usd);
          return (
            <li
              key={run.run_id}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={run.status} />
                <button
                  type="button"
                  onClick={() => onOpen(run.run_id)}
                  className="cursor-pointer text-left text-xs font-medium text-[var(--text-primary)] underline-offset-2 hover:underline"
                >
                  {run.workflow_id || "ohne Workflow-ID"}
                </button>
                <IdChip value={run.run_id} className="hidden sm:inline" />
                <span className="ml-auto flex items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)]">
                  <span title={formatTimestamp(run.updated_at, lang)}>{relativeAge(run.updated_at, lang, now)}</span>
                  {cost && <Badge tone="neutral">{cost}</Badge>}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                  angelegt {formatTimestamp(run.created_at, lang)}
                </span>
                <div className="ml-auto flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => onOpen(run.run_id)}>
                    Details
                  </Button>
                  {mode && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => onResume(run.run_id)}
                      title={
                        mode === "suspended"
                          ? "Über Checkpoints + Node-States fortschreiben (SUSPENDED → RUNNING)"
                          : "Resume in den Hintergrund einplanen (nicht blockierend)"
                      }
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {busy ? "…" : mode === "suspended" ? "Fortsetzen" : "Resume"}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="text-xs leading-snug text-[var(--text-muted)]">
        Hinweis: „Resume“ plant nur einen Hintergrund-Task ein. Ob der Lauf wirklich fortschreitet, zeigt erst ein
        erneutes Laden. Angehaltene Läufe (<code className="font-mono font-sans!">suspended</code>) brauchen „Fortsetzen“.
      </p>
    </Panel>
  );
}
