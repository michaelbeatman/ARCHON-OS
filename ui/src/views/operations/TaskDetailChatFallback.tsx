/**
 * Ergebnis-Fallback: Aufgaben ohne gespeichertes Ergebnis holen die letzte
 * Assistant-Antwort aus der zugehoerigen Chat-Session (Legacy-Bruecke,
 * `GET /api/chat/sessions` + `GET /api/chat/sessions/{id}/messages`).
 */

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  lastAssistantContent,
  matchChatSession,
  type ChatMessageLike,
  type ChatSessionLike,
} from "@/views/operations/TaskDetailModel";

export function useChatResult(
  task: { id?: string; title?: string; assignee?: string; session_id?: unknown } | null | undefined,
  enabled: boolean,
): string | null {
  const [text, setText] = useState<string | null>(null);
  const taskId = String(task?.id ?? "");
  const title = String(task?.title ?? "");
  const assignee = String(task?.assignee ?? "");
  const sessionId = String(task?.session_id ?? "").trim();

  useEffect(() => {
    setText(null);
    if (!enabled || !taskId) return;
    let alive = true;
    const load = async () => {
      try {
        let sid = sessionId;
        if (!sid) {
          const list = await apiFetch<{ sessions?: ChatSessionLike[] }>("/api/chat/sessions", { timeoutMs: 8_000 });
          const hit = matchChatSession(list?.sessions ?? [], { title, assignee });
          sid = String(hit?.id ?? "");
        }
        if (!sid) return;
        const res = await apiFetch<{ messages?: ChatMessageLike[] }>(
          `/api/chat/sessions/${encodeURIComponent(sid)}/messages`,
          { timeoutMs: 8_000 },
        );
        const answer = lastAssistantContent(res?.messages ?? []);
        if (alive && answer) setText(answer);
      } catch {
        // Der Fallback ist optional; Fehler bleiben stumm.
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [enabled, taskId, title, assignee, sessionId]);

  return text;
}
