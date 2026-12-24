/**
 * UsecaseWorkflowDialog — Grill-Chat mit Uwe (`usecase_workflow_architect`),
 * 1:1 nach `static/js/usecase_catalog.js`.
 *
 * Startet direkt mit den Daten der gewählten Usecase-Card gegen `/api/chat/stream`,
 * streamt Uwes Rückfragen live und erlaubt das Speichern des erzeugten `WORKFLOW_JSON:`
 * als neue Workflow-Vorlage (`/api/v2/workflows/templates`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Save, Send, Workflow } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import type { UsecaseEntry } from "@/lib/api";
import { localizedField } from "@/views/usecases/shared";

const AGENT_ID = "usecase_workflow_architect";

interface ChatLine {
  id: string;
  role: "system" | "user" | "agent";
  text: string;
}

interface UsecaseWorkflowDialogProps {
  entry: UsecaseEntry | null;
  lang: string;
  onClose: () => void;
}

function extractWorkflowTemplate(text: string): Record<string, unknown> | null {
  const idx = text.lastIndexOf("WORKFLOW_JSON:");
  if (idx < 0) return null;
  const raw = text.slice(idx + 14).trim();
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function UsecaseWorkflowDialog({ entry, lang, onClose }: UsecaseWorkflowDialogProps) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extractedTemplate, setExtractedTemplate] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const sessionIdRef = useRef<string>("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sendMessage = useCallback(async (message: string, isStarter = false) => {
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    const agentLineId = `agent_${Date.now().toString(36)}`;
    setLines((prev) => [
      ...prev,
      { id: `u_${Date.now().toString(36)}`, role: isStarter ? "system" : "user", text: message },
      { id: agentLineId, role: "agent", text: "" },
    ]);

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: AGENT_ID,
          message,
          session_id: sessionIdRef.current,
          mode: "direct",
        }),
      });
      if (res.status === 423) throw new Error("Das zuständige Profil ist inaktiv. Bitte zuerst im Agentenkader aktivieren.");
      if (!res.ok) throw new Error(`Chat HTTP ${res.status}`);
      if (!res.body) throw new Error("Keine Streaming-Antwort erhalten.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullAnswer = "";

      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const line = part.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let ev: { type?: string; content?: string; reason?: string };
          try {
            ev = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (ev.type === "chunk" && ev.content) {
            fullAnswer += ev.content;
            setLines((prev) =>
              prev.map((l) => (l.id === agentLineId ? { ...l, text: fullAnswer } : l)),
            );
          } else if (ev.type === "blocked") {
            throw new Error(`Eingabe blockiert: ${ev.reason || "unbekannt"}`);
          }
        }
      }

      const tpl = extractWorkflowTemplate(fullAnswer);
      if (tpl) setExtractedTemplate(tpl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fehler bei der Kommunikation mit Uwe.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!entry) return;
    sessionIdRef.current = `uc_wf_${entry.id}_${Date.now().toString(36)}`;
    setLines([]);
    setInput("");
    setError(null);
    setExtractedTemplate(null);
    setSavedMsg(null);

    const title = localizedField(entry, "name", lang) || entry.id;
    const quote = localizedField(entry, "quote", lang) || "";
    const tools = (entry.tool_chain || []).join(", ");
    const starter = [
      `Entwickle aus diesem Usecase einen ausführbaren Archon-Workflow (ohne ihn direkt zu starten):`,
      `Titel: ${title}`,
      `Kategorie: ${entry.category || "—"} | Beleg: B${entry.evidence_level ?? 0}`,
      tools ? `Tools: ${tools}` : "",
      quote ? `Beschreibung: ${quote}` : "",
      `Stelle mir zuerst gezielte Rückfragen, um Auslöser, Eingaben, HITL-Gates und Zielformat festzulegen.`,
    ]
      .filter(Boolean)
      .join("\n");

    void sendMessage(starter, true);
  }, [entry, lang, sendMessage]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  const handleSaveTemplate = async () => {
    if (!extractedTemplate) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v2/workflows/templates", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(extractedTemplate),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setSavedMsg("Workflow-Vorlage gespeichert! Du findest sie jetzt unter Operations → Workflows.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Vorlage konnte nicht gespeichert werden.");
    } finally {
      setSaving(false);
    }
  };

  if (!entry) return null;

  const title = localizedField(entry, "name", lang) || entry.id;

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title={`Workflow entwickeln mit Uwe: ${title}`}
      size="lg"
    >
      <div className="flex flex-col gap-3" data-testid="usecase-uwe-dialog">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ds-border)] pb-2">
          <div className="flex items-center gap-2 text-xs">
            <Workflow className="h-4 w-4 text-[var(--ds-accent)]" />
            <span className="font-semibold text-[var(--ds-text-primary)]">Uwe (Usecase Workflow Architect)</span>
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {AGENT_ID}
            </Badge>
          </div>
          {extractedTemplate && (
            <Button size="xs" variant="primary" disabled={saving} onClick={() => void handleSaveTemplate()}>
              <Save className="h-3 w-3" />
              {saving ? "Speichere …" : "Workflow-Vorlage speichern"}
            </Button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {savedMsg}
          </div>
        )}

        <div
          ref={scrollRef}
          className="h-[360px] space-y-2.5 overflow-y-auto rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-3 text-xs"
        >
          {lines.map((line) => (
            <div
              key={line.id}
              className={
                line.role === "user"
                  ? "ml-8 rounded-xl bg-[var(--accent-soft)] p-2.5 text-[var(--ds-text-primary)]"
                  : line.role === "system"
                    ? "rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]"
                    : "mr-8 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2.5 text-[var(--ds-text-primary)]"
              }
            >
              <div className="mb-1 text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                {line.role === "user" ? "Du" : line.role === "system" ? "Usecase-Kontext" : "Uwe"}
              </div>
              <div className="whitespace-pre-wrap leading-relaxed">
                {line.text || (busy ? "Uwe denkt nach …" : "")}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || busy) return;
            const msg = input.trim();
            setInput("");
            void sendMessage(msg, false);
          }}
          className="flex items-center gap-2"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Antwort an Uwe eingeben …"
            disabled={busy}
            className="flex-1 text-xs"
          />
          <Button type="submit" size="sm" variant="primary" disabled={busy || !input.trim()}>
            <Send className="h-3.5 w-3.5" />
            Senden
          </Button>
        </form>
      </div>
    </Modal>
  );
}
