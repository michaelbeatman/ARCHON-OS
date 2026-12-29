/** Importieren: n8n-Export übernehmen, oder einen Ablauf als JSON prüfen und einmalig starten. */

import { useMemo, useState } from "react";
import { FileJson, Play } from "lucide-react";
import { Button, Hint, Input, Modal, Tabs } from "@/components/ui";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { validateN8nJson, type useWorkflowTemplates } from "./useWorkflowTemplates";
import type { WorkflowTemplate } from "./contracts";
import { useDagSpecTools } from "./useDagSpecTools";

const MAX_BYTES = 5_000_000;
const JSON_AREA = `${FIELD_CLASS} h-auto! resize-y py-2.5! font-mono text-[12px]! leading-snug`;

type TemplateState = Pick<ReturnType<typeof useWorkflowTemplates>, "importN8n" | "isImporting" | "actionError" | "runDag" | "isDagRunning" | "dagOutcome">;

function parseFlow(raw: string): { value?: Record<string, unknown>; error?: string } {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || Array.isArray(parsed) || !Array.isArray(parsed.nodes)) return { error: "Der Ablauf braucht eine Liste „nodes“." };
    return { value: parsed };
  } catch (err) {
    return { error: `Nicht lesbar: ${err instanceof Error ? err.message : "Schreibfehler"}` };
  }
}

function JsonSource({ id, label, value, onChange, onFile, placeholder }: { id: string; label: string; value: string; onChange: (text: string) => void; onFile?: (name: string) => void; placeholder: string }) {
  const [error, setError] = useState("");
  const read = async (file?: File) => {
    setError("");
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("Die Datei ist größer als 5 MB.");
    onChange(await file.text());
    onFile?.(file.name.replace(/\.json$/i, ""));
  };
  return (
    <TaskField label={label} htmlFor={id} hint="Datei wählen, hierher ziehen oder Text einfügen, höchstens 5 MB">
      <input
        type="file"
        accept="application/json,.json"
        aria-label="JSON-Datei wählen"
        onChange={(e) => void read(e.target.files?.[0])}
        className="mb-2 block w-full cursor-pointer text-[13px] text-[var(--ds-text-muted)] file:mr-3 file:cursor-pointer file:rounded-[9px] file:border file:border-solid file:border-[var(--ds-border)] file:bg-[var(--ds-bg-surface)] file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-[var(--ds-text-primary)]"
      />
      <textarea
        id={id}
        rows={9}
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          void read(e.dataTransfer.files[0]);
        }}
        className={JSON_AREA}
      />
      {error ? <p className="mt-1 text-xs text-red-700 dark:text-red-300">{error}</p> : null}
    </TaskField>
  );
}

function N8nTab({ state, onImported }: { state: TemplateState; onImported: (tpl: WorkflowTemplate) => void }) {
  const [raw, setRaw] = useState("");
  const [title, setTitle] = useState("");
  const check = useMemo(() => (raw.trim() ? validateN8nJson(raw) : null), [raw]);
  return (
    <div className="space-y-4">
      <JsonSource id="wf-n8n" label="Export aus n8n" value={raw} onChange={setRaw} onFile={(name) => !title && setTitle(name)} placeholder='{ "name": "…", "nodes": [ … ], "connections": { … } }' />
      <TaskField label="Name" htmlFor="wf-n8n-title" hint="Leer übernimmt den Namen aus n8n">
        <Input id="wf-n8n-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </TaskField>
      {check && !check.ok ? <Hint tone="bad">{check.error}</Hint> : null}
      {check?.ok ? <Hint tone="ok">{check.nodeCount === 1 ? "1 Schritt erkannt." : `${check.nodeCount} Schritte erkannt.`}</Hint> : null}
      {state.actionError ? <Hint tone="bad">{state.actionError.message}</Hint> : null}
      <div className="flex justify-end">
        <Button variant="primary" disabled={!check?.ok || state.isImporting} onClick={() => check?.value && void state.importN8n(check.value, title).then((tpl) => tpl && onImported(tpl))}>
          <FileJson className="h-4 w-4" />
          {state.isImporting ? "Importiere …" : "Importieren"}
        </Button>
      </div>
    </div>
  );
}

function JsonTab({ state }: { state: TemplateState }) {
  const [raw, setRaw] = useState("");
  const [runId, setRunId] = useState("");
  const parsed = useMemo(() => parseFlow(raw), [raw]);
  const spec = useDagSpecTools();
  const outcome = state.dagOutcome?.response;
  const report = spec.report;
  return (
    <div className="space-y-4">
      <JsonSource id="wf-dag" label="Ablauf als JSON" value={raw} onChange={(text) => (setRaw(text), spec.clear())} placeholder='{ "id": "test", "max_budget_eur": 1, "nodes": [ { "id": "a", "type": "agent", "prompt": "…" } ] }' />
      <TaskField label="Eigene Kennung" htmlFor="wf-dag-id" hint="Mit derselben Kennung startet der Ablauf nicht doppelt. Leer lassen geht auch.">
        <Input id="wf-dag-id" value={runId} onChange={(e) => setRunId(e.target.value)} />
      </TaskField>
      {parsed.error ? <Hint tone="bad">{parsed.error}</Hint> : null}
      {spec.error || state.actionError ? <Hint tone="bad">{(spec.error ?? state.actionError)?.message}</Hint> : null}
      {report ? (
        report.valid ? (
          <Hint tone="ok">
            In Ordnung: {report.node_count} Schritte, {report.edge_count} Verbindungen.
          </Hint>
        ) : (
          <Hint tone="bad">
            <ul className="space-y-1">
              {report.errors.map((issue, index) => (
                <li key={index}>
                  <span className="font-mono text-xs">{issue.pointer || "/"}</span> {issue.message}
                </li>
              ))}
            </ul>
          </Hint>
        )
      ) : null}
      {report?.mermaid ? (
        <TaskField label="Als Mermaid-Diagramm">
          <pre className="max-h-48 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-xs select-all">{report.mermaid}</pre>
        </TaskField>
      ) : null}
      {outcome ? (
        <Hint tone={state.dagOutcome?.clean ? "ok" : "warn"}>
          {state.dagOutcome?.clean ? "Durchgelaufen." : `Nicht fertig geworden: ${outcome.failure_reason || outcome.error || outcome.status || "ohne Angabe"}.`} Einzelheiten stehen unter „Läufe“.
        </Hint>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" disabled={!parsed.value || spec.busy} onClick={() => parsed.value && void spec.run(parsed.value)}>
          {spec.busy ? "Prüfe …" : "Prüfen"}
        </Button>
        <Button variant="primary" disabled={!parsed.value || state.isDagRunning} onClick={() => parsed.value && void state.runDag(parsed.value, runId.trim() || undefined)}>
          <Play className="h-4 w-4" />
          {state.isDagRunning ? "Läuft …" : "Einmal starten"}
        </Button>
      </div>
    </div>
  );
}

export function ImportModal({ state, onImported, onClose }: { state: TemplateState; onImported: (tpl: WorkflowTemplate) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"n8n" | "json">("n8n");
  return (
    <Modal open onClose={onClose} size="lg" title="Ablauf importieren">
      <div className="space-y-4">
        <Tabs aria-label="Quelle" items={[{ id: "n8n" as const, label: "Aus n8n" }, { id: "json" as const, label: "JSON prüfen und starten" }]} value={tab} onChange={setTab} />
        {tab === "n8n" ? <N8nTab state={state} onImported={onImported} /> : <JsonTab state={state} />}
      </div>
    </Modal>
  );
}
