/**
 * Aufgabenfenster, gleicher Aufbau wie „Neue Aufgabe“: links Auftrag, Ergebnis und Verlauf,
 * rechts die Eigenschaften, unten immer ein Feld zum Schreiben.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle, Copy, ExternalLink, Pencil, ThumbsDown, ThumbsUp, Workflow, X } from "lucide-react";
import { Button, ConfirmDialog, Skeleton } from "@/components/ui";
import { MarkdownView } from "@/components/ui/MarkdownView";
import { plainOutput } from "@/lib/plainOutput";
import { Facts } from "@/views/foryou/CardPane";
import type { AgentProfile, KanbanTask, KanbanTaskDetailResponse } from "@/lib/api";
import { euro } from "@/views/dashboard/format";
import { retryForYou } from "@/lib/api/forYou";
import { assigneeLabel, formatMoment, taskTitle } from "@/views/operations/format";
import { type TFn } from "@/views/operations/shared";
import { TaskComposer } from "@/views/operations/TaskComposer";
import { TaskHistory } from "@/views/operations/TaskHistory";
import { TaskDetailArchive } from "@/views/operations/TaskDetailArchive";
import { useChatResult } from "@/views/operations/TaskDetailChatFallback";
import { TaskDetailDecision } from "@/views/operations/TaskDetailDecision";
import { FeedbackStatus } from "@/views/operations/TaskDetailFeedback";
import { TaskDetailGovernance } from "@/views/operations/TaskDetailGovernance";
import { isArchivedStatus, type TaskMetaPatch } from "@/views/operations/TaskDetailModel";
import { TaskDetailProject } from "@/views/operations/TaskDetailProject";
import { TaskDetailQualityGate } from "@/views/operations/TaskDetailQualityGate";
import { statusLabel, TaskProperties } from "@/views/operations/TaskProperties";
import { VoiceOverStudioModal } from "@/views/operations/VoiceOverStudioModal";
import { WorkflowScriptReview } from "@/views/operations/WorkflowScriptReview";
import {
  extractWorkflowTemplateFromText,
  saveExtractedWorkflowTemplate,
} from "@/views/operations/workflowDeliverable";

export interface TaskDetailDrawerProps {
  taskId: string | null;
  detail: KanbanTaskDetailResponse | null;
  profiles: readonly AgentProfile[];
  loading: boolean;
  busy: boolean;
  error?: string | null;
  t: TFn;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onStatusChange: (status: string) => void;
  onComment: (body: string) => Promise<boolean>;
  onRework: (task: KanbanTask, text: string) => Promise<boolean>;
  onRate: (task: KanbanTask, good: boolean, correction: string) => Promise<boolean>;
  onEdit: (changes: Record<string, unknown>) => Promise<boolean>;
  onMeta: (meta: TaskMetaPatch) => void;
  onCopy: (task: KanbanTask) => void;
  onQualityReview: () => void;
  onApprove: (taskId: string) => void;
  onDecide?: (taskId: string, decision: "approve" | "reject") => void;
  onHitl: (taskId: string, action: "retry" | "abort") => void;
  onArchive: (taskId: string) => void;
}

export function TaskDetailDrawer({ taskId, ...props }: TaskDetailDrawerProps) {
  // Je Aufgabe neu einhängen, damit angefangene Eingaben nicht in die nächste rutschen.
  return taskId ? <TaskWindow key={taskId} taskId={taskId} {...props} /> : null;
}

function TaskWindow(props: TaskDetailDrawerProps & { taskId: string }) {
  const { taskId, detail, loading, busy, error, t, onClose } = props;
  const cardRef = useRef<HTMLDivElement>(null);
  const [voOpen, setVoOpen] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [composerFocus, setComposerFocus] = useState(0);
  const task = detail?.task;
  const parentId = task?.parent_id?.trim();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const card = cardRef.current;
      if (event.key !== "Escape" || !card) return;
      const box = card.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 20);
      if (card.contains(top)) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const rec = (task ?? {}) as Record<string, unknown>;
  const status = String(task?.status ?? "todo").trim().toLowerCase();
  const archived = isArchivedStatus(status);
  const deliverable = plainOutput(String(rec.result ?? rec.output ?? rec.deliverable ?? rec.last_error ?? ""));
  const decision = task?.decision && typeof task.decision === "object" ? (task.decision as Record<string, unknown>) : null;
  const isWorkflowGate = String(decision?.typ ?? "") === "workflow_hitl_gate";
  const chatFallback = useChatResult(task, !deliverable && Boolean(task) && !archived && !isWorkflowGate);
  const resultText = deliverable || chatFallback || "";
  const decisionStatus = String(decision?.status ?? "offen").trim().toLowerCase();
  const decisionOpen = Boolean(decision) && decisionStatus === "offen";
  const openGate = isWorkflowGate && decisionOpen;
  const canDecide = decision ? decisionOpen : status !== "done" && status !== "archived";
  const name = task ? assigneeLabel(task, t) : "";
  const failedOrder = rec.block_kind === "order_failed" && !archived;
  const cost = Number(task?.cost ?? 0);

  const summary = [
    failedOrder ? "Fehlgeschlagen" : isWorkflowGate && !openGate ? `Entschieden: ${decisionStatus}` : statusLabel(status),
    task?.created_at ? `angelegt ${formatMoment(task.created_at)}` : "",
    cost > 0 ? `bisher ${euro(cost)}` : "",
  ].filter(Boolean);

  return (
    <>
      <div
        className="archon-modal-shade fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ops-task-heading"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          ref={cardRef}
          data-testid="kanban-task-detail-modal"
          className="flex max-h-[94vh] w-full max-w-[1120px] flex-col overflow-hidden rounded-[16px] bg-[var(--ds-bg-surface)] text-[14px] text-[var(--ds-text-primary)] shadow-[0_20px_40px_rgba(15,23,42,.24)]"
        >
          <header className="flex shrink-0 items-start gap-2 px-7 pt-5 pb-1.5">
            <div className="min-w-0 flex-1">
              {parentId && parentId !== taskId ? (
                <Button type="button" variant="ghost" size="sm" disabled={busy || loading} onClick={() => props.onOpenTask(parentId)}>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Zurück zum Parent-Task
                </Button>
              ) : null}
              <h2 id="ops-task-heading" className="truncate text-[22px]! leading-tight font-medium! tracking-[-0.5px]">
                {task ? taskTitle(task) : taskId}
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--ds-text-muted)]" title={taskId}>
                {summary.join(" · ")}
              </p>
            </div>
            {task && !isWorkflowGate ? (
              <Button size="sm" onClick={() => props.onCopy(task)} title="Neue Aufgabe mit denselben Angaben">
                <Copy className="h-3.5 w-3.5" />
                Kopieren
              </Button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label={t("view.operations.action_close", "Schließen")}
              className="cursor-pointer rounded-[8px] p-2 text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)]"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-7">
            {!task ? (
              loading ? (
                <div className="space-y-2.5 py-5">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : (
                <p className="py-6 text-[var(--ds-text-muted)]">{t("ui.operations_kanban.task_load_failed", "Task konnte nicht geladen werden.")}</p>
              )
            ) : (
              <div className="grid grid-cols-1 gap-7 pt-3 pb-4 md:grid-cols-[minmax(0,1fr)_320px]">
                <div className="flex min-w-0 flex-col gap-4">
                  <TaskDetailArchive task={task} />
                  {isWorkflowGate && detail?.workflow_gate_context ? <WorkflowScriptReview gateContext={detail.workflow_gate_context} /> : null}
                  {detail?.workflow_gate_context?.order ? (
                    <Facts entries={(detail.workflow_gate_context.facts ?? []).filter((f) => f.label !== "Auftrag").map((f) => [f.label, f.value] as const)} />
                  ) : null}
                  <Brief
                    task={detail?.workflow_gate_context?.order ? { ...task, body: detail.workflow_gate_context.order.prompt } : task}
                    locked={isWorkflowGate || status === "in_progress" || archived}
                    busy={busy}
                    onEdit={props.onEdit}
                  />
                  {decision && !detail?.workflow_gate_context?.order ? <TaskDetailDecision taskId={taskId} decision={decision} /> : null}
                  <Subtasks items={(detail?.subtasks ?? []) as Array<Record<string, unknown>>} />
                  <WorkflowOffer deliverable={deliverable} busy={busy} onAccepted={() => props.onStatusChange("done")} />
                  {resultText ? (
                    <Result
                      taskId={taskId}
                      text={resultText}
                      sourceNote={!deliverable && chatFallback ? "Ergebnis aus zugehöriger Chat-Session" : undefined}
                      busy={busy}
                      ratable={!isWorkflowGate && !archived}
                      onGood={() => props.onRate(task, true, "")}
                      onBad={(correction) => props.onRate(task, false, correction)}
                      onRework={() => setComposerFocus((n) => n + 1)}
                    />
                  ) : null}
                  <TaskDetailProject taskId={taskId} obsidian={String(task.obsidian ?? "")} />
                  <TaskDetailQualityGate
                    taskId={taskId}
                    task={task}
                    busy={busy}
                    t={t}
                    onReview={props.onQualityReview}
                    onRefresh={() => props.onMeta({})}
                  />
                  <TaskHistory comments={detail?.comments ?? []} events={detail?.events ?? []} agentName={name} approved={isWorkflowGate && decisionStatus === "freigegeben"} />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <TaskProperties
                    task={task}
                    status={failedOrder ? "failed" : status}
                    profiles={props.profiles}
                    busy={busy}
                    locked={isWorkflowGate || archived}
                    t={t}
                    onEdit={(changes) => void props.onEdit(changes)}
                    onMeta={props.onMeta}
                    onStatusChange={props.onStatusChange}
                    onRetry={() => props.onHitl(taskId, "retry")}
                    onReview={props.onQualityReview}
                    onVoiceOver={() => setVoOpen(true)}
                  />
                  <TaskDetailGovernance
                    key={`gov-${taskId}-${String(task.soul_mode ?? "")}-${String(task.reasoning_effort ?? "")}-${String(task.tool_preset ?? "")}-${String(task.token_budget ?? "")}-${task.require_hitl ? "1" : "0"}`}
                    task={task}
                    busy={busy}
                    disabled={isWorkflowGate || archived}
                    onMeta={props.onMeta}
                  />
                </div>
              </div>
            )}
          </div>

          {task ? (
            <div className="shrink-0 px-7 pb-3">
              {error ? (
                <p role="alert" className="pb-2 text-[13px] font-medium text-[var(--ds-danger)]">
                  {error}
                </p>
              ) : null}
              {archived ? null : (
                <TaskComposer
                  name={name}
                  busy={busy}
                  canRework={!isWorkflowGate && !task.decision && status !== "in_progress"}
                  focusSignal={composerFocus}
                  onComment={props.onComment}
                  onRework={(text) => props.onRework(task, text)}
                />
              )}
              <footer className="flex flex-wrap items-center gap-2 pt-3">
                {openGate || archived ? null : (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => props.onArchive(taskId)}>
                    Archivieren
                  </Button>
                )}
                {openGate ? <span className="text-xs text-[var(--ds-text-muted)]">Freigeben setzt den Workflow fort, Ablehnen beendet den ganzen Lauf.</span> : null}
                {failedOrder ? <RetryOrder taskId={taskId} /> : null}
                {canDecide ? (
                  <div className="ml-auto flex gap-2">
                    <Button disabled={busy} onClick={() => (decisionOpen ? setConfirmReject(true) : props.onHitl(taskId, "abort"))}>
                      Ablehnen
                    </Button>
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={() => (decisionOpen && props.onDecide ? props.onDecide(taskId, "approve") : props.onApprove(taskId))}
                    >
                      Freigeben
                    </Button>
                  </div>
                ) : null}
              </footer>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmReject}
        onClose={() => setConfirmReject(false)}
        onConfirm={() => {
          setConfirmReject(false);
          if (decisionOpen) {
            if (props.onDecide) props.onDecide(taskId, "reject");
            else props.onHitl(taskId, "abort");
          } else {
            props.onHitl(taskId, "abort");
          }
        }}
        title="Wirklich ablehnen?"
        description={openGate ? "Ablehnen beendet den gesamten Workflow-Lauf." : "Die Aufgabe wird abgelehnt."}
        confirmLabel={openGate ? "Ja, Lauf beenden" : "Ja, ablehnen"}
        cancelLabel="Abbrechen"
      />
      <VoiceOverStudioModal
        open={voOpen}
        sessionId={taskId}
        taskId={taskId}
        title={task ? taskTitle(task) : taskId}
        initialScript={deliverable || String(task?.body ?? "")}
        onClose={() => setVoOpen(false)}
        onExported={(inboxDir) =>
          void props.onComment(`[VOICEOVER-EXPORT] Audio exportiert nach ${inboxDir} (voice_master.wav, full_mix.wav, timeline.json)`)
        }
      />
    </>
  );
}

/** Nächster Schritt nach einem Fehlschlag. Das Programm startet erst nach einer neuen Freigabe. */
function RetryOrder({ taskId }: { taskId: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const retry = async () => {
    setState("busy");
    setError("");
    try {
      await retryForYou(taskId);
      setState("done");
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Das hat nicht geklappt.");
      setState("idle");
    }
  };
  return (
    <div className="ml-auto flex items-center gap-2">
      {error ? <span role="alert" className="text-xs text-[var(--ds-danger)]">{error}</span> : null}
      {state === "done" ? (
        <span className="text-xs text-[var(--ds-text-muted)]">Neu angelegt. Bitte unter „Freigaben“ freigeben.</span>
      ) : (
        <Button variant="primary" disabled={state === "busy"} onClick={() => void retry()}>
          Erneut starten
        </Button>
      )}
    </div>
  );
}

/** Auftragstext: lesen, und mit einem Klick ändern. */
function Brief({ task, locked, busy, onEdit }: { task: KanbanTask; locked: boolean; busy: boolean; onEdit: (changes: Record<string, unknown>) => Promise<boolean> }) {
  const body = String(task.body ?? "").trim();
  const [draft, setDraft] = useState<string | null>(null);

  const save = async () => {
    if (draft !== null && (await onEdit({ body: draft }))) setDraft(null);
  };

  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold">Auftrag</h3>
        {!locked && draft === null ? (
          <button
            type="button"
            onClick={() => setDraft(body)}
            className="inline-flex cursor-pointer items-center gap-1 text-xs text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
          >
            <Pencil className="h-3 w-3" />
            Ändern
          </button>
        ) : null}
      </div>
      {draft === null ? (
        <div className="max-h-[220px] overflow-y-auto rounded-[10px] border border-[var(--ds-border)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
          {body || <span className="text-[var(--ds-text-muted)]">Keine Beschreibung hinterlegt.</span>}
        </div>
      ) : (
        <>
          <textarea
            autoFocus
            rows={8}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Auftrag"
            className="os-input w-full resize-y rounded-[10px]! border border-[var(--ds-border-strong)] bg-[var(--ds-bg-surface)] px-3.5 py-2.5 text-[13.5px]! leading-relaxed"
          />
          <div className="mt-1.5 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              Verwerfen
            </Button>
            <Button size="sm" variant="primary" disabled={busy || draft.trim() === body} onClick={() => void save()}>
              Speichern
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function Subtasks({ items }: { items: Array<Record<string, unknown>> }) {
  if (!items.length) return null;
  const isDone = (item: Record<string, unknown>) => ["done", "archived"].includes(String(item.status ?? "").toLowerCase());
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
      <h3 className="font-semibold">
        Unteraufgaben {items.filter(isDone).length} von {items.length}
      </h3>
      {items.map((item) => (
        <span key={String(item.child_id ?? item.id)} className="inline-flex items-center gap-1.5">
          {isDone(item) ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5 text-[var(--ds-text-muted)]" />}
          {String(item.title ?? item.child_id ?? "")}
        </span>
      ))}
    </section>
  );
}

function Result({
  taskId,
  text,
  sourceNote,
  busy,
  ratable,
  onGood,
  onBad,
  onRework,
}: {
  taskId: string;
  text: string;
  sourceNote?: string;
  busy: boolean;
  ratable: boolean;
  onGood: () => Promise<boolean>;
  onBad: (correction: string) => Promise<boolean>;
  onRework: () => void;
}) {
  const [rated, setRated] = useState<"good" | "bad" | null>(null);
  const [correction, setCorrection] = useState<string | null>(null);

  return (
    <section className="rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]">
      <div className="max-h-[340px] overflow-y-auto px-4 pt-3 pb-2">
        <h3 className="mb-1.5 text-[13px] font-semibold">Ergebnis</h3>
        {sourceNote ? <p className="mb-1.5 text-xs text-[var(--ds-text-muted)]">{sourceNote}</p> : null}
        <MarkdownView text={text} className="text-[13px] text-[var(--ds-text-primary)]" />
      </div>
      {ratable ? (
        <div className="border-t border-[var(--ds-border)] px-4 py-2.5">
          {rated ? (
            <p className="flex items-center gap-2 text-[13px] text-[var(--ds-text-muted)]">
              {rated === "good" ? "Danke, der Agent merkt sich das als gutes Beispiel." : "Die Korrektur liegt im Lernspeicher."}
              {rated === "bad" ? (
                <button type="button" onClick={onRework} className="cursor-pointer font-semibold text-[var(--ds-text-primary)] hover:underline">
                  Jetzt nachbessern lassen
                </button>
              ) : null}
            </p>
          ) : correction === null ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 text-[13px] text-[var(--ds-text-muted)]">War das Ergebnis gut?</span>
              <FeedbackStatus taskId={taskId} />
              <Button size="sm" disabled={busy} onClick={() => void onGood().then((ok) => ok && setRated("good"))}>
                <ThumbsUp className="h-3.5 w-3.5" />
                Ja
              </Button>
              <Button size="sm" disabled={busy} onClick={() => setCorrection("")}>
                <ThumbsDown className="h-3.5 w-3.5" />
                Nein, korrigieren
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <textarea
                autoFocus
                rows={2}
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
                placeholder="Was war falsch, und wie wäre es richtig?"
                className="os-input w-full rounded-[10px]! border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-[13px]!"
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setCorrection(null)}>
                  Abbrechen
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || !correction.trim()}
                  onClick={() => void onBad(correction.trim()).then((ok) => ok && setRated("bad"))}
                >
                  Merken
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Hat der Agent eine Workflow-Vorlage geliefert, lässt sie sich direkt übernehmen. */
function WorkflowOffer({ deliverable, busy, onAccepted }: { deliverable: string; busy: boolean; onAccepted: () => void }) {
  const template = useMemo(() => extractWorkflowTemplateFromText(deliverable), [deliverable]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (!template) return null;

  const accept = async () => {
    setSaving(true);
    setFailure(null);
    try {
      await saveExtractedWorkflowTemplate(template);
      setSaved(true);
      onAccepted();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Die Vorlage konnte nicht übernommen werden.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
      <Workflow className="h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold">{template.title}</div>
        <div className="text-xs text-[var(--ds-text-muted)]">Workflow-Vorlage mit {template.nodes.length} Stationen</div>
        {failure ? <div className="text-xs text-[var(--ds-danger)]">{failure}</div> : null}
      </div>
      {saved ? (
        <a href="/app/operations?tab=workflows" className="inline-flex items-center gap-1.5 text-[13px] font-semibold hover:underline">
          In Workflows öffnen
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : (
        <Button size="sm" variant="primary" disabled={busy || saving} onClick={() => void accept()}>
          {saving ? "Wird übernommen …" : "Übernehmen und abnehmen"}
        </Button>
      )}
    </section>
  );
}
