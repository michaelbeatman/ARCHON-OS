/* Tab 3 — schedule editor (create / edit).
 *
 * The form mirrors `WorkflowScheduleSaveRequest` field for field. Two server
 * behaviours are surfaced in the UI instead of being smoothed over:
 *   - `upsert_schedule` silently rewrites an unknown `trigger_type` to `cron`,
 *     so only the nine known values are selectable.
 *   - `max_runs` of `0`/`""` means "no limit" (`max_runs_raw not in (None,"",0,"0")`),
 *     not "zero runs".
 */

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { Banner, CheckRow, ErrorBanner, Field } from "./WorkflowsKit";
import {
  END_CONDITIONS,
  SCHEDULE_TRIGGER_TYPES,
  START_CONDITIONS,
  type ScheduleSavePayload,
  type WorkflowSchedule,
} from "./contracts-schedule";
import type { WfError } from "./errors";

interface DraftState {
  id: string;
  template_id: string;
  title: string;
  enabled: boolean;
  trigger_type: string;
  cron_expr: string;
  start_at: string;
  end_at: string;
  start_condition: string;
  end_condition: string;
  max_runs: string;
  watchdog_keyword: string;
  n8n_webhook_url: string;
  inputs: string;
}

function toDraft(schedule: WorkflowSchedule | null, templateIds: string[]): DraftState {
  if (!schedule) {
    return {
      id: "",
      template_id: templateIds[0] ?? "",
      title: "",
      enabled: true,
      trigger_type: "cron",
      cron_expr: "0 8 * * 1-5",
      start_at: "",
      end_at: "",
      start_condition: "always",
      end_condition: "none",
      max_runs: "",
      watchdog_keyword: "",
      n8n_webhook_url: "",
      inputs: "{}",
    };
  }
  return {
    id: schedule.id,
    template_id: schedule.template_id,
    title: schedule.title ?? "",
    enabled: schedule.enabled === true,
    trigger_type: schedule.trigger_type ?? "cron",
    cron_expr: schedule.cron_expr ?? "",
    start_at: schedule.start_at ?? "",
    end_at: schedule.end_at ?? "",
    start_condition: schedule.start_condition ?? "always",
    end_condition: schedule.end_condition ?? "none",
    max_runs: schedule.max_runs === null || schedule.max_runs === undefined ? "" : String(schedule.max_runs),
    watchdog_keyword: schedule.watchdog_keyword ?? "",
    n8n_webhook_url: schedule.n8n_webhook_url ?? "",
    inputs: JSON.stringify(schedule.inputs ?? {}, null, 2),
  };
}

/** `""` is valid (no limit); anything else must be a non-negative integer. */
function parseMaxRuns(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: true, value: null };
  const num = Number(text);
  if (!Number.isInteger(num) || num < 0 || num > 1_000_000) {
    return { ok: false, error: "max_runs muss eine ganze Zahl zwischen 0 und 1.000.000 sein (leer = unbegrenzt)." };
  }
  // The router turns 0 into `None` — say so instead of letting the field lie.
  return { ok: true, value: num === 0 ? null : num };
}

function parseInputs(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, value: parsed as Record<string, unknown> };
    }
    return { ok: false, error: "Erwartet wird ein JSON-Objekt." };
  } catch (err) {
    return { ok: false, error: `JSON nicht lesbar: ${err instanceof Error ? err.message : "Syntaxfehler"}` };
  }
}

export function ScheduleEditorDialog({
  schedule,
  templateIds,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  schedule: WorkflowSchedule | null;
  templateIds: string[];
  busy: boolean;
  error: WfError | null;
  onClose: () => void;
  onSubmit: (payload: ScheduleSavePayload) => void;
}) {
  const [draft, setDraft] = useState<DraftState>(() => toDraft(schedule, templateIds));
  const maxRuns = parseMaxRuns(draft.max_runs);
  const inputs = parseInputs(draft.inputs);

  const canSubmit = draft.template_id.trim() !== "" && maxRuns.ok && inputs.ok && !busy;

  const set = <K extends keyof DraftState>(key: K, value: DraftState[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  return (
    <Modal
      open
      onClose={onClose}
      size={"lg"}
      title={
        <span className="inline-flex items-center gap-2">
          {<CalendarClock className="w-4 h-4 text-[var(--accent-primary)]" />}
          {schedule ? `Zeitplan „${schedule.title || schedule.id}“ bearbeiten` : "Neuer Zeitplan"}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!canSubmit}
            onClick={() => {
              if (!maxRuns.ok || !inputs.ok) return;
              const payload: ScheduleSavePayload = {
                template_id: draft.template_id.trim(),
                enabled: draft.enabled,
                trigger_type: draft.trigger_type,
                cron_expr: draft.cron_expr.trim(),
                start_at: draft.start_at.trim(),
                end_at: draft.end_at.trim(),
                start_condition: draft.start_condition,
                end_condition: draft.end_condition,
                inputs: inputs.value,
              };
              // `exclude_none=True` in the router: only send what was set.
              if (draft.id.trim()) payload.id = draft.id.trim();
              if (draft.title.trim()) payload.title = draft.title.trim();
              if (maxRuns.value !== null) payload.max_runs = maxRuns.value;
              if (draft.watchdog_keyword.trim()) payload.watchdog_keyword = draft.watchdog_keyword.trim();
              if (draft.n8n_webhook_url.trim()) payload.n8n_webhook_url = draft.n8n_webhook_url.trim();
              onSubmit(payload);
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vorlage" htmlFor="wf-sched-tpl" hint="Pflichtfeld — leer lehnt der Server mit 400 ab.">
          {templateIds.length > 0 ? (
            <Select
              id="wf-sched-tpl"
              value={draft.template_id}
              onChange={(e) => set("template_id", e.target.value)}
            >
              <option value="">— Vorlage wählen —</option>
              {templateIds.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              id="wf-sched-tpl"
              value={draft.template_id}
              onChange={(e) => set("template_id", e.target.value)}
              placeholder="template_id"
            />
          )}
        </Field>
        <Field label="Titel" htmlFor="wf-sched-title" hint="Optional, max. 300 Zeichen.">
          <Input
            id="wf-sched-title"
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="z. B. Morgen-Briefing"
          />
        </Field>
        <Field label="Auslöser" htmlFor="wf-sched-trigger">
          <Select
            id="wf-sched-trigger"
            value={draft.trigger_type}
            onChange={(e) => set("trigger_type", e.target.value)}
          >
            {SCHEDULE_TRIGGER_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Cron-Ausdruck"
          htmlFor="wf-sched-cron"
          hint="Nur für Cron-Trigger relevant. Ungültige Ausdrücke führen zu keinem nächsten Lauf."
        >
          <Input
            id="wf-sched-cron"
            value={draft.cron_expr}
            onChange={(e) => set("cron_expr", e.target.value)}
            placeholder="0 8 * * 1-5"
          />
        </Field>
        <Field label="Start ab (ISO, optional)" htmlFor="wf-sched-start">
          <Input
            id="wf-sched-start"
            value={draft.start_at}
            onChange={(e) => set("start_at", e.target.value)}
            placeholder="2026-01-01T08:00:00+00:00"
          />
        </Field>
        <Field label="Ende am (ISO, optional)" htmlFor="wf-sched-end">
          <Input
            id="wf-sched-end"
            value={draft.end_at}
            onChange={(e) => set("end_at", e.target.value)}
            placeholder="2026-12-31T23:59:59+00:00"
          />
        </Field>
        <Field label="Start-Bedingung" htmlFor="wf-sched-startcond">
          <Select
            id="wf-sched-startcond"
            value={draft.start_condition}
            onChange={(e) => set("start_condition", e.target.value)}
          >
            {START_CONDITIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="End-Bedingung" htmlFor="wf-sched-endcond">
          <Select
            id="wf-sched-endcond"
            value={draft.end_condition}
            onChange={(e) => set("end_condition", e.target.value)}
          >
            {END_CONDITIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Max. Läufe"
          htmlFor="wf-sched-maxruns"
          hint="Leer oder 0 = unbegrenzt (der Server speichert dann NULL)."
        >
          <Input
            id="wf-sched-maxruns"
            value={draft.max_runs}
            inputMode="numeric"
            onChange={(e) => set("max_runs", e.target.value)}
            placeholder="unbegrenzt"
          />
        </Field>
        <Field
          label="Watchdog-Stichwort"
          htmlFor="wf-sched-keyword"
          hint="Kommagetrennt. Trifft keines, wird der Zeitplan für dieses Event übersprungen."
        >
          <Input
            id="wf-sched-keyword"
            value={draft.watchdog_keyword}
            onChange={(e) => set("watchdog_keyword", e.target.value)}
            placeholder="preis, rechnung"
          />
        </Field>
      </div>

      <Field
        label="n8n-Webhook (optional)"
        htmlFor="wf-sched-webhook"
        hint="Nur http/https; der Server prüft Egress und lehnt Redirects ab."
      >
        <Input
          id="wf-sched-webhook"
          value={draft.n8n_webhook_url}
          onChange={(e) => set("n8n_webhook_url", e.target.value)}
          placeholder="https://n8n.example/webhook/…"
        />
      </Field>

      <Field label="Eingaben (JSON-Objekt)" htmlFor="wf-sched-inputs">
        <textarea
          id="wf-sched-inputs"
          value={draft.inputs}
          onChange={(e) => set("inputs", e.target.value)}
          spellCheck={false}
          rows={5}
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 font-mono font-sans! text-xs leading-snug text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>
      {!inputs.ok && <Banner tone="danger" title="Eingaben ungültig" message={inputs.error} />}
      {!maxRuns.ok && <Banner tone="danger" title="max_runs ungültig" message={maxRuns.error} />}

      <CheckRow
        id="wf-sched-enabled"
        checked={draft.enabled}
        onChange={(next) => set("enabled", next)}
        label="Zeitplan aktiv"
        hint="Inaktive Zeitpläne werden vom Scheduler nicht ausgewertet."
      />
    </Modal>
  );
}
