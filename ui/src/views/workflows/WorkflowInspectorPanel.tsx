/**
 * Rechtes Ablaufplan- & Stations-Inspektor-Panel für den 1:1 Workflow-Matrix-Editor.
 */

import { ChevronRight, SlidersHorizontal, Trash2 } from "lucide-react";

export interface MatrixNode {
  id: string;
  title: string;
  type: string;
  agent_id: string;
  prompt: string;
  tool_preset: string;
  require_hitl: boolean;
  model_override?: string;
  forbidden_tools?: string[];
  timeout_sec?: number;
  retries?: number;
  on_error?: "stop" | "continue";
  output_var?: string;
  params?: Record<string, unknown>;
  x: number;
  y: number;
}

export interface MatrixEdge {
  from: string;
  to: string;
  condition: "on_success" | "always" | "on_failure" | "if_expr";
  label?: string;
}

const AGENT_OPTIONS = [
  "default",
  "research",
  "writer",
  "qa",
  "engineer",
  "analyst",
  "security",
  "executive_decision_architect",
];

export interface WorkflowInspectorPanelProps {
  selectedNode: MatrixNode | null;
  selectedEdge: MatrixEdge | null;
  scheduleCount: number;
  onUpdateNode: (id: string, patch: Partial<MatrixNode>) => void;
  onDeleteNode: (id: string) => void;
  onUpdateEdge: (from: string, to: string, patch: Partial<MatrixEdge>) => void;
  onDeleteEdge: (from: string, to: string) => void;
  onClearWorkflow: () => void;
  onOpenSchedules: () => void;
  onOpenTemplates: () => void;
  onOpenStationConfig?: (id: string) => void;
}

export function WorkflowInspectorPanel({
  selectedNode,
  selectedEdge,
  scheduleCount,
  onUpdateNode,
  onDeleteNode,
  onUpdateEdge,
  onDeleteEdge,
  onClearWorkflow,
  onOpenSchedules,
  onOpenTemplates,
  onOpenStationConfig,
}: WorkflowInspectorPanelProps) {
  return (
    <aside className="w-[290px] shrink-0 border-l border-[var(--border-subtle)] bg-[var(--surface-card)] flex flex-col overflow-y-auto p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Ablaufplan
        </span>
        <button
          type="button"
          onClick={onClearWorkflow}
          className="text-xs font-medium text-[var(--ds-danger)] hover:text-[var(--ds-danger)] cursor-pointer"
        >
          Löschen
        </button>
      </div>

      <p className="text-xs text-[var(--text-muted)] leading-snug">
        Name &amp; Beschreibung in der Kopfzeile bearbeitbar.
      </p>

      <button
        type="button"
        onClick={() => (selectedNode && onOpenStationConfig ? onOpenStationConfig(selectedNode.id) : onOpenTemplates())}
        className="w-full py-2 px-3 rounded-xl border border-[var(--ds-border)] dark:border-[var(--ds-border)]/60 bg-[var(--ds-bg-subtle)]/70 dark:bg-[var(--ds-bg-subtle)]/30 hover:bg-[var(--ds-bg-subtle)]/80 text-[var(--ds-accent)] dark:text-[var(--ds-accent)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>{selectedNode ? "Station vollständig konfigurieren" : "Vorlagen & DAG öffnen"}</span>
      </button>

      {selectedNode ? (
        <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--ds-accent)] font-bold">
              Station: {selectedNode.type}
            </span>
            <button
              type="button"
              onClick={() => onDeleteNode(selectedNode.id)}
              title="Station entfernen"
              className="p-1 rounded hover:bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Titel</span>
            <input
              type="text"
              value={selectedNode.title}
              onChange={(e) => onUpdateNode(selectedNode.id, { title: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs text-[var(--text-primary)]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Agent / Rolle</span>
            <select
              value={selectedNode.agent_id}
              onChange={(e) => onUpdateNode(selectedNode.id, { agent_id: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs font-mono font-sans! text-[var(--text-primary)]"
            >
              {AGENT_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Tool-Preset</span>
            <select
              value={selectedNode.tool_preset}
              onChange={(e) => onUpdateNode(selectedNode.id, { tool_preset: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs font-mono font-sans! text-[var(--text-primary)]"
            >
              <option value="minimal">minimal (Nur Lesen)</option>
              <option value="research">research (Web + Lesen + Browser)</option>
              <option value="coding">coding (Lesen + Schreiben + Shell)</option>
              <option value="full">full (Alle erlaubten Tools)</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Prompt / Arbeitsauftrag</span>
            <textarea
              rows={5}
              value={selectedNode.prompt}
              onChange={(e) => onUpdateNode(selectedNode.id, { prompt: e.target.value })}
              placeholder="Was soll diese Station genau erarbeiten?"
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs text-[var(--text-primary)] resize-y"
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={selectedNode.require_hitl}
              onChange={(e) => onUpdateNode(selectedNode.id, { require_hitl: e.target.checked })}
              className="accent-[var(--ds-accent)]"
            />
            <span>HITL-Freigabe (Passkey / FIDO2) erzwingen</span>
          </label>
        </div>
      ) : selectedEdge ? (
        <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--ds-accent)] font-bold">
              Verbindung: {selectedEdge.from} → {selectedEdge.to}
            </span>
            <button
              type="button"
              onClick={() => onDeleteEdge(selectedEdge.from, selectedEdge.to)}
              title="Verbindung entfernen"
              className="p-1 rounded hover:bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Bedingung</span>
            <select
              value={selectedEdge.condition}
              onChange={(e) =>
                onUpdateEdge(selectedEdge.from, selectedEdge.to, {
                  condition: e.target.value as MatrixEdge["condition"],
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs font-mono font-sans! text-[var(--text-primary)]"
            >
              <option value="on_success">bei Erfolg (on_success)</option>
              <option value="always">immer (always)</option>
              <option value="on_failure">bei Fehler (on_failure)</option>
              <option value="if_expr">bedingt (if_expr)</option>
            </select>
          </label>
        </div>
      ) : (
        <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)] leading-relaxed">
          Station oder Verbindungslinie anklicken, um Prompt, Tools, Verbote oder Bedingungen einzustellen.
        </div>
      )}

      <div className="pt-3 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onOpenSchedules}
          className="w-full flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--ds-accent)] py-1 cursor-pointer"
        >
          <span>Cron-Zeitplan &amp; Watchdog-Trigger ({scheduleCount} aktiv)</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
}
