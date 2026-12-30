/**
 * Human-Feedback-Status: laedt bestehende Bewertungen einer Aufgabe ueber
 * `GET /api/operations/feedback/task/{id}` (Legacy `#ops-detail-feedback-status`).
 */

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { feedbackStatus, type FeedbackEntry } from "@/views/operations/TaskDetailModel";

export interface FeedbackStatusProps {
  taskId: string;
}

export function FeedbackStatus({ taskId }: FeedbackStatusProps) {
  const [entries, setEntries] = useState<FeedbackEntry[] | null>(null);

  useEffect(() => {
    let alive = true;
    setEntries(null);
    apiFetch<{ feedbacks?: FeedbackEntry[] }>(`/api/operations/feedback/task/${encodeURIComponent(taskId)}`, {
      timeoutMs: 8_000,
    })
      .then((res) => {
        if (alive) setEntries(Array.isArray(res?.feedbacks) ? res.feedbacks : []);
      })
      .catch(() => {
        if (alive) setEntries([]);
      });
    return () => {
      alive = false;
    };
  }, [taskId]);

  if (entries === null) return null;
  const status = feedbackStatus(entries);
  if (status.kind === "none") return null;

  return (
    <span
      className={
        status.kind === "positive"
          ? "text-xs font-semibold text-[var(--ds-success)]"
          : "text-xs font-semibold text-[var(--ds-danger)]"
      }
    >
      {status.kind === "positive" ? "👍 " : "👎 "}
      {status.label}
    </span>
  );
}
