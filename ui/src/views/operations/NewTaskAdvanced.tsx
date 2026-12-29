/** Aufklappbarer Bereich „Erweitert“ im Dialog „Neue Aufgabe“. */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { ProviderModelPicker } from "@/components/ui";
import { cn } from "@/lib/cn";
import { truncate } from "@/views/operations/format";
import {
  TASK_CRON_OPTIONS,
  TASK_FIELDS_READY,
  TASK_REASONING_OPTIONS,
  TASK_TEAMS,
  TASK_TOOL_PRESETS,
  supportsReasoning,
  type NewTaskDraft,
  type ToolPreset,
} from "./newTaskModel";
import { TaskSelect, TaskSwitch } from "./NewTaskParts";

export interface ExistingTaskRef {
  id: string;
  title: string;
}

export interface NewTaskAdvancedProps {
  draft: NewTaskDraft;
  existingTasks: ReadonlyArray<ExistingTaskRef>;
  onPatch: (patch: Partial<NewTaskDraft>) => void;
  onTeamChange: (teamId: string) => void;
}

const MODEL_OPTIONS = [
  { id: "auto", label: "Automatisch" },
  { id: "custom", label: "Selbst wählen" },
] as const;

const TEAM_OPTIONS = [{ id: "", label: "Alle Teams" }, ...TASK_TEAMS];

/** Einzeiler neben „Erweitert“, solange der Bereich zugeklappt ist. */
export function summarizeAdvanced(draft: NewTaskDraft): string {
  const team = TASK_TEAMS.find((entry) => entry.id === draft.team_id);
  const parts = [draft.model_override ? `Modell ${truncate(draft.model_override, 32)}` : "Modell automatisch"];
  if (TASK_FIELDS_READY.cron_schedule) {
    parts.push((TASK_CRON_OPTIONS.find((o) => o.id === draft.cron_schedule) ?? TASK_CRON_OPTIONS[0]).label);
  }
  if (team) parts.push(team.label.replace(/^\d+\.\s*/, ""));
  parts.push(draft.decompose ? "in Teilaufgaben" : "eine Aufgabe");
  return parts.join(" · ");
}

export function NewTaskAdvanced({ draft, existingTasks, onPatch, onTeamChange }: NewTaskAdvancedProps) {
  const [open, setOpen] = useState(false);
  const [customModel, setCustomModel] = useState(false);
  const pickModel = customModel || Boolean(draft.model_override);

  return (
    <section className="border-t border-[var(--ds-border)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center gap-2.5 py-3.5 text-left text-[13px] font-semibold text-[var(--ds-text-primary)]"
      >
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !open && "-rotate-90")} />
        Erweitert
        {!open && (
          <span className="ml-auto truncate text-xs font-normal text-[var(--ds-text-muted)]">{summarizeAdvanced(draft)}</span>
        )}
      </button>

      {open && (
        <div className="grid gap-4 pb-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TaskSelect
              id="ops-task-model"
              label="Modell"
              value={pickModel ? "custom" : "auto"}
              options={MODEL_OPTIONS}
              hint={pickModel ? undefined : "Archon wählt passend zur Aufgabe"}
              onChange={(mode) => {
                setCustomModel(mode === "custom");
                onPatch({ provider_override: mode === "custom" ? "omniroute" : "", model_override: "" });
              }}
            />
            {TASK_FIELDS_READY.reasoning_effort && supportsReasoning(draft) && (
              <TaskSelect
                id="ops-task-reasoning"
                label="Denkaufwand"
                value={draft.reasoning_effort}
                options={TASK_REASONING_OPTIONS}
                onChange={(reasoning_effort) => onPatch({ reasoning_effort })}
              />
            )}
            <TaskSelect
              id="ops-task-team"
              label="Team"
              value={draft.team_id}
              options={TEAM_OPTIONS}
              hint={draft.team_id && !draft.assignee ? "Die Teamleitung übernimmt die Aufgabe" : undefined}
              onChange={onTeamChange}
            />
            {TASK_FIELDS_READY.cron_schedule && (
              <TaskSelect
                id="ops-task-cron"
                label="Wiederholen"
                value={draft.cron_schedule}
                options={TASK_CRON_OPTIONS}
                hint={draft.cron_schedule ? "Startet von selbst. Endet, wenn du diese Aufgabe archivierst." : undefined}
                onChange={(cron_schedule) => onPatch({ cron_schedule })}
              />
            )}
            {TASK_FIELDS_READY.depends_on && (
              <TaskSelect
                id="ops-task-depends"
                label="Wartet auf"
                value={draft.depends_on}
                options={[
                  { id: "", label: "Keine andere Aufgabe" },
                  ...existingTasks.map((task) => ({ id: task.id, label: truncate(task.title, 60) })),
                ]}
                hint={draft.depends_on ? "Startet von selbst, sobald die andere Aufgabe erledigt ist." : undefined}
                onChange={(depends_on) => onPatch({ depends_on })}
              />
            )}
            {TASK_FIELDS_READY.tool_preset && (
              <TaskSelect
                id="ops-task-tools"
                label="Werkzeuge"
                value={draft.tool_preset}
                options={TASK_TOOL_PRESETS}
                onChange={(value) => onPatch({ tool_preset: value as ToolPreset })}
              />
            )}
          </div>

          {pickModel && (
            <ProviderModelPicker
              className="[&_*]:font-sans!"
              placement="top"
              provider={draft.provider_override}
              model={draft.model_override}
              onChange={({ provider, model }) =>
                // Ein Modell des alten Anbieters passt nicht zum neuen.
                onPatch({ provider_override: provider, model_override: provider === draft.provider_override ? model : "" })
              }
            />
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TaskSwitch
              label="In Teilaufgaben zerlegen"
              description="Der Chef-Agent verteilt die Arbeit auf mehrere Agenten"
              checked={draft.decompose}
              onChange={(decompose) => onPatch({ decompose })}
            />
            {TASK_FIELDS_READY.allow_autonomous_hiring && (
              <TaskSwitch
                label="Helfer anlegen erlauben"
                description="Bei Bedarf entstehen Agenten auf Zeit"
                checked={draft.allow_autonomous_hiring}
                onChange={(allow_autonomous_hiring) => onPatch({ allow_autonomous_hiring })}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
