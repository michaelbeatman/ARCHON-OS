/**
 * Governance- und Aufwandsfelder im Aufgabenfenster (Legacy `#ops-detail-soul-mode`
 * bis `#ops-detail-require-hitl`): SOUL-Tiefe, Reasoning, Tool-Profil,
 * Token-Budget und HITL-Gate. Gespeichert wird im Sidecar ueber
 * `POST /api/operations/kanban/meta` (kind=task).
 */

import { useState } from "react";
import { Button } from "@/components/ui";
import type { KanbanTask } from "@/lib/api";
import { cn } from "@/lib/cn";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import {
  buildGovernanceMeta,
  governanceDirty,
  governanceDraft,
  type GovernanceDraft,
  type TaskMetaPatch,
} from "@/views/operations/TaskDetailModel";

export interface TaskDetailGovernanceProps {
  task: KanbanTask;
  busy: boolean;
  disabled?: boolean;
  onMeta: (meta: TaskMetaPatch) => void;
}

const SOUL_OPTIONS = [
  { value: "compact", label: "Standard (~3k)" },
  { value: "pro", label: "Pro (~6.8k)" },
  { value: "full", label: "Full-SOUL" },
];

const REASONING_OPTIONS = [
  { value: "", label: "Auto (Agenten-Standard)" },
  { value: "off", label: "Aus (0 Tok)" },
  { value: "minimal", label: "Minimal (~1k Tok)" },
  { value: "low", label: "Niedrig (~2k Tok)" },
  { value: "medium", label: "Mittel (~4k Tok)" },
  { value: "high", label: "Hoch (~8k Tok)" },
  { value: "max", label: "Maximal (~16k Tok)" },
];

const TOOL_OPTIONS = [
  { value: "standard", label: "Standard (Profil)" },
  { value: "research", label: "Nur Recherche & Web" },
  { value: "code", label: "Code & Terminal" },
  { value: "erp", label: "ERP & Finanzen" },
  { value: "readonly", label: "Nur Lesen (Read-Only)" },
];

export function TaskDetailGovernance({ task, busy, disabled = false, onMeta }: TaskDetailGovernanceProps) {
  const [draft, setDraft] = useState<GovernanceDraft>(() => governanceDraft(task));
  const frozen = busy || disabled;
  const dirty = governanceDirty(draft, task);
  const patch = (changes: Partial<GovernanceDraft>) => setDraft((prev) => ({ ...prev, ...changes }));

  return (
    <section className="flex flex-col gap-3.5 rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold">Aufwand & Steuerung</h3>
        <Button
          size="sm"
          variant="primary"
          disabled={frozen || !dirty}
          onClick={() => onMeta(buildGovernanceMeta(draft))}
        >
          Speichern
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TaskField label="SOUL-Tiefe" htmlFor="task-soul-mode">
          <select
            id="task-soul-mode"
            value={draft.soul_mode}
            disabled={frozen}
            onChange={(e) => patch({ soul_mode: e.target.value })}
            className={cn(FIELD_CLASS, "cursor-pointer disabled:cursor-default")}
          >
            {SOUL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </TaskField>
        <TaskField label="Reasoning" htmlFor="task-reasoning">
          <select
            id="task-reasoning"
            value={draft.reasoning_effort}
            disabled={frozen}
            onChange={(e) => patch({ reasoning_effort: e.target.value })}
            className={cn(FIELD_CLASS, "cursor-pointer disabled:cursor-default")}
          >
            {REASONING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </TaskField>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TaskField label="Tool-Profil" htmlFor="task-tool-preset">
          <select
            id="task-tool-preset"
            value={draft.tool_preset}
            disabled={frozen}
            onChange={(e) => patch({ tool_preset: e.target.value })}
            className={cn(FIELD_CLASS, "cursor-pointer disabled:cursor-default")}
          >
            {TOOL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </TaskField>
        <TaskField label="Token-Budget" htmlFor="task-token-budget">
          <input
            id="task-token-budget"
            type="number"
            min={0}
            step={1000}
            value={draft.token_budget}
            disabled={frozen}
            onChange={(e) => patch({ token_budget: e.target.value })}
            placeholder="Max Tok"
            className={FIELD_CLASS}
          />
        </TaskField>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[13px] select-none">
        <input
          type="checkbox"
          checked={draft.require_hitl}
          disabled={frozen}
          onChange={(e) => patch({ require_hitl: e.target.checked })}
          className="h-4 w-4 cursor-pointer rounded"
        />
        HITL-Gate vor Ausführung
      </label>
    </section>
  );
}
