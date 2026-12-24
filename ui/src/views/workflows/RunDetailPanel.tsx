/* Tab 2 — run detail (node status, timestamps, error details) and the checkpoint
 * portal panel.
 *
 * `get_workflow_run` returns `nodes` keyed by node id, each with `status`,
 * `fingerprint`, `output` and `updated_at`. The DAG definition is in
 * `run.dag` — it is used for titles and dependency order, because the node map
 * carries no title. Errors are surfaced from `output.error` / `output.status`
 * instead of being summarised away: the runner stores the reason there.
 */

import { useMemo } from "react";
import { AlertOctagon, ArrowLeft, ListChecks, RotateCcw } from "lucide-react";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui";
import {
  ErrorBanner,
  IdChip,
  LoadingBlock,
  Panel,
  StatusPill,
  formatTimestamp,
} from "./WorkflowsKit";
import type { WorkflowCheckpoint, WorkflowNodeState, WorkflowRun } from "./contracts";
import type { WfError } from "./errors";

/* -------------------------------------------------------------------------- *
 * Helpers
 * -------------------------------------------------------------------------- */

interface NodeRow {
  id: string;
  title: string;
  type: string;
  status?: string;
  updatedAt?: string;
  error?: string;
  /** Compact, one-line rendering of the node output. */
  outputPreview?: string;
}

/** Keeps the node output readable without dumping a whole JSON blob into the row. */
function preview(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value.length > 220 ? `${value.slice(0, 220)}…` : value;
  if (typeof value !== "object") return String(value);
  const obj = value as Record<string, unknown>;
  const preferred = ["summary", "result", "message", "text", "error", "reason"];
  for (const key of preferred) {
    const hit = obj[key];
    if (typeof hit === "string" && hit.trim()) {
      return hit.length > 220 ? `${hit.slice(0, 220)}…` : hit;
    }
  }
  try {
    const json = JSON.stringify(value);
    return json.length > 220 ? `${json.slice(0, 220)}…` : json;
  } catch {
    return undefined;
  }
}

function nodeError(state: WorkflowNodeState | undefined): string | undefined {
  if (!state?.output) return undefined;
  const out = state.output as Record<string, unknown>;
  for (const key of ["error", "reason", "error_message"]) {
    const hit = out[key];
    if (typeof hit === "string" && hit.trim()) return hit.trim();
  }
  if (out.status === "error") return "Knoten meldet Status „error“ ohne Fehlertext.";
  return undefined;
}

/** Merges the DAG node list with the persisted node states. */
function buildRows(run: WorkflowRun): NodeRow[] {
  const declared = run.dag?.nodes ?? [];
  const states = run.nodes ?? {};
  const rows: NodeRow[] = declared.map((node, idx) => {
    const id = String(node.id ?? `node_${idx + 1}`);
    const state = states[id];
    return {
      id,
      title: String(node.title ?? id),
      type: String(node.type ?? "agent"),
      status: state?.status,
      updatedAt: state?.updated_at,
      error: nodeError(state),
      outputPreview: preview(state?.output),
    };
  });
  // States without a matching DAG node still matter — the run row was persisted
  // after the DAG changed. Append them instead of hiding them.
  const known = new Set(rows.map((r) => r.id));
  for (const [id, state] of Object.entries(states)) {
    if (known.has(id)) continue;
    rows.push({
      id,
      title: id,
      type: "—",
      status: state.status,
      updatedAt: state.updated_at,
      error: nodeError(state),
      outputPreview: preview(state.output),
    });
  }
  return rows;
}

function countByStatus(rows: NodeRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const key = (row.status ?? "offen").toLowerCase();
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

/* -------------------------------------------------------------------------- *
 * Run detail
 * -------------------------------------------------------------------------- */

export function RunDetailPanel({
  run,
  isLoading,
  error,
  busyKey,
  lang,
  onBack,
  onResume,
}: {
  run: WorkflowRun | null;
  isLoading: boolean;
  error: WfError | null;
  busyKey: string | null;
  lang: string;
  onBack: () => void;
  onResume: (runId: string, mode: "run" | "suspended") => void;
}) {
  const rows = useMemo(() => (run ? buildRows(run) : []), [run]);
  const counts = useMemo(() => countByStatus(rows), [rows]);
  const errored = rows.filter((row) => Boolean(row.error));

  const header = (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft className="w-3.5 h-3.5" />
        Zurück zur Liste
      </Button>
      {run && (
        <>
          <StatusPill status={run.status} />
          <IdChip value={run.run_id} />
        </>
      )}
    </div>
  );

  if (isLoading && !run) {
    return (
      <div className="space-y-3">
        {header}
        <LoadingBlock label="Lade Run-Details…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        {header}
        <ErrorBanner error={error} />
      </div>
    );
  }

  if (!run) {
    return (
      <div className="space-y-3">
        {header}
        <EmptyState title="Kein Run geladen" description="Wähle einen Lauf aus der Liste." />
      </div>
    );
  }

  const status = (run.status ?? "").toLowerCase();
  const canResume = status === "paused" || status === "running";
  const canResumeSuspended = status === "suspended";

  return (
    <div className="space-y-3">
      {header}

      <Card className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[var(--text-secondary)]">
          <span>
            <span className="font-mono font-sans! text-xs uppercase tracking-wider text-[var(--text-muted)]">Workflow </span>
            {run.workflow_id || "—"}
          </span>
          <span>
            <span className="font-mono font-sans! text-xs uppercase tracking-wider text-[var(--text-muted)]">Angelegt </span>
            {formatTimestamp(run.created_at, lang)}
          </span>
          <span>
            <span className="font-mono font-sans! text-xs uppercase tracking-wider text-[var(--text-muted)]">Aktualisiert </span>
            {formatTimestamp(run.updated_at, lang)}
          </span>
          <span>
            <span className="font-mono font-sans! text-xs uppercase tracking-wider text-[var(--text-muted)]">Kosten </span>
            ${(run.total_cost_usd ?? 0).toFixed(4)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(counts).map(([key, value]) => (
            <Badge key={key} tone={key === "completed" ? "success" : key === "failed" ? "danger" : "neutral"}>
              {key}: {value}
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {canResume && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busyKey === `run:${run.run_id}`}
              onClick={() => onResume(run.run_id, "run")}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Resume einplanen
            </Button>
          )}
          {canResumeSuspended && (
            <Button
              variant="primary"
              size="sm"
              disabled={busyKey === `suspended:${run.run_id}`}
              onClick={() => onResume(run.run_id, "suspended")}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Aus Checkpoints fortsetzen
            </Button>
          )}
          {!canResume && !canResumeSuspended && (
            <p className="text-xs text-[var(--text-muted)]">
              Kein Resume möglich: nur <code className="font-mono font-sans!">paused</code>,{" "}
              <code className="font-mono font-sans!">running</code> oder <code className="font-mono font-sans!">suspended</code> lassen sich
              fortsetzen.
            </p>
          )}
        </div>
      </Card>

      {errored.length > 0 && (
        <Card className="space-y-1.5 border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-danger)]">
            <AlertOctagon className="w-3.5 h-3.5" />
            {errored.length} {errored.length === 1 ? "Knoten meldet" : "Knoten melden"} einen Fehler
          </p>
          <ul className="space-y-1">
            {errored.map((row) => (
              <li key={row.id} className="select-text text-xs leading-snug text-[var(--status-danger)]">
                <span className="font-mono font-sans!">{row.id}</span> — {row.error}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Panel title="Knoten" description={`${rows.length} Knoten im gespeicherten DAG`}>
        {rows.length === 0 ? (
          <p className="px-1 py-3 text-xs text-[var(--text-muted)]">
            Der Run hat keine gespeicherte DAG-Definition — ein Resume würde mit „keine DAG-Definition“ scheitern.
          </p>
        ) : (
          <ol className="space-y-1.5">
            {rows.map((row) => (
              <li
                key={row.id}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={row.status} />
                  <span className="text-xs font-medium text-[var(--text-primary)]">{row.title}</span>
                  <Badge tone="info">{row.type}</Badge>
                  <IdChip value={row.id} />
                  <span className="ml-auto text-xs font-mono font-sans! text-[var(--text-muted)]">
                    {formatTimestamp(row.updatedAt, lang)}
                  </span>
                </div>
                {row.error && (
                  <p className="mt-1 select-text break-words text-xs leading-snug text-[var(--status-danger)]">
                    {row.error}
                  </p>
                )}
                {!row.error && row.outputPreview && (
                  <p className="mt-1 select-text break-words font-mono font-sans! text-xs leading-snug text-[var(--text-secondary)]">
                    {row.outputPreview}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Checkpoints
 * -------------------------------------------------------------------------- */

export function CheckpointPanel({
  checkpoints,
  isLoading,
  error,
  busyKey,
  lang,
  onReload,
  onResume,
}: {
  checkpoints: WorkflowCheckpoint[];
  isLoading: boolean;
  error: WfError | null;
  busyKey: string | null;
  lang: string;
  onReload: () => void;
  onResume: (checkpointId: string) => void;
}) {
  return (
    <Panel
      title="Checkpoints"
      description="Atomare Workflow-Snapshots. „Reaktivieren“ setzt nur das Status-Flag auf resumed — für die echte Fortsetzung ist der SUSPENDED-Resume am Run zuständig."
      actions={
        <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
          Neu laden
        </Button>
      }
    >
      {error && <ErrorBanner error={error} />}
      {isLoading && checkpoints.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {!isLoading && checkpoints.length === 0 && !error && (
        <p className="px-1 py-3 text-xs text-[var(--text-muted)]">
          Keine Checkpoints gespeichert. Sie entstehen, wenn ein Agent einen Langzeitprozess unterbricht.
        </p>
      )}
      <ul className="space-y-1.5">
        {checkpoints.map((cp) => {
          const busy = busyKey === `cp:${cp.checkpoint_id}`;
          const done = cp.current_step ?? 0;
          const total = cp.total_steps ?? 0;
          return (
            <li
              key={cp.checkpoint_id}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={cp.status} />
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {cp.workflow_id || "ohne Workflow"}
                </span>
                <Badge tone="neutral">
                  Schritt {done}/{total || "?"}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  className="ml-auto"
                  disabled={busy}
                  onClick={() => onResume(cp.checkpoint_id)}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  {busy ? "…" : "Reaktivieren"}
                </Button>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs font-mono font-sans! text-[var(--text-muted)]">
                <span className="break-all">{cp.checkpoint_id}</span>
                {cp.agent_id && <span>Agent: {cp.agent_id}</span>}
                <span>{formatTimestamp(cp.updated_at ?? cp.created_at, lang)}</span>
              </div>
              {cp.pause_reason && (
                <p className="mt-1 text-xs leading-snug text-[var(--status-warning)]">
                  Pausiert: {cp.pause_reason}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
