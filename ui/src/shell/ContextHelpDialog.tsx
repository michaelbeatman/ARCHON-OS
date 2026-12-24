/**
 * ContextHelpDialog — native Bereichshilfe (Paket 6a).
 *
 * Ersetzt das generierte ContextHelpModalView-Capture. Die Ansicht wird
 * über einen sessionStorage-Intent (`archon:help-view-id`) übergeben —
 * gleiches Muster wie die übrigen Brücken in dieser Codebasis, weil
 * DialogHost keine Args durchreicht. Konsumiert:
 *   GET  /api/help/context/{view_id} → {title,subtitle,purpose,starter_prompt,top_actions}
 *   POST /api/help/ask {view_id, question} → {status,answer,source,error}
 * Fallback-Antworten (`degraded`/`fallback`/`heuristic`) werden als
 * „Keine KI-Antwort – Offline-Hilfe" gekennzeichnet, nie als KI verkauft.
 */
import { useEffect, useState } from "react";
import { Bot, HelpCircle, Send, Sparkles } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

const VIEW_INTENT_KEY = "archon:help-view-id";

/** Native Helfer-Öffnung: Intent setzen + Dialog-Event dispatchen. */
export function openContextHelp(viewId: string): void {
  try {
    window.sessionStorage.setItem(VIEW_INTENT_KEY, viewId || "operations");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openContextHelp" } }));
}

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

interface HelpContext {
  title?: string;
  subtitle?: string;
  purpose?: string;
  starter_prompt?: string;
  top_actions?: string[];
}

export function ContextHelpDialog() {
  const { t } = useI18n();
  const [viewId] = useState(() => {
    try {
      return window.sessionStorage.getItem(VIEW_INTENT_KEY) || "operations";
    } catch {
      return "operations";
    }
  });
  const [ctx, setCtx] = useState<HelpContext | null>(null);
  const [ctxError, setCtxError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [answerFallback, setAnswerFallback] = useState(false);
  const [answerSource, setAnswerSource] = useState<string>("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/help/context/${encodeURIComponent(viewId)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as HelpContext;
        if (!alive) return;
        setCtx(data);
        setQuestion(data.starter_prompt || "");
      } catch (e) {
        if (!alive) return;
        setCtxError(e instanceof Error ? e.message : "Fehler");
      }
    })();
    return () => {
      alive = false;
    };
  }, [viewId]);

  const ask = async () => {
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setAskError(null);
    setAnswer(null);
    try {
      const res = await fetch("/api/help/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view_id: viewId, question: q }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        answer?: string;
        error?: string;
        source?: string;
      };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (data.status === "error") throw new Error(data.error || "EMPTY_HELP_RESPONSE");
      if (!data.answer) throw new Error("EMPTY_HELP_RESPONSE");
      setAnswer(data.answer);
      setAnswerFallback(data.status === "degraded" || data.status === "fallback" || data.source === "heuristic");
      setAnswerSource(data.source || "");
    } catch (e) {
      setAskError(e instanceof Error ? e.message : "Fehler");
    } finally {
      setAsking(false);
    }
  };

  return (
    <Modal
      open
      onClose={closeDialog}
      size="lg"
      title={
        <span className="inline-flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden />
          {ctx?.title || t("ui.help_modal.title", "Bereichshilfe")}
        </span>
      }
      subtitle={ctx?.subtitle || t("ui.help_modal.subtitle", "System-Assistent & Kurzanleitung")}
      footer={
        <Button variant="primary" size="sm" onClick={closeDialog} className="ml-auto">
          {t("ui.help_modal.understood", "Verstanden")}
        </Button>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
          <span className="font-mono font-sans! text-xs font-bold uppercase text-[var(--muted-foreground)]">
            {t("ui.help_modal.purpose_label", "Funktion & Nutzen")}
          </span>
          {ctxError ? (
            <p className="font-mono font-sans! text-[var(--ds-danger)]" role="alert">
              Fehler beim Laden des Hilfe-Kontexts: {ctxError}
            </p>
          ) : (
            <p className="leading-relaxed text-[var(--foreground)]">{ctx?.purpose || "Lade Kontext…"}</p>
          )}
        </div>

        {!!ctx?.top_actions?.length && (
          <div className="space-y-1.5">
            <span className="font-mono font-sans! text-xs font-bold uppercase text-[var(--muted-foreground)]">
              {t("ui.help_modal.actions_label", "Zentrale Aktionen in dieser Ansicht")}
            </span>
            <div className="space-y-1.5">
              {ctx.top_actions.map((act, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 font-mono font-sans! text-xs text-[var(--foreground)]"
                >
                  <span className="font-bold text-[var(--ds-text-secondary)]">›</span>
                  <span>{act}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold">
              <Bot className="h-4 w-4 text-[var(--ds-success)]" aria-hidden />
              {t("ui.help_modal.ask_label", "Frage an den System-Assistenten")}
            </span>
            <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-medium text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              {asking ? t("ui.help_modal.status_waiting", "Analysiert…") : t("ui.help_modal.status_ready", "Bereit")}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuestion(ctx?.starter_prompt || "Was sind die wichtigsten Funktionen dieser Ansicht?")}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--border)] bg-[var(--card)] p-2.5 text-left font-mono font-sans! text-xs text-[var(--muted-foreground)] transition hover:border-[var(--ds-border)] hover:text-[var(--foreground)]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--ds-success)]" aria-hidden />
            <span className="truncate">{ctx?.starter_prompt || t("ui.help_modal.starter_fallback", "Empfohlene Frage laden…")}</span>
          </button>
          <div className="flex gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void ask();
              }}
              placeholder={t("ui.help_modal.input_placeholder", "Frage zu dieser Ansicht oder den Optionen stellen…")}
              aria-label={t("ui.help_modal.ask_label", "Frage an den System-Assistenten")}
              disabled={asking}
            />
            <Button variant="primary" size="sm" disabled={asking || !question.trim()} onClick={() => void ask()}>
              <Send className="h-3.5 w-3.5" />
              {t("ui.help_modal.submit", "Fragen")}
            </Button>
          </div>
          {askError && (
            <p className="font-mono font-sans! text-xs text-[var(--ds-danger)]" role="alert">
              Fehler: {askError}
            </p>
          )}
          {answer && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 leading-relaxed" role="status">
              <div
                className={`mb-1 font-mono font-sans! text-xs uppercase ${answerFallback ? "text-[var(--ds-danger)]" : "text-[var(--muted-foreground)]"}`}
              >
                {answerFallback
                  ? `Keine KI-Antwort – Offline-Hilfe (${answerSource || "Heuristik"}):`
                  : `Assistent (${answerSource || "KI"}):`}
              </div>
              <p className="whitespace-pre-wrap text-xs text-[var(--foreground)]">{answer}</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
