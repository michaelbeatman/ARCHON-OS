/** Gespräch mit Uwe (`usecase_workflow_architect`) zu einem Usecase. Beginnt erst auf Knopfdruck. */

import { useCallback, useRef, useState } from "react";
import { apiFetch, type UsecaseEntry } from "@/lib/api";
import { localizedField } from "./shared";
import { extractWorkflow, parseQuestion, type UweQuestion } from "./uweText";

const AGENT_ID = "usecase_workflow_architect";

async function streamAnswer(message: string, sessionId: string, onText: (full: string) => void): Promise<string> {
  const res = await fetch("/api/chat/stream", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ agent_id: AGENT_ID, message, session_id: sessionId, mode: "direct" }),
  });
  if (res.status === 423) throw new Error("Uwe ist ausgeschaltet. Schalte ihn zuerst im Agenten-Kader ein.");
  if (!res.ok || !res.body) throw new Error(`Uwe antwortet nicht (Fehler ${res.status}).`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return full;
    buffer += decoder.decode(chunk.value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      let event: { type?: string; content?: string; reason?: string };
      try {
        event = JSON.parse(line.slice(5).trim()) as typeof event;
      } catch {
        continue;
      }
      if (event.type === "blocked") throw new Error(`Eingabe blockiert: ${event.reason || "ohne Angabe"}`);
      if (event.type === "chunk" && event.content) {
        full += event.content;
        onText(full);
      }
    }
  }
}

function opening(entry: UsecaseEntry, lang: string): string {
  const tools = (entry.tool_chain ?? []).join(", ");
  const quote = localizedField(entry, "quote", lang);
  return [
    "Entwickle aus diesem Usecase einen ausführbaren Archon-Workflow (ohne ihn direkt zu starten):",
    `Titel: ${localizedField(entry, "name", lang) || entry.id}`,
    `Kategorie: ${entry.category || "—"} | Beleg: B${entry.evidence_level ?? 0}`,
    tools ? `Tools: ${tools}` : "",
    quote ? `Beschreibung: ${quote}` : "",
    "Stelle mir zuerst genau drei Rückfragen zu Auslöser, Eingaben, Freigaben und Zielformat, immer nur eine pro Antwort.",
    "Schreibe jede so: eine Zeile „FRAGE: …“, darunter zwei bis drei Antwortvorschläge als Zeilen mit „- “.",
    "Nach der dritten Antwort gib den fertigen Ablauf mit WORKFLOW_JSON: aus.",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface UweState {
  started: boolean;
  busy: boolean;
  error: string;
  /** Wie viele Fragen Uwe bisher gestellt hat. */
  asked: number;
  question: UweQuestion;
  workflow: Record<string, unknown> | null;
  saving: boolean;
  start: () => void;
  answer: (text: string) => void;
  /** Speichert den Ablauf als Vorlage und nennt deren Kennung. */
  save: () => Promise<string | null>;
}

export function useUwe(entry: UsecaseEntry, lang: string): UweState {
  const [state, setState] = useState({ started: false, busy: false, error: "", asked: 0, reply: "", saving: false });
  const [workflow, setWorkflow] = useState<Record<string, unknown> | null>(null);
  const session = useRef("");
  const lastMessage = useRef("");
  const savedId = useRef<string | null>(null);

  const send = useCallback(async (message: string) => {
    lastMessage.current = message;
    setState((s) => ({ ...s, started: true, busy: true, error: "", reply: "" }));
    try {
      const full = await streamAnswer(message, session.current, (reply) => setState((s) => ({ ...s, reply })));
      const found = extractWorkflow(full);
      if (found) {
        savedId.current = null;
        setWorkflow(found);
      }
      setState((s) => ({ ...s, busy: false, asked: found ? s.asked : s.asked + 1 }));
    } catch (err) {
      setState((s) => ({ ...s, busy: false, error: err instanceof Error ? err.message : "Uwe antwortet nicht." }));
    }
  }, []);

  const start = () => {
    if (state.error && state.started) {
      void send(lastMessage.current);
      return;
    }
    session.current = `uc_wf_${entry.id}_${Date.now().toString(36)}`;
    void send(opening(entry, lang));
  };

  const save = async () => {
    if (savedId.current) return savedId.current;
    if (!workflow) return null;
    setState((s) => ({ ...s, saving: true, error: "" }));
    try {
      const res = await apiFetch<{ template?: { id?: string } }>("/api/v2/workflows/templates", { method: "POST", body: workflow });
      savedId.current = res.template?.id ?? null;
      setState((s) => ({ ...s, saving: false }));
      return savedId.current;
    } catch (err) {
      setState((s) => ({ ...s, saving: false, error: `Der Ablauf konnte nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannt"}` }));
      return null;
    }
  };

  return {
    started: state.started,
    busy: state.busy,
    error: state.error,
    asked: state.asked,
    question: parseQuestion(state.reply),
    workflow,
    saving: state.saving,
    start,
    answer: (text) => void send(text),
    save,
  };
}
