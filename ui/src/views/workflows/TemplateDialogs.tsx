/* Tab 1 dialog — run a template.
 *
 * Pure presentational: the shell owns open/close state and passes the async
 * callback down, so a slow request cannot keep the dialog mounted after the
 * user dismissed it.
 *
 * Import and read-only inspection live in `TemplateImportDialogs.tsx`; the
 * shared modal chrome is the central `Modal` from `@/components/ui` (DS-3).
 */

import { useMemo, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";
import { Banner, CheckRow, ErrorBanner, Field, IdChip } from "./WorkflowsKit";
import type { TemplateRunPayload, WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";

/** One resolved input row; `key`/`label` are guaranteed, everything else optional. */
interface ResolvedInput {
  key: string;
  label: string;
  type?: string;
  placeholder?: string;
  default?: string | number | boolean | null;
}

/** Falls back to the studio's single `topic` input when a template declares none. */
function inputRows(tpl: WorkflowTemplate): ResolvedInput[] {
  const declared = (tpl.inputs ?? []).filter((row) => Boolean(row && (row.key || row.label)));
  if (declared.length === 0) {
    return [{ key: "topic", label: "Thema / Ziel", default: "" }];
  }
  return declared.map((row, idx) => ({
    key: row.key || `input_${idx + 1}`,
    label: row.label || row.key || `Eingabe ${idx + 1}`,
    type: row.type,
    placeholder: row.placeholder,
    default: row.default,
  }));
}

function initialValues(tpl: WorkflowTemplate): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of inputRows(tpl)) {
    out[row.key] = row.default === undefined || row.default === null ? "" : String(row.default);
  }
  return out;
}

export function RunTemplateDialog({
  template,
  busy,
  error,
  outcome,
  onClose,
  onSubmit,
}: {
  template: WorkflowTemplate;
  busy: boolean;
  error: WfError | null;
  outcome: { runId?: string; execution?: string; createdTasks?: number; dagNodes?: number } | null;
  onClose: () => void;
  onSubmit: (payload: TemplateRunPayload) => void;
}) {
  const rows = useMemo(() => inputRows(template), [template]);
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(template));
  const [execute, setExecute] = useState(true);
  const [cronSchedule, setCronSchedule] = useState(template.schedule_hint ?? "");
  const [webhook, setWebhook] = useState("");

  // After a successful start the dialog switches to a receipt instead of
  // closing silently — the run continues in the background.
  if (outcome) {
    return (
      <Modal
        open
        onClose={onClose}
        size={"md"}
        title={
          <span className="inline-flex items-center gap-2">
            {<Play className="w-4 h-4 text-[var(--status-success)]" />}
            Run gestartet
          </span>
        }
        footer={
          <Button variant="primary" size="sm" onClick={onClose}>
            Verstanden
          </Button>
        }
      >
        <Banner
          tone="success"
          title="Die Engine läuft im Hintergrund"
          message="Die Antwort bestätigt nur die Einplanung. Den tatsächlichen Verlauf im Tab „Runs & Checkpoints“ prüfen."
        />
        <div className="space-y-1 text-xs text-[var(--text-secondary)]">
          <p>
            Vorlage: <strong className="text-[var(--text-primary)]">{template.title || template.id}</strong>
          </p>
          {outcome.runId && (
            <p className="flex items-center gap-2">
              Run-ID: <IdChip value={outcome.runId} />
            </p>
          )}
          <p>Ausführung: {outcome.execution ?? "—"}</p>
          <p>
            DAG-Knoten: {outcome.dagNodes ?? 0} · angelegte Tasks: {outcome.createdTasks ?? 0}
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      size={"md"}
      title={
        <span className="inline-flex items-center gap-2">
          {<Play className="w-4 h-4 text-[var(--accent-primary)]" />}
          {`„${template.title || template.id}“ starten`}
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
            disabled={busy}
            onClick={() =>
              onSubmit({
                inputs: values,
                cron_schedule: cronSchedule.trim() || null,
                n8n_webhook_url: webhook.trim() || null,
                execute,
              })
            }
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {execute ? "Starten" : "Nur Tasks anlegen"}
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}
      <p className="text-xs leading-snug text-[var(--text-muted)]">
        Leere Felder werden als leerer String übergeben. Die Vorlage ersetzt <code className="font-mono font-sans!">{"{{key}}"}</code>{" "}
        in Knoten-Prompts durch den jeweiligen Wert.
      </p>

      {rows.map((row) => (
        <Field key={row.key} label={row.label} htmlFor={`wf-in-${row.key}`}>
          {row.type === "boolean" ? (
            <CheckRow
              id={`wf-in-${row.key}`}
              checked={values[row.key] === "true"}
              onChange={(next) =>
                setValues((prev) => ({ ...prev, [row.key]: next ? "true" : "false" }))
              }
              label={row.label}
            />
          ) : (
            <Input
              id={`wf-in-${row.key}`}
              value={values[row.key] ?? ""}
              placeholder={row.placeholder ?? row.label}
              onChange={(e) => setValues((prev) => ({ ...prev, [row.key]: e.target.value }))}
            />
          )}
        </Field>
      ))}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Cron-Ausdruck (optional)"
          htmlFor="wf-run-cron"
          hint="Wird an die Materialisierung weitergereicht; leer lassen für keinen Zeitplan."
        >
          <Input
            id="wf-run-cron"
            value={cronSchedule}
            onChange={(e) => setCronSchedule(e.target.value)}
            placeholder="0 8 * * 1-5"
          />
        </Field>
        <Field
          label="n8n-Webhook (optional)"
          htmlFor="wf-run-webhook"
          hint="Nur http/https. Der Server prüft Egress und lehnt Redirects ab."
        >
          <Input
            id="wf-run-webhook"
            value={webhook}
            onChange={(e) => setWebhook(e.target.value)}
            placeholder="https://n8n.example/webhook/…"
          />
        </Field>
      </div>

      <CheckRow
        id="wf-run-execute"
        checked={execute}
        onChange={setExecute}
        label="DAG direkt ausführen"
        hint="Ohne dieses Häkchen werden nur die Kanban-Tasks angelegt — der DAG startet dann nicht."
      />
    </Modal>
  );
}
