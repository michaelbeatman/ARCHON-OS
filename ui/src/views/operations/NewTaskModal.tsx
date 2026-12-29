/**
 * Dialog „Neue Aufgabe“: links das Ziel, rechts wer es bis wann macht, alles
 * Seltene unter „Erweitert“. Welche Felder schon wirken, steht in
 * `TASK_FIELDS_READY` (`newTaskModel.ts`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button, ConfirmDialog } from "@/components/ui";
import { apiFetch, type AgentProfile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { TASKS_API, type TFn } from "@/views/operations/shared";
import { NewTaskAdvanced, type ExistingTaskRef } from "./NewTaskAdvanced";
import { NewTaskAgentPicker } from "./NewTaskAgentPicker";
import {
  EMPTY_NEW_TASK_DRAFT,
  TASK_FIELDS_READY,
  TASK_PRIORITIES,
  buildTaskCreatePayload,
  filterProfilesByTeam,
  parseEuro,
  type NewTaskDraft,
} from "./newTaskModel";
import { FIELD_CLASS, TaskField, TaskSwitch } from "./NewTaskParts";
import { NewTaskPromptBox } from "./NewTaskPromptBox";
import { NewTaskTemplates } from "./NewTaskTemplates";

export interface NewTaskModalProps {
  open: boolean;
  initialTitle?: string;
  initialBody?: string;
  initialAssignee?: string;
  /** Gesetzt, wenn die Aufgabe zu einem Projekt gehören soll. */
  projectTitle?: string;
  profiles: readonly AgentProfile[];
  busy: boolean;
  /** Letzter Fehler des Aufrufers; erscheint nach einem misslungenen Anlegen. */
  error?: string | null;
  promptStudio?: boolean;
  t: TFn;
  onClose: () => void;
  /** `true`, wenn die Aufgabe angelegt wurde. */
  onCreate: (payload: Record<string, unknown>) => Promise<boolean>;
}

export function NewTaskModal({ open, ...props }: NewTaskModalProps) {
  // Erst beim Öffnen einhängen: So beginnt jeder Aufruf leer, und nachgeladene
  // Profile setzen bereits getippten Text nicht mehr zurück.
  return open ? <NewTaskForm {...props} /> : null;
}

export async function uploadAttachment(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/chat/upload", { method: "POST", body: form });
  const data = res.ok ? ((await res.json()) as { path?: string }) : null;
  if (!data?.path) throw new Error("upload_failed");
  return data.path;
}

/** Bestehende Aufgaben für „Wartet auf“, sobald das Feld wirkt. */
function useExistingTasks(): ExistingTaskRef[] {
  const [tasks, setTasks] = useState<ExistingTaskRef[]>([]);
  useEffect(() => {
    if (!TASK_FIELDS_READY.depends_on) return;
    let alive = true;
    apiFetch<{ columns?: Record<string, Array<{ id?: string; title?: string }>> }>(TASKS_API)
      .then((res) => {
        if (!alive) return;
        const openTasks = Object.entries(res?.columns ?? {})
          .filter(([column, items]) => column !== "archived" && column !== "done" && Array.isArray(items))
          .flatMap(([, items]) => items);
        setTasks(openTasks.flatMap(({ id, title }) => (id ? [{ id, title: title || id }] : [])));
      })
      .catch(() => {
        /* Ohne Liste bleibt „Keine andere Aufgabe“ wählbar. */
      });
    return () => {
      alive = false;
    };
  }, []);
  return tasks;
}

/** Esc fragt nach, außer ein Menü oder ein anderer Dialog liegt darüber. */
function useEscape(cardRef: React.RefObject<HTMLDivElement | null>, onEscape: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const card = cardRef.current;
      if (event.key !== "Escape" || !card) return;
      const box = card.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 20);
      if (!card.contains(top) || card.querySelector('[data-popup-open="true"], .os-input[aria-expanded="true"]')) return;
      // Erst nach diesem Tastendruck, sonst schließt er die Rückfrage gleich wieder.
      window.setTimeout(onEscape, 0);
    };
    // Vor den Handlern der Menüs, sonst sind diese schon zu, wenn wir nachsehen.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cardRef, onEscape]);
}

function NewTaskForm({
  initialTitle = "",
  initialBody = "",
  initialAssignee = "",
  projectTitle,
  profiles,
  busy,
  error,
  promptStudio = true,
  t,
  onClose,
  onCreate,
}: Omit<NewTaskModalProps, "open">) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [initial] = useState<NewTaskDraft>(() => ({
    ...EMPTY_NEW_TASK_DRAFT,
    title: initialTitle,
    body: initialBody,
    assignee: initialAssignee,
  }));
  const [draft, setDraft] = useState(initial);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<"upload" | "create" | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const existingTasks = useExistingTasks();

  const patchDraft = useCallback((patch: Partial<NewTaskDraft>) => setDraft((prev) => ({ ...prev, ...patch })), []);

  const dirty = attachment !== null || JSON.stringify(draft) !== JSON.stringify(initial);
  const working = busy || saving;
  const requestClose = useCallback(() => {
    if (working) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }, [dirty, onClose, working]);
  useEscape(cardRef, requestClose);

  const teamProfiles = useMemo(() => filterProfilesByTeam(profiles, draft.team_id), [profiles, draft.team_id]);

  const changeTeam = (team_id: string) => {
    const stillThere = filterProfilesByTeam(profiles, team_id).some((p) => p.id === draft.assignee);
    patchDraft({ team_id, assignee: stillThere ? draft.assignee : "" });
  };

  const badCostLimit =
    TASK_FIELDS_READY.cost_limit_eur && draft.cost_limit_eur.trim() !== "" && parseEuro(draft.cost_limit_eur) === null;
  const canSubmit = Boolean(draft.title.trim()) && !working && !badCostLimit;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setFailure(null);
    let step: "upload" | "create" = "upload";
    try {
      const path = attachment ? await uploadAttachment(attachment) : null;
      step = "create";
      if (!(await onCreate(buildTaskCreatePayload(draft, path)))) setFailure("create");
    } catch {
      setFailure(step);
    } finally {
      setSaving(false);
    }
  };

  const failureText = {
    upload: "Der Anhang konnte nicht hochgeladen werden. Die Aufgabe wurde nicht angelegt.",
    create: `Die Aufgabe konnte nicht angelegt werden.${error ? ` ${error}` : ""}`,
  };

  return (
    <>
      <div
        id="ops-new-task-modal"
        className="archon-modal-shade fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ops-new-task-heading"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <div
          ref={cardRef}
          id="ops-new-task-modal-card"
          className="flex max-h-[92vh] w-full max-w-[1000px] flex-col overflow-hidden rounded-[16px] bg-[var(--ds-bg-surface)] text-[14px] text-[var(--ds-text-primary)] shadow-[0_20px_40px_rgba(15,23,42,.24)]"
        >
          <header className="flex shrink-0 items-start justify-between gap-4 px-7 pt-5 pb-1.5">
            <div>
              <h2 id="ops-new-task-heading" className="text-[24px]! leading-tight font-medium! tracking-[-0.5px]">
                {t("ui.new_task.title", "Neue Aufgabe")}
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--ds-text-muted)]">
                {projectTitle ? `Für das Projekt „${projectTitle}“. ` : ""}
                {t("ui.new_task.subtitle", "Beschreib das Ziel. Alles Weitere stellt Archon selbst ein.")}
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label={t("view.operations.action_close", "Schließen")}
              className="cursor-pointer rounded-[8px] p-2 text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-7">
            <div className="grid grid-cols-1 gap-7 pt-4 pb-5 md:grid-cols-[minmax(0,1fr)_300px]">
              <div className="flex flex-col gap-4">
                <TaskField label="Titel" htmlFor="ops-task-title">
                  <input
                    id="ops-task-title"
                    type="text"
                    autoFocus
                    value={draft.title}
                    onChange={(e) => patchDraft({ title: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
                    }}
                    placeholder="Zum Beispiel: Konkurrenzanalyse für das erste Quartal"
                    className={FIELD_CLASS}
                  />
                </TaskField>
                <TaskField label="Was soll dabei herauskommen?" htmlFor="ops-task-body">
                  <NewTaskPromptBox
                    draft={draft}
                    onPatch={patchDraft}
                    attachment={attachment}
                    onAttachmentChange={setAttachment}
                    onSubmitShortcut={() => void submit()}
                    promptStudio={promptStudio}
                  />
                </TaskField>
                {TASK_FIELDS_READY.require_hitl && (
                  <TaskSwitch
                    label="Vor dem Start freigeben"
                    description="Die Aufgabe beginnt erst, wenn du zugestimmt hast"
                    checked={draft.require_hitl}
                    onChange={(require_hitl) => patchDraft({ require_hitl })}
                  />
                )}
              </div>

              <div className="flex flex-col gap-4">
                <TaskField label="Wer macht es?">
                  <NewTaskAgentPicker
                    profiles={teamProfiles}
                    value={draft.assignee}
                    autoHint={draft.team_id ? "Die Teamleitung übernimmt" : "Archon sucht den passenden Agenten"}
                    onChange={(assignee) => patchDraft({ assignee })}
                  />
                </TaskField>
                <TaskField label="Priorität">
                  <div role="radiogroup" aria-label="Priorität" className="flex rounded-[10px] bg-[var(--ds-bg-subtle)] p-[3px]">
                    {TASK_PRIORITIES.map((priority) => {
                      const active = draft.priority === priority.id;
                      return (
                        <button
                          key={priority.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => patchDraft({ priority: priority.id })}
                          className={cn(
                            "flex-1 cursor-pointer rounded-[8px] py-1.5 text-[13px]",
                            active
                              ? "bg-[var(--ds-bg-surface)] font-semibold shadow-[0_1px_3px_rgba(15,23,42,.15)]"
                              : "text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
                          )}
                        >
                          {priority.label}
                        </button>
                      );
                    })}
                  </div>
                </TaskField>
                <div className={cn("grid gap-3", TASK_FIELDS_READY.cost_limit_eur && "grid-cols-2")}>
                  <TaskField label="Fällig" htmlFor="ops-task-due">
                    <input
                      id="ops-task-due"
                      type="date"
                      value={draft.due_date}
                      onChange={(e) => patchDraft({ due_date: e.target.value })}
                      className={FIELD_CLASS}
                    />
                  </TaskField>
                  {TASK_FIELDS_READY.cost_limit_eur && (
                    <TaskField label="Kostenlimit" htmlFor="ops-task-cost" hint={badCostLimit ? "Bitte so eingeben: 1,50" : undefined}>
                      <div className="relative">
                        <input
                          id="ops-task-cost"
                          inputMode="decimal"
                          value={draft.cost_limit_eur}
                          onChange={(e) => patchDraft({ cost_limit_eur: e.target.value })}
                          placeholder="0,75"
                          aria-invalid={badCostLimit}
                          className={cn(FIELD_CLASS, "pr-8!")}
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[var(--ds-text-muted)]">€</span>
                      </div>
                    </TaskField>
                  )}
                </div>
              </div>
            </div>

            <NewTaskAdvanced draft={draft} existingTasks={existingTasks} onPatch={patchDraft} onTeamChange={changeTeam} />
          </div>

          {failure && (
            <p role="alert" className="shrink-0 px-7 pb-3 text-[13px] font-medium text-[var(--ds-danger)]">
              {failureText[failure]}
            </p>
          )}

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--ds-border)] px-7 py-3.5">
            <NewTaskTemplates draft={draft} onApply={setDraft} />
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={requestClose}
                disabled={working}
                className="cursor-pointer rounded-[8px] px-2.5 py-2 text-[14px] text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] disabled:opacity-50"
              >
                {t("view.operations.action_cancel", "Abbrechen")}
              </button>
              <Button variant="primary" size="md" onClick={() => void submit()} disabled={!canSubmit} className="px-4!">
                {working ? "Wird angelegt …" : t("ui.new_task.submit", "Aufgabe anlegen")}
              </Button>
            </div>
          </footer>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={onClose}
        title="Eingaben verwerfen?"
        description="Die Aufgabe ist noch nicht angelegt."
        confirmLabel="Verwerfen"
        cancelLabel="Weiter bearbeiten"
      />
    </>
  );
}
