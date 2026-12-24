/* Tab 1 dialogs — n8n import and read-only template inspection.
 *
 * Split from `TemplateDialogs.tsx` to stay inside the per-file line budget.
 * Both are pure presentational; the shell owns open/close state.
 */

import { useMemo, useState } from "react";
import { AlertTriangle, FileJson, Loader2, Sparkles } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import { Banner, ErrorBanner, Field, IdChip } from "./WorkflowsKit";
import { validateN8nJson } from "./useWorkflowTemplates";
import type { WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";

export function N8nImportDialog({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: WfError | null;
  onClose: () => void;
  onSubmit: (workflow: Record<string, unknown>, title: string) => void;
}) {
  const [raw, setRaw] = useState("");
  const [title, setTitle] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);

  const validation = useMemo(() => (raw.trim() ? validateN8nJson(raw) : null), [raw]);

  const onFile = async (file: File | undefined) => {
    setReadError(null);
    if (!file) return;
    if (file.size > 5_000_000) {
      setReadError("Datei ist größer als 5 MB — bitte den relevanten Ausschnitt einfügen.");
      return;
    }
    try {
      const text = await file.text();
      setRaw(text);
      setFileName(file.name);
      if (!title.trim()) setTitle(file.name.replace(/\.json$/i, ""));
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "Datei konnte nicht gelesen werden.");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size={"lg"}
      title={
        <span className="inline-flex items-center gap-2">
          {<Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />}
          n8n-Workflow importieren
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
            disabled={busy || !validation?.ok}
            onClick={() => {
              if (!validation?.ok || !validation.value) return;
              onSubmit(validation.value, title);
            }}
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileJson className="w-3.5 h-3.5" />}
            Importieren
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}
      {readError && <Banner tone="danger" title="Datei nicht lesbar" message={readError} />}

      <p className="text-xs leading-snug text-[var(--text-muted)]">
        Export aus n8n (n8n.io/workflows → „Download“) als Datei wählen oder das JSON einfügen. Erwartet wird ein
        Objekt mit einem <code className="font-mono font-sans!">nodes</code>-Array; der Server antwortet sonst mit{" "}
        <code className="font-mono font-sans!">400 invalid_n8n_json</code>.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="JSON-Datei" htmlFor="wf-n8n-file" hint={fileName ? `Gelesen: ${fileName}` : "Optional, max. 5 MB."}>
          <input
            id="wf-n8n-file"
            type="file"
            accept="application/json,.json"
            onChange={(e) => void onFile(e.target.files?.[0])}
            className="w-full cursor-pointer rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] file:mr-2 file:cursor-pointer file:rounded-[var(--radius-sm)] file:border-0 file:bg-[var(--surface-muted)] file:px-2 file:py-1 file:text-xs file:text-[var(--text-primary)]"
          />
        </Field>
        <Field label="Titel überschreiben (optional)" htmlFor="wf-n8n-title">
          <Input
            id="wf-n8n-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Leer = Name aus dem Export"
          />
        </Field>
      </div>

      <Field label="n8n-JSON" htmlFor="wf-n8n-raw">
        <textarea
          id="wf-n8n-raw"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          spellCheck={false}
          rows={10}
          placeholder='{ "name": "Mein Workflow", "nodes": [ … ], "connections": { … } }'
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 font-mono font-sans! text-xs leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>

      {validation && !validation.ok && (
        <Banner tone="danger" title="Validierung fehlgeschlagen" message={validation.error} />
      )}
      {validation?.ok && (
        <Banner
          tone="success"
          title="JSON gültig"
          message={`${validation.nodeCount} Knoten erkannt — bereit zum Import.`}
        />
      )}
    </Modal>
  );
}

export function TemplateDetailDialog({
  template,
  onClose,
}: {
  template: WorkflowTemplate;
  onClose: () => void;
}) {
  const nodes = template.nodes ?? [];
  const edges = template.edges ?? [];
  const inputs = template.inputs ?? [];
  return (
    <Modal
      open
      onClose={onClose}
      size={"lg"}
      title={
        <span className="inline-flex items-center gap-2">
          {<FileJson className="w-4 h-4 text-[var(--text-muted)]" />}
          {template.title || template.id}
        </span>
      }
      footer={
        <Button variant="secondary" size="sm" onClick={onClose}>
          Schließen
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <IdChip value={template.id} />
        {template.builtin === true ? <Badge tone="neutral">eingebaut</Badge> : <Badge tone="accent">eigene</Badge>}
        {template.category && <Badge tone="info">{template.category}</Badge>}
      </div>
      {template.description && (
        <p className="select-text text-xs leading-relaxed text-[var(--text-secondary)]">
          {template.description}
        </p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2">
          <p className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Eingaben
          </p>
          {inputs.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--text-muted)]">Keine deklariert — Fallback „topic“.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {inputs.map((row, idx) => (
                <li key={row.key ?? idx} className="text-xs text-[var(--text-secondary)]">
                  <span className="font-mono font-sans! text-xs text-[var(--text-primary)]">{row.key ?? `#${idx + 1}`}</span>
                  {" — "}
                  {row.label ?? "ohne Label"}
                  {row.default !== undefined && row.default !== null && row.default !== "" && (
                    <span className="text-[var(--text-muted)]"> (Default: {String(row.default)})</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2">
          <p className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Zeitplan / Webhook
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Cron: {template.schedule_hint?.trim() || "—"}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            n8n: {template.n8n_webhook_hint?.trim() || "—"}
          </p>
        </div>
      </div>

      <div>
        <p className="mb-1 text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Knoten ({nodes.length}) · Kanten ({edges.length})
        </p>
        {nodes.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Die Vorlage hat keine Knoten.</p>
        ) : (
          <ol className="space-y-1">
            {nodes.map((node, idx) => (
              <li
                key={node.id ?? idx}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {node.title ?? node.id ?? "ohne Titel"}
                  </span>
                  <Badge tone="info">{node.type ?? "agent"}</Badge>
                  {node.require_hitl && <Badge tone="warning">HITL</Badge>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs font-mono font-sans! text-[var(--text-muted)]">
                  {node.agent_id && <span>Agent: {node.agent_id}</span>}
                  {node.tool_preset && <span>Tools: {node.tool_preset}</span>}
                  {node.depends_on && node.depends_on.length > 0 && (
                    <span>nach: {node.depends_on.join(", ")}</span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3 py-2">
        <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
        <p className="text-xs leading-snug text-[var(--text-muted)]">
          Das Bearbeiten der Knoten bleibt dem Studio vorbehalten. Diese Ansicht startet Vorlagen und löscht eigene
          Einträge; sie ersetzt den visuellen Editor nicht.
        </p>
      </div>
    </Modal>
  );
}
