/** Angaben vor dem Start einer Vorlage, mit Kosten. Genutzt neben der Vorlage und im Dialog des Editors. */

import { useState } from "react";
import { Coins, Play } from "lucide-react";
import { Button, Fold, Hint, Input, Modal } from "@/components/ui";
import { TaskField, TaskSwitch } from "@/views/operations/NewTaskParts";
import type { TemplateRunPayload, WorkflowRunSummary, WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";
import { cleanTitle, costHint, startQuestions, startValues, stepsText } from "./templateText";

export interface StartDraft {
  inputs: Record<string, string>;
  webhook: string;
  tasksOnly: boolean;
}

export const startDraft = (tpl: WorkflowTemplate): StartDraft => ({ inputs: startValues(tpl), webhook: "", tasksOnly: false });

export const toRunPayload = (draft: StartDraft): TemplateRunPayload => ({
  inputs: draft.inputs,
  n8n_webhook_url: draft.webhook.trim() || null,
  execute: !draft.tasksOnly,
});

export function StartFields({ template, runs, draft, onChange }: { template: WorkflowTemplate; runs: ReadonlyArray<WorkflowRunSummary>; draft: StartDraft; onChange: (next: StartDraft) => void }) {
  const set = (key: string, value: string) => onChange({ ...draft, inputs: { ...draft.inputs, [key]: value } });
  return (
    <div className="space-y-4">
      {startQuestions(template).map((row) =>
        row.type === "boolean" ? (
          <TaskSwitch key={row.key} label={row.label} description="" checked={draft.inputs[row.key] === "true"} onChange={(on) => set(row.key, String(on))} />
        ) : (
          <TaskField key={row.key} label={row.label} htmlFor={`wf-start-${row.key}`}>
            <Input id={`wf-start-${row.key}`} value={draft.inputs[row.key] ?? ""} placeholder={row.placeholder} onChange={(e) => set(row.key, e.target.value)} />
          </TaskField>
        ),
      )}
      <Hint icon={<Coins />}>{costHint(template, runs).text}</Hint>
      <Fold label="Weitere Möglichkeiten">
        <div className="space-y-4">
          <TaskSwitch
            label="Nur Aufgaben anlegen"
            description="Legt die Schritte im Kanban an, ohne sie laufen zu lassen"
            checked={draft.tasksOnly}
            onChange={(tasksOnly) => onChange({ ...draft, tasksOnly })}
          />
          <TaskField label="n8n beim Start benachrichtigen" htmlFor="wf-start-hook" hint={template.n8n_webhook_hint ? `Leer heißt: ${template.n8n_webhook_hint}` : "Webhook-Adresse aus n8n, leer lassen für keine Nachricht"}>
            <Input id="wf-start-hook" value={draft.webhook} placeholder="https://" onChange={(e) => onChange({ ...draft, webhook: e.target.value })} />
          </TaskField>
        </div>
      </Fold>
    </div>
  );
}

export function StartButton({ draft, busy, onClick }: { draft: StartDraft; busy: boolean; onClick: () => void }) {
  return (
    <Button variant="primary" disabled={busy} onClick={onClick}>
      <Play className="h-4 w-4" />
      {busy ? "Starte …" : draft.tasksOnly ? "Aufgaben anlegen" : "Starten"}
    </Button>
  );
}

export function StartDialog({ template, runs, busy, error, onStart, onClose }: { template: WorkflowTemplate; runs: ReadonlyArray<WorkflowRunSummary>; busy: boolean; error: WfError | null; onStart: (payload: TemplateRunPayload) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(() => startDraft(template));
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title={`„${cleanTitle(template)}“ starten`}
      subtitle={stepsText(template)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <StartButton draft={draft} busy={busy} onClick={() => onStart(toRunPayload(draft))} />
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Hint tone="bad">{error.message}</Hint> : null}
        <StartFields template={template} runs={runs} draft={draft} onChange={setDraft} />
      </div>
    </Modal>
  );
}
