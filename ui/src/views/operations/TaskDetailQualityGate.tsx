/**
 * 4-Augen-Qualitaets-Gate: zeigt das Review-Ergebnis (Score, Kritik, naechste
 * Schritte) und erlaubt das Starten sowie das manuelle Aufheben eines
 * `changes_requested` ueber den gehärteten Override-Endpoint
 * (`POST /kanban/tasks/{id}/quality-review/override`, Begruendung >= 10 Zeichen
 * + Passkey-Proof, zweite Identitaet).
 */

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch, type KanbanTask } from "@/lib/api";
import { requirePasskeyProof } from "@/views/settings/webauthn";
import { ACTION_TIMEOUT_MS, TASKS_API, type TFn } from "@/views/operations/shared";
import { QualityReviewBlock } from "@/views/operations/TaskDetailParts";

export interface TaskDetailQualityGateProps {
  taskId: string;
  task: KanbanTask;
  busy: boolean;
  t: TFn;
  onReview: () => void;
  /** Detail neu laden (der Drawer nutzt dafuer den Meta-Pfad des Controllers). */
  onRefresh: () => void;
}

export function TaskDetailQualityGate({ taskId, task, busy, t, onReview, onRefresh }: TaskDetailQualityGateProps) {
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const review = task.quality_review;
  const status = String(task.status ?? "").trim().toLowerCase();
  if (!review && status !== "review" && status !== "done") return null;

  const needsOverride = review?.status === "changes_requested";
  const reasonTooShort = reason.trim().length < 10;

  const submitOverride = async () => {
    const trimmed = reason.trim();
    if (trimmed.length < 10) {
      setError("Begründung braucht mindestens 10 Zeichen.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
      const uid = String(me?.user?.id || me?.user?.username || "").trim();
      const proof = await requirePasskeyProof(uid, "system", "quality_review_override", taskId, true);
      await apiFetch(`${TASKS_API}/${encodeURIComponent(taskId)}/quality-review/override`, {
        method: "POST",
        body: { reason: trimmed, ...(proof.proofToken ? { passkey_proof_token: proof.proofToken } : {}) },
        timeoutMs: ACTION_TIMEOUT_MS,
      });
      setOverrideOpen(false);
      setReason("");
      window.dispatchEvent(new Event("archon:kanban-refresh"));
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Freigabe fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold">4-Augen Qualitäts-Gate</h3>
            <p className="text-xs text-[var(--ds-text-muted)]">Unabhängiges Peer-Review vor dem Verschieben auf „Fertig“</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {!review ? (
            <Button size="sm" variant="primary" disabled={busy} onClick={onReview}>
              Review starten
            </Button>
          ) : null}
          {needsOverride && !overrideOpen ? (
            <Button size="sm" disabled={busy} onClick={() => setOverrideOpen(true)} title="Manuelle Freigabe ohne erneutes KI-Review">
              Manuell freigeben
            </Button>
          ) : null}
        </div>
      </div>

      <QualityReviewBlock review={review} t={t} />

      {overrideOpen ? (
        <div className="mt-2.5 flex flex-col gap-2 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
          <p className="text-xs text-[var(--ds-text-muted)]">
            Vier-Augen-Override: Begründung (min. 10 Zeichen), Passkey-Bestätigung und eine andere Identität als Reviewer/Ersteller sind erforderlich.
          </p>
          <textarea
            autoFocus
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label="Begründung der Freigabe"
            placeholder="Warum wird die Nachbesserung manuell freigegeben?"
            className="os-input w-full rounded-[10px]! border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-[13px]!"
          />
          {error ? (
            <p role="alert" className="text-xs text-[var(--ds-danger)]">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => {
                setOverrideOpen(false);
                setError(null);
              }}
            >
              Abbrechen
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy || saving || reasonTooShort}
              onClick={() => void submitOverride()}
            >
              {saving ? "Wird geprüft …" : "Freigabe bestätigen"}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
