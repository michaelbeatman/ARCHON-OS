/* Tab 1 — composition: template list + ad-hoc DAG runner + the action results.
 *
 * The shell owns the dialogs (delete confirmation, run, import, detail); this
 * component only lays out the two panels and renders the outcomes the hook
 * reports. `dagOutcome` is rendered with the real status, never as "erfolgreich":
 * `complete_only` is `true` for `completed` alone.
 */

import { useMemo, useState } from "react";
import { CheckCircle2, Play, Workflow } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Banner, ErrorBanner, Panel, StatusPill } from "./WorkflowsKit";
import { DagSpecPanel } from "./DagSpecPanel";
import { TemplateListPanel } from "./TemplateListPanel";
import { useDagSpecTools } from "./useDagSpecTools";
import type { DagRunResponse, TemplateRunResponse, WorkflowTemplate } from "./contracts";
import type { useWorkflowTemplates } from "./useWorkflowTemplates";

type TemplatesState = ReturnType<typeof useWorkflowTemplates>;

export interface TemplatesTabProps {
  state: TemplatesState;
  onRun: (tpl: WorkflowTemplate) => void;
  onDelete: (tpl: WorkflowTemplate) => void;
  onImport: () => void;
  onEdit: (tpl: WorkflowTemplate) => void;
}

const DAG_PLACEHOLDER = `{
  "nodes": [
    { "id": "research", "type": "agent", "title": "Recherche", "agent_id": "research", "prompt": "…" }
  ],
  "edges": []
}`;

/** Parses the textarea into a DAG object. Shape errors stay client-side. */
function parseDag(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Kein DAG eingefügt." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `JSON nicht lesbar: ${err instanceof Error ? err.message : "Syntaxfehler"}` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Erwartet wird ein Objekt { nodes: [...], edges: [...] }." };
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.nodes) || obj.nodes.length === 0) {
    return { ok: false, error: "Feld „nodes“ fehlt oder ist leer — der Runner braucht mindestens einen Knoten." };
  }
  if (obj.edges !== undefined && !Array.isArray(obj.edges)) {
    return { ok: false, error: "Feld „edges“ muss ein Array sein." };
  }
  return { ok: true, value: obj };
}

function TemplateRunBanner({ res }: { res: TemplateRunResponse }) {
  const status = (res.status ?? "").toLowerCase();
  if (status === "success") {
    return (
      <Banner
        tone="success"
        title="Vorlage gestartet"
        message={`Run ${res.run_id ?? "—"} · Ausführung ${res.execution ?? "—"} · ${res.dag_nodes ?? 0} DAG-Knoten · ${res.created_tasks?.length ?? 0} Tasks`}
        hint="Die Engine läuft weiter — der Abschluss steht erst im Tab „Runs & Checkpoints“."
      />
    );
  }
  return (
    <Banner
      tone="warning"
      title="Start nicht bestätigt"
      message={res.message ?? `Server-Status: ${res.status ?? "unbekannt"}`}
    />
  );
}

function DagRunBanner({
  outcome,
  onDismiss,
}: {
  outcome: { response: DagRunResponse; clean: boolean };
  onDismiss: () => void;
}) {
  const res = outcome.response;
  const status = res.status ?? "unbekannt";
  const tone = outcome.clean ? "success" : status === "failed" || status === "blocked" ? "danger" : "warning";
  const parts = [
    `Status: ${status}`,
    res.run_id ? `Run: ${res.run_id}` : null,
    res.error ? `Fehler: ${res.error}` : null,
    res.failure_reason ? `Grund: ${res.failure_reason}` : null,
  ].filter(Boolean);
  return (
    <Banner
      tone={tone}
      title={outcome.clean ? "DAG abgeschlossen" : "DAG nicht sauber abgeschlossen"}
      message={parts.join(" · ")}
      hint={
        res.needs_human
          ? "Der Lauf hat die Budget-Grenze erreicht und wartet auf eine menschliche Entscheidung."
          : !outcome.clean
            ? "Nur „completed“ gilt als Erfolg. Pausierte Läufe über „Runs & Checkpoints“ fortsetzen."
            : undefined
      }
      onDismiss={onDismiss}
    />
  );
}

export function TemplatesTab({ state, onRun, onDelete, onImport, onEdit }: TemplatesTabProps) {
  const [dagRaw, setDagRaw] = useState("");
  const [dagRunId, setDagRunId] = useState("");
  const parsed = useMemo(() => (dagRaw.trim() ? parseDag(dagRaw) : null), [dagRaw]);
  const spec = useDagSpecTools();

  return (
    <div className="space-y-3">
      {state.actionError && <ErrorBanner error={state.actionError} onDismiss={() => state.setActionError(null)} />}
      {state.saveError && <ErrorBanner error={state.saveError} />}
      {state.deleteError && <ErrorBanner error={state.deleteError} />}
      {state.runOutcome && <TemplateRunBanner res={state.runOutcome.response} />}
      {state.dagOutcome && (
        <DagRunBanner outcome={state.dagOutcome} onDismiss={state.clearDagOutcome} />
      )}

      <TemplateListPanel
        templates={state.templates}
        categories={state.categories}
        isLoading={state.isLoading}
        error={state.error}
        onReload={() => void state.reload()}
        onRun={onRun}
        onDelete={onDelete}
        onImport={onImport}
        onEdit={onEdit}
      />

      <Panel
        title="Ad-hoc-DAG"
        description="Direkter Aufruf von POST /api/v2/workflows/dag/run. Der Body besteht genau aus „dag“ und optional „run_id“ — es gibt bewusst keine Felder für Trockenlauf oder Gate-Freigaben."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={spec.busy || !parsed?.ok}
              onClick={() => {
                if (!parsed?.ok) return;
                void spec.run(parsed.value);
              }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {spec.busy ? "Prüft…" : "Spec prüfen & Mermaid"}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={state.isDagRunning || !parsed?.ok}
              onClick={() => {
                if (!parsed?.ok) return;
                void state.runDag(parsed.value, dagRunId.trim() || undefined);
              }}
            >
              <Play className="w-3.5 h-3.5" />
              {state.isDagRunning ? "Läuft…" : "DAG starten"}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div>
            <label
              htmlFor="wf-dag-json"
              className="mb-1 block text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              DAG-Definition (JSON)
            </label>
            <textarea
              id="wf-dag-json"
              value={dagRaw}
              onChange={(e) => setDagRaw(e.target.value)}
              spellCheck={false}
              rows={9}
              placeholder={DAG_PLACEHOLDER}
              className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 font-mono font-sans! text-xs leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>
          <div className="space-y-2">
            <div>
              <label
                htmlFor="wf-dag-run-id"
                className="mb-1 block text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Run-ID (optional)
              </label>
              <Input
                id="wf-dag-run-id"
                value={dagRunId}
                onChange={(e) => setDagRunId(e.target.value)}
                placeholder="leer = generiert"
              />
            </div>
            <p className="text-xs leading-snug text-[var(--text-muted)]">
              Eine eigene Run-ID macht den Lauf idempotent: existiert sie bereits, antwortet der Server mit{" "}
              <code className="font-mono font-sans!">already_running</code> statt zu doppeln.
            </p>
            {parsed && !parsed.ok && <Banner tone="danger" title="DAG ungültig" message={parsed.error} />}
            {parsed?.ok && Array.isArray(parsed.value.nodes) && (
              <div className="flex items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)]">
                <Workflow className="w-3 h-3" />
                {parsed.value.nodes.length} Knoten erkannt
              </div>
            )}
          </div>
        </div>

        {spec.error && (
          <ErrorBanner error={spec.error} onDismiss={() => spec.setError(null)} />
        )}
        {spec.report && <DagSpecPanel report={spec.report} />}
      </Panel>

      {state.runOutcome && (
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-sans! uppercase tracking-wider text-[var(--text-muted)]">Letzter Status</span>
          <StatusPill status={state.runOutcome.response.status} />
        </div>
      )}
    </div>
  );
}
