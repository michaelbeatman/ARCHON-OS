/* Tab 3 — event log with replay, and the event-bus policy table.
 *
 * The log is the audit trail of `workflow_events`: `matched_schedule_ids` and
 * `triggered_run_ids` show what an event actually caused, which is why they are
 * rendered next to the status instead of being folded into it. Replay is offered
 * for every row but the server may refuse it (`hitl_decision_missing`) — the
 * verdict banner reports that, the button stays enabled.
 */

import { useState } from "react";
import { Plus, Radio, RotateCcw, Send, ShieldCheck } from "lucide-react";
import { Badge, Button, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { Banner, ErrorBanner, IdChip, Panel, StatusPill, formatTimestamp } from "./WorkflowsKit";
import { EVENT_POLICY_VALUES, type EventPolicy, type WorkflowEvent } from "./contracts-schedule";
import type { WfError } from "./errors";
import type { DispatchVerdict } from "./useWorkflowSchedules";

export interface EventLogPanelProps {
  events: WorkflowEvent[];
  sources: string[];
  source: string;
  isLoading: boolean;
  error: WfError | null;
  isReplaying: string | null;
  verdict: DispatchVerdict | null;
  lang: string;
  onSourceChange: (source: string) => void;
  onReload: () => void;
  onReplay: (eventId: string) => void;
  onEmit: () => void;
  onDismissVerdict: () => void;
}

export function EventLogPanel({
  events,
  sources,
  source,
  isLoading,
  error,
  isReplaying,
  verdict,
  lang,
  onSourceChange,
  onReload,
  onReplay,
  onEmit,
  onDismissVerdict,
}: EventLogPanelProps) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Panel
      title="Event-Log"
      description="Die letzten 100 Zustellungen. „Zugestellt“ heißt: mindestens ein Run wurde gestartet — andere Status sind Protokolleinträge, keine Zustellungen."
      actions={
        <>
          <Select
            value={source}
            onChange={(e) => onSourceChange(e.target.value)}
            aria-label="Quelle filtern"
            className="w-auto"
          >
            <option value="all">Alle Quellen</option>
            {sources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </Select>
          <Button variant="primary" size="sm" onClick={onEmit}>
            <Send className="w-3.5 h-3.5" />
            Event senden
          </Button>
          <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
            Neu laden
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}
      {verdict && (
        <Banner
          tone={verdict.tone}
          title={`Status: ${verdict.status}`}
          message={verdict.message}
          onDismiss={onDismissVerdict}
        />
      )}

      {isLoading && events.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}

      {!isLoading && events.length === 0 && !error && (
        <EmptyState
          icon={<Radio className="w-5 h-5" />}
          title="Kein Event protokolliert"
          description="Der Event-Bus hat für diese Quelle noch nichts zugestellt."
        />
      )}

      <ul className="space-y-1.5">
        {events.map((ev) => {
          const busy = isReplaying === ev.id;
          const expanded = open === ev.id;
          const hasDetails =
            Boolean(ev.summary) ||
            (ev.triggered_run_ids && ev.triggered_run_ids.length > 0) ||
            (ev.matched_schedule_ids && ev.matched_schedule_ids.length > 0) ||
            Boolean(ev.payload && Object.keys(ev.payload).length > 0);
          return (
            <li
              key={ev.id}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={ev.status} />
                <Badge tone="info">{ev.source ?? "manual"}</Badge>
                <span className="text-[11.5px] font-medium text-[var(--text-primary)]">
                  {ev.title || ev.event_type || "ohne Titel"}
                </span>
                <span className="ml-auto flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    {formatTimestamp(ev.created_at, lang)}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => onReplay(ev.id)}
                    title="Event erneut zustellen (skip_dedup, gleiche correlation_id)"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {busy ? "…" : "Replay"}
                  </Button>
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                <IdChip value={ev.id} />
                {ev.event_type && <span>{ev.event_type}</span>}
                {ev.correlation_id && <span>corr: {ev.correlation_id}</span>}
                {ev.triggered_run_ids && ev.triggered_run_ids.length > 0 && (
                  <span className="text-[var(--status-success)]">{ev.triggered_run_ids.length} Runs</span>
                )}
                {ev.matched_schedule_ids && ev.matched_schedule_ids.length > 0 && (
                  <span>{ev.matched_schedule_ids.length} Zeitpläne</span>
                )}
                {ev.hitl_decision_id && <span>HITL: {ev.hitl_decision_id}</span>}
                {hasDetails && (
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : ev.id)}
                    className="cursor-pointer underline-offset-2 hover:underline"
                  >
                    {expanded ? "weniger" : "Details"}
                  </button>
                )}
              </div>
              {expanded && (
                <div className="mt-1.5 space-y-1 border-t border-[var(--border-subtle)] pt-1.5">
                  {ev.summary && (
                    <p className="select-text text-[10.5px] leading-snug text-[var(--text-secondary)]">{ev.summary}</p>
                  )}
                  {ev.triggered_run_ids && ev.triggered_run_ids.length > 0 && (
                    <p className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-muted)]">
                      Runs:
                      {ev.triggered_run_ids.map((id) => (
                        <IdChip key={id} value={id} />
                      ))}
                    </p>
                  )}
                  {ev.matched_schedule_ids && ev.matched_schedule_ids.length > 0 && (
                    <p className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-muted)]">
                      Zeitpläne:
                      {ev.matched_schedule_ids.map((id) => (
                        <IdChip key={id} value={id} />
                      ))}
                    </p>
                  )}
                  {ev.payload && Object.keys(ev.payload).length > 0 && (
                    <pre className="max-h-40 overflow-auto rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] p-2 font-mono text-[10px] leading-snug text-[var(--text-secondary)]">
                      {JSON.stringify(ev.payload, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* -------------------------------------------------------------------------- *
 * Policies
 * -------------------------------------------------------------------------- */

export interface PolicyPanelProps {
  policies: EventPolicy[];
  sources: string[];
  targets: string[];
  isLoading: boolean;
  error: WfError | null;
  isSaving: boolean;
  onReload: () => void;
  onSave: (payload: { source: string; target: string; policy: string; max_per_min: number; note?: string }) => void;
}

function policyTone(policy: string): "success" | "warning" | "danger" | "neutral" {
  if (policy === "allow") return "success";
  if (policy === "require_hitl") return "warning";
  if (policy === "deny") return "danger";
  return "neutral";
}

export function PolicyPanel({
  policies,
  sources,
  targets,
  isLoading,
  error,
  isSaving,
  onReload,
  onSave,
}: PolicyPanelProps) {
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [policy, setPolicy] = useState("allow");
  const [maxPerMin, setMaxPerMin] = useState("20");
  const [note, setNote] = useState("");

  const parsedMax = (() => {
    const num = Number(maxPerMin.trim() || "20");
    if (!Number.isInteger(num) || num < 0 || num > 100_000) {
      return { ok: false as const, error: "max_per_min muss eine ganze Zahl zwischen 0 und 100.000 sein." };
    }
    return { ok: true as const, value: num };
  })();

  return (
    <Panel
      title="Zustellregeln"
      description="Pro Quelle und Ziel: erlauben, nur mit HITL-Freigabe oder blockieren. Unbekannte Werte speichert der Server fail-closed als „deny“."
      actions={
        <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
          Neu laden
        </Button>
      }
    >
      {error && <ErrorBanner error={error} />}

      {isLoading && policies.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      )}

      {!isLoading && policies.length === 0 && !error && (
        <p className="px-1 py-2 text-[11px] text-[var(--text-muted)]">
          Keine Regeln konfiguriert — der Event-Bus nutzt dann die Default-Policy pro Quell-/Zielpaar.
        </p>
      )}

      {policies.length > 0 && (
        <ul className="space-y-1">
          {policies.map((rule) => (
            <li
              key={`${rule.source}:${rule.target}`}
              className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-1.5"
            >
              <Badge tone={policyTone(rule.policy)}>{rule.policy}</Badge>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                {rule.source || "*"} → {rule.target || "*"}
              </span>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                max {rule.max_per_min ?? 20}/min
              </span>
              {rule.note && (
                <span className="min-w-0 truncate text-[10.5px] text-[var(--text-muted)]">{rule.note}</span>
              )}
              {rule.updated_at && (
                <span className="ml-auto text-[10px] font-mono text-[var(--text-muted)]">
                  {formatTimestamp(rule.updated_at)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-3">
        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
          <ShieldCheck className="w-3 h-3" />
          Regel anlegen / überschreiben
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="wf-pol-source" className="mb-1 block text-[10px] text-[var(--text-muted)]">
              Quelle
            </label>
            <Input
              id="wf-pol-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              list="wf-pol-source-list"
              placeholder="z. B. inbox"
            />
            <datalist id="wf-pol-source-list">
              {sources.map((src) => (
                <option key={src} value={src} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="wf-pol-target" className="mb-1 block text-[10px] text-[var(--text-muted)]">
              Ziel
            </label>
            <Input
              id="wf-pol-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              list="wf-pol-target-list"
              placeholder="z. B. payments"
            />
            <datalist id="wf-pol-target-list">
              {targets.map((tgt) => (
                <option key={tgt} value={tgt} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="wf-pol-policy" className="mb-1 block text-[10px] text-[var(--text-muted)]">
              Regel
            </label>
            <Select id="wf-pol-policy" value={policy} onChange={(e) => setPolicy(e.target.value)}>
              {EVENT_POLICY_VALUES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="wf-pol-max" className="mb-1 block text-[10px] text-[var(--text-muted)]">
              max / Minute
            </label>
            <Input
              id="wf-pol-max"
              value={maxPerMin}
              inputMode="numeric"
              onChange={(e) => setMaxPerMin(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-2">
          <label htmlFor="wf-pol-note" className="mb-1 block text-[10px] text-[var(--text-muted)]">
            Notiz (optional)
          </label>
          <Input
            id="wf-pol-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Warum diese Regel existiert"
          />
        </div>
        {!parsedMax.ok && (
          <p className="mt-1 text-[10.5px] text-[var(--status-danger)]">{parsedMax.error}</p>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[10px] leading-snug text-[var(--text-muted)]">
            Leere Quelle/Ziel gelten als Platzhalter für „alle“. Ein vorhandenes Paar wird überschrieben.
          </p>
          <Button
            variant="primary"
            size="sm"
            disabled={isSaving || !parsedMax.ok}
            onClick={() => {
              if (!parsedMax.ok) return;
              const payload: { source: string; target: string; policy: string; max_per_min: number; note?: string } = {
                source: source.trim(),
                target: target.trim(),
                policy,
                max_per_min: parsedMax.value,
              };
              if (note.trim()) payload.note = note.trim();
              onSave(payload);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Regel speichern
          </Button>
        </div>
      </div>
    </Panel>
  );
}
