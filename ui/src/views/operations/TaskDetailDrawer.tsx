import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  ExternalLink,
  Folder,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { Button, Modal, Skeleton } from "@/components/ui";
import { MarkdownView } from "@/components/ui/MarkdownView";
import type { KanbanTask, KanbanTaskDetailResponse } from "@/lib/api";
import { AssigneeAvatar } from "@/views/operations/Feedback";
import { CommentList, EventList } from "@/views/operations/TaskDetailParts";
import { VoiceOverStudioModal } from "@/views/operations/VoiceOverStudioModal";
import { WorkflowScriptReview } from "@/views/operations/WorkflowScriptReview";
import {
  extractWorkflowTemplateFromText,
  saveExtractedWorkflowTemplate,
} from "@/views/operations/workflowDeliverable";
import { type TFn } from "@/views/operations/shared";
import { assigneeLabel, taskTitle } from "@/views/operations/format";

export interface TaskDetailDrawerProps {
  taskId: string | null;
  detail: KanbanTaskDetailResponse | null;
  loading: boolean;
  busy: boolean;
  t: TFn;
  onClose: () => void;
  onStatusChange: (status: string) => void;
  onComment: (body: string) => void;
  onQualityReview: () => void;
  onApprove: (taskId: string) => void;
  onDecide?: (taskId: string, decision: "approve" | "reject") => void;
  onHitl: (taskId: string, action: "retry" | "abort") => void;
  onArchive: (taskId: string) => void;
}

const STATUS_OPTIONS = [
  { value: "todo", label: "To-Do" },
  { value: "in_progress", label: "In Bearbeitung" },
  { value: "review", label: "Review & QA" },
  { value: "blocked", label: "Blockiert / Eskalation" },
  { value: "done", label: "Abgeschlossen" },
];

function formatFullDate(raw: unknown): string {
  if (!raw) return "";
  const num = Number(raw);
  const d = Number.isFinite(num) && num > 1_000_000_000 ? new Date(num < 1e12 ? num * 1000 : num) : new Date(String(raw));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " Uhr";
}

export function TaskDetailDrawer({
  taskId,
  detail,
  loading,
  busy,
  t,
  onClose,
  onStatusChange,
  onComment,
  onQualityReview,
  onApprove,
  onDecide,
  onHitl,
  onArchive,
}: TaskDetailDrawerProps) {
  const [comment, setComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState<"good" | "bad" | null>(null);
  const [voOpen, setVoOpen] = useState(false);
  const [wfSaving, setWfSaving] = useState(false);
  const [wfSavedTitle, setWfSavedTitle] = useState<string | null>(null);
  const [wfSaveError, setWfSaveError] = useState<string | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);

  useEffect(() => {
    if (!taskId) {
      setComment("");
      setFeedbackSent(null);
      setVoOpen(false);
      setWfSaving(false);
      setWfSavedTitle(null);
      setWfSaveError(null);
      setConfirmReject(false);
    } else {
      setConfirmReject(false);
    }
  }, [taskId]);

  const deliverableRaw = String(
    ((detail?.task ?? {}) as Record<string, unknown>).result ??
      ((detail?.task ?? {}) as Record<string, unknown>).output ??
      ((detail?.task ?? {}) as Record<string, unknown>).deliverable ??
      "",
  ).trim();
  const extractedWorkflow = useMemo(
    () => extractWorkflowTemplateFromText(deliverableRaw),
    [deliverableRaw],
  );

  const handleImportWorkflowAndAccept = async () => {
    if (!extractedWorkflow || wfSaving) return;
    setWfSaving(true);
    setWfSaveError(null);
    try {
      const res = await saveExtractedWorkflowTemplate(extractedWorkflow);
      setWfSavedTitle(res?.template?.title || extractedWorkflow.title);
      onStatusChange("done");
    } catch (err) {
      setWfSaveError(err instanceof Error ? err.message : "Workflow-Import fehlgeschlagen");
    } finally {
      setWfSaving(false);
    }
  };

  if (!taskId) return null;

  const task: KanbanTask | undefined = detail?.task;
  const rec = (task ?? {}) as Record<string, unknown>;
  const status = String(task?.status ?? "todo").trim().toLowerCase();
  const comments = Array.isArray(detail?.comments) ? detail.comments : [];
  const events = Array.isArray(detail?.events) ? detail.events : [];
  const description = String(rec.description ?? rec.body ?? rec.prompt ?? "").trim();
  const deliverable = String(rec.result ?? rec.output ?? rec.deliverable ?? rec.last_error ?? "").trim();
  const projectLabel = String(rec.project_folder ?? rec.project_id ?? "").trim();
  const modelLabel = String(rec.model ?? rec.model_override ?? "OmniRoute Auto").trim();
  const createdStr = formatFullDate(task?.created_at);
  const decisionObj = (rec.decision && typeof rec.decision === "object"
    ? (rec.decision as Record<string, unknown>)
    : null);
  const isWorkflowGate = String(decisionObj?.typ ?? "") === "workflow_hitl_gate";
  const decisionStatus = String(decisionObj?.status ?? "offen").trim().toLowerCase();
  const isOpenWorkflowGate = isWorkflowGate && decisionStatus === "offen";
  const gateContext = detail?.workflow_gate_context;

  const sendFeedback = (kind: "good" | "bad") => {
    setFeedbackSent(kind);
    onComment(
      kind === "good"
        ? "[HUMAN-FEEDBACK] Positiv bewertet (Gut / Akzeptiert)"
        : "[HUMAN-FEEDBACK] Mangelhaft — Nachbesserung / Regressionstest angefordert",
    );
  };

  return (
    <Modal
      open={Boolean(taskId)}
      onClose={onClose}
      size="lg"
      title={
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono font-sans! text-xs font-semibold text-[var(--ds-accent)]">
            {taskId}
          </span>
          {createdStr && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
              <Clock className="h-3 w-3" />
              {createdStr}
            </span>
          )}
          <span className="text-sm font-bold text-[var(--ds-text-primary)]">
            {task ? taskTitle(task) : taskId}
          </span>
        </div>
      }
    >
      <div className="space-y-4" data-testid="kanban-task-detail-modal">
        {loading && !task ? (
          <div className="space-y-2.5">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : !task ? (
          <p className="text-xs text-[var(--ds-text-muted)]">
            {t("ui.operations_kanban.task_load_failed", "Task konnte nicht geladen werden.")}
          </p>
        ) : (
          <>
            {/* 3-Spalten-Steuerung: Status | Verantwortlicher Agent | Modell/Route */}
            <div className="grid gap-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3 md:grid-cols-3">
              <label className="space-y-1">
                <span className="block font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                  Status
                </span>
                {isWorkflowGate ? (
                  <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ds-text-primary)]">
                    {STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status}
                    {decisionStatus ? ` (${decisionStatus})` : ""}
                  </div>
                ) : (
                  <select
                    value={STATUS_OPTIONS.some((o) => o.value === status) ? status : "todo"}
                    disabled={busy}
                    onChange={(e) => onStatusChange(e.target.value)}
                    className="os-select w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ds-text-primary)]"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </label>

              <div className="space-y-1">
                <span className="block font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                  Verantwortlicher Agent
                </span>
                <div className="flex items-center gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ds-text-primary)]">
                  <AssigneeAvatar name={assigneeLabel(task, t)} avatar={task.assignee_avatar} />
                  <span className="truncate">{assigneeLabel(task, t)}</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="block font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                  Modell / Route
                </span>
                <div className="truncate rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 font-mono font-sans! text-xs text-[var(--ds-text-secondary)]">
                  {modelLabel}
                </div>
              </div>
            </div>

            {/* Schnellaktionen-Leiste — bei workflow_hitl_gate unpassende Aktionen ausblenden */}
            {!isWorkflowGate && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 px-3 py-2">
                <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                  Schnellaktionen:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onStatusChange("in_progress")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Jetzt starten
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onHitl(taskId, "retry")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ds-warning)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Wiederholen
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onStatusChange("review")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ds-text-secondary)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Nachbesserung
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setVoOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Mic className="h-3 w-3" />
                    VoiceOver-Studio
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onArchive(taskId)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Archivieren
                  </button>
                </div>
              </div>
            )}

            {/* Workflow-Freigabe-Kontext (Skript, Quellen, Paket) */}
            {isWorkflowGate && gateContext && (
              <WorkflowScriptReview gateContext={gateContext} />
            )}

            {/* Aufgabenstellung & Ziel */}
            <div className="space-y-1">
              <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                Aufgabenstellung &amp; Ziel
              </div>
              <div className="min-w-0 break-words rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 text-xs leading-relaxed text-[var(--ds-text-primary)] whitespace-pre-wrap">
                {description || "Keine Beschreibung hinterlegt."}
              </div>
            </div>

            {/* 1-Klick-Workflow-Übernahme, wenn Agent ein Workflow-Template geliefert hat */}
            {extractedWorkflow && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                    <Workflow className="h-3.5 w-3.5" />
                    Workflow-Vorlage erkannt ({extractedWorkflow.nodes.length} Stationen)
                  </div>
                  <div className="truncate text-xs font-semibold text-[var(--ds-text-primary)]">
                    {extractedWorkflow.title}
                  </div>
                  {wfSaveError && (
                    <div className="mt-1 text-xs font-medium text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
                      {wfSaveError}
                    </div>
                  )}
                </div>
                {wfSavedTitle ? (
                  <a
                    href="/app/operations?tab=workflows"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Im Workflow-Studio öffnen
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={busy || wfSaving}
                    onClick={() => void handleImportWorkflowAndAccept()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Workflow className="h-3.5 w-3.5" />
                    {wfSaving ? "Übernehme…" : "In Workflows übernehmen & abnehmen"}
                  </button>
                )}
              </div>
            )}

            {/* Ergebnis / Deliverable */}
            {(!isWorkflowGate || Boolean(deliverable)) && (
              <div className="space-y-1">
                <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                  Ergebnis / Deliverable
                </div>
                <div className="min-h-[60px] min-w-0 break-words rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-xs leading-relaxed text-[var(--ds-text-primary)]">
                  {deliverable ? (
                    <MarkdownView text={deliverable} className="text-xs text-[var(--ds-text-primary)]" />
                  ) : (
                    "Noch kein Ergebnis / Deliverable protokolliert."
                  )}
                </div>
              </div>
            )}

            {/* Projekt-Ordner */}
            {projectLabel && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-mono font-sans! text-xs font-semibold text-[var(--ds-text-primary)]">
                  <Folder className="h-3.5 w-3.5 text-[var(--ds-warning)]" />
                  PROJEKT: {projectLabel}
                </span>
              </div>
            )}

            {/* Freigabe-Gate / 4-Augen Qualitäts-Gate */}
            <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]">
                    {isWorkflowGate ? "Workflow-Freigabe" : "4-Augen Qualitäts-Gate"}
                  </div>
                  <div className="text-xs text-[var(--ds-text-muted)]">
                    {isWorkflowGate
                      ? isOpenWorkflowGate
                        ? "Freigeben setzt den Workflow fort. Ablehnen beendet den gesamten Lauf."
                        : `Entscheidung bereits abgeschlossen (${decisionStatus}).`
                      : "Unabhängiges Peer-Review vor dem Verschieben auf „Abgeschlossen“"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isWorkflowGate && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onQualityReview}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Search className="h-3 w-3" />
                      Review starten
                    </button>
                  )}
                  {(!isWorkflowGate || isOpenWorkflowGate) && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (isOpenWorkflowGate && onDecide) {
                            onDecide(taskId, "approve");
                          } else {
                            onApprove(taskId);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Freigeben
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (isOpenWorkflowGate) {
                            setConfirmReject(true);
                          } else {
                            onHitl(taskId, "abort");
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Ablehnen
                      </button>
                    </>
                  )}
                </div>
              </div>
              {isOpenWorkflowGate && confirmReject && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
                  <span className="min-w-0 flex-1 font-medium">
                    Ablehnen beendet den gesamten Workflow-Lauf. Wirklich ablehnen?
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setConfirmReject(false);
                        onDecide?.(taskId, "reject");
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Ja, Lauf beenden
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmReject(false)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)]"
                    >
                      Abbrechen
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Human-Feedback-Loop */}
            <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                  Human-Feedback-Loop
                </span>
                {feedbackSent && (
                  <span className="text-xs font-semibold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                    {feedbackSent === "good" ? "Positiv bewertet" : "Nachbesserung gemeldet"}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendFeedback("good")}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] py-2 text-xs font-semibold text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)]"
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  Gut (Akzeptiert)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendFeedback("bad")}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] py-2 text-xs font-semibold text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)]"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  Mangelhaft (Regressionstest)
                </button>
              </div>
            </div>

            {/* Kommentare & Verlauf */}
            <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
              <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                Kommentare ({comments.length})
              </div>
              <CommentList comments={comments} t={t} />
              <form
                className="flex items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const body = comment.trim();
                  if (!body) return;
                  onComment(body);
                  setComment("");
                }}
              >
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  rows={2}
                  placeholder={t("view.operations.ph_comment", "Kommentar oder Rückmeldung schreiben…")}
                  className="os-textarea flex-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                />
                <Button type="submit" size="sm" variant="primary" disabled={busy || !comment.trim()}>
                  <Send className="h-3.5 w-3.5" />
                  Senden
                </Button>
              </form>
            </div>

            {events.length > 0 && (
              <details className="rounded-lg border border-[var(--ds-border)] px-3 py-2 text-xs">
                <summary className="cursor-pointer font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-muted)]">
                  Audit-Events ({events.length})
                </summary>
                <div className="mt-2">
                  <EventList events={events} t={t} />
                </div>
              </details>
            )}
          </>
        )}
      </div>
      <VoiceOverStudioModal
        open={voOpen}
        sessionId={taskId}
        taskId={taskId}
        title={task ? taskTitle(task) : taskId}
        initialScript={deliverable || description}
        onClose={() => setVoOpen(false)}
        onExported={(inboxDir) =>
          onComment(
            `[VOICEOVER-EXPORT] Audio exportiert nach ${inboxDir} (voice_master.wav, full_mix.wav, timeline.json)`,
          )
        }
      />
    </Modal>
  );
}
