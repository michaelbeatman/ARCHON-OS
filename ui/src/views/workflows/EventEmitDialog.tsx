/* Tab 3 — manual event dispatch.
 *
 * `WorkflowEventEmitRequest` defaults are used as the initial values (`manual`,
 * `manual_trigger`, "Manuelles Event"), so an operator can send a probe event
 * without filling anything in. The payload must be a JSON object; the router
 * types it as `Dict[str, Any]` and rejects an array with 422.
 */

import { useState } from "react";
import { Send } from "lucide-react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { Banner, ErrorBanner, Field } from "./WorkflowsKit";
import type { EventEmitPayload } from "./contracts-schedule";
import type { WfError } from "./errors";

function parsePayload(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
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

export function EventEmitDialog({
  sources,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  sources: string[];
  busy: boolean;
  error: WfError | null;
  onClose: () => void;
  onSubmit: (payload: EventEmitPayload) => void;
}) {
  const [source, setSource] = useState(sources[0] ?? "manual");
  const [eventType, setEventType] = useState("manual_trigger");
  const [title, setTitle] = useState("Manuelles Event");
  const [summary, setSummary] = useState("");
  const [correlationId, setCorrelationId] = useState("");
  const [payloadText, setPayloadText] = useState("{}");

  const payload = parsePayload(payloadText);
  const canSubmit = source.trim() !== "" && eventType.trim() !== "" && payload.ok && !busy;

  return (
    <Modal
      open
      onClose={onClose}
      size={"lg"}
      title={
        <span className="inline-flex items-center gap-2">
          {<Send className="w-4 h-4 text-[var(--accent-primary)]" />}
          Event manuell zustellen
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
              if (!payload.ok) return;
              const body: EventEmitPayload = {
                source: source.trim(),
                event_type: eventType.trim(),
                payload: payload.value,
              };
              if (title.trim()) body.title = title.trim();
              if (summary.trim()) body.summary = summary.trim();
              if (correlationId.trim()) body.correlation_id = correlationId.trim();
              onSubmit(body);
            }}
          >
            Zustellen
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}
      <p className="text-xs leading-snug text-[var(--text-muted)]">
        Die Antwort ist nicht automatisch ein Erfolg: nur <code className="font-mono font-sans!">triggered</code> bedeutet, dass
        ein Run gestartet wurde. <code className="font-mono font-sans!">rate_limited</code>,{" "}
        <code className="font-mono font-sans!">skipped_loop</code> und <code className="font-mono font-sans!">circuit_open</code> verwerfen
        das Event.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Quelle" htmlFor="wf-evt-source" hint="Muss zu den Trigger-Typen der Zeitpläne passen.">
          <Select id="wf-evt-source" value={source} onChange={(e) => setSource(e.target.value)}>
            {[...new Set([...sources, "manual"])].sort().map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Event-Typ" htmlFor="wf-evt-type" hint="Max. 100 Zeichen.">
          <Input id="wf-evt-type" value={eventType} onChange={(e) => setEventType(e.target.value)} />
        </Field>
        <Field label="Titel" htmlFor="wf-evt-title" hint="Max. 300 Zeichen.">
          <Input id="wf-evt-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field
          label="correlation_id (optional)"
          htmlFor="wf-evt-corr"
          hint="Gleiche ID auf gleicher Quelle = Loop-Schutz greift (skipped_loop)."
        >
          <Input
            id="wf-evt-corr"
            value={correlationId}
            onChange={(e) => setCorrelationId(e.target.value)}
            placeholder="leer = keine Dedup"
          />
        </Field>
      </div>

      <Field label="Zusammenfassung" htmlFor="wf-evt-summary" hint="Fließt in die Stichwort-Suche der Zeitpläne ein.">
        <textarea
          id="wf-evt-summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={3}
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 text-xs leading-snug text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>

      <Field label="Payload (JSON-Objekt)" htmlFor="wf-evt-payload">
        <textarea
          id="wf-evt-payload"
          value={payloadText}
          onChange={(e) => setPayloadText(e.target.value)}
          spellCheck={false}
          rows={6}
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 font-mono font-sans! text-xs leading-snug text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>
      {!payload.ok && <Banner tone="danger" title="Payload ungültig" message={payload.error} />}
    </Modal>
  );
}
