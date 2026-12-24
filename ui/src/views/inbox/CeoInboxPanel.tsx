import React, { useState } from "react";
import { RefreshCw, Send } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { CeoInboxMessage, CeoInboxPriority } from "@/lib/api";
import { AdminGateHint } from "./Feedback";
import { Banner } from "@/components/ui";
import { PRIORITIES, PRIORITY_TONES, type TFn } from "./shared";
import type { InboxController } from "./useInbox";

export function CeoInboxPanel({ controller, t }: { controller: InboxController; t: TFn }) {
  const [source, setSource] = useState("ui-inbox");
  const [priority, setPriority] = useState<CeoInboxPriority>("P2");
  const [payloadText, setPayloadText] = useState("");
  const [traceId, setTraceId] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const counts = controller.ceoCounts ?? {};
  const messages = controller.ceoMessages ?? [];

  const submit = async () => {
    setLocalError(null);
    controller.clearCeoSubmitState();
    const trimmedSource = source.trim();
    if (!trimmedSource) {
      setLocalError("Quelle darf nicht leer sein.");
      return;
    }
    let payload: Record<string, unknown> = {};
    const raw = payloadText.trim();
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setLocalError("Payload muss ein JSON-Objekt sein.");
          return;
        }
        payload = parsed as Record<string, unknown>;
      } catch (error) {
        setLocalError(`Payload ist kein gültiges JSON: ${(error as Error).message}`);
        return;
      }
    }
    const ok = await controller.submitCeoMessage({
      source: trimmedSource,
      priority,
      payload,
      trace_id: traceId.trim(),
    });
    if (ok) {
      setPayloadText("");
      setTraceId("");
    }
  };

  if (controller.ceoGate === "locked" && controller.ceoError) {
    return <AdminGateHint status={503} message={controller.ceoError} />;
  }

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>{t("view.inbox.ceo_submit", "Neue Anweisung an CEO-Inbox")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <Field label={t("view.inbox.ceo_source", "Quelle")}>
            <Input
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="z. B. ui-inbox"
              className="h-8 text-xs"
            />
          </Field>

          <Field label={t("view.inbox.ceo_priority", "Priorität")}>
            <Select
              value={priority}
              onChange={(event) => setPriority(event.target.value as CeoInboxPriority)}
            >
              {PRIORITIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label={t("view.inbox.ceo_payload", "Payload (JSON-Objekt)")}
            hint="Optional. Muss ein JSON-Objekt sein."
          >
            <textarea
              value={payloadText}
              onChange={(event) => setPayloadText(event.target.value)}
              rows={6}
              spellCheck={false}
              placeholder={'{\n  "aufgabe": "…"\n}'}
              className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 font-mono font-sans! text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </Field>

          <Field label={t("view.inbox.ceo_trace", "Trace-ID")} hint="Optional.">
            <Input
              value={traceId}
              onChange={(event) => setTraceId(event.target.value)}
              placeholder="leer = automatisch"
              className="h-8 font-mono font-sans! text-xs"
            />
          </Field>

          {localError && <Banner tone="danger">{localError}</Banner>}
          {controller.ceoSubmitError && (
            <Banner tone="danger" title="Übermittlung fehlgeschlagen">
              {controller.ceoSubmitError}
            </Banner>
          )}
          {controller.ceoSubmitNotice && (
            <Banner tone="success" onDismiss={controller.clearCeoSubmitState}>
              {controller.ceoSubmitNotice}
            </Banner>
          )}

          <Button
            variant="primary"
            size="sm"
            onClick={() => void submit()}
            disabled={controller.ceoSubmitting}
            className="w-full"
          >
            <Send className="mr-1.5 h-3.5 w-3.5" />
            {controller.ceoSubmitting ? "Sende…" : t("view.inbox.ceo_send", "An CEO-Inbox senden")}
          </Button>

          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            Hinweis: Dieser Endpunkt erfordert Admin-Rechte (Antwort 503 ohne Admin-Session).
          </p>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>{t("view.inbox.ceo_messages", "Eingegangene Anweisungen")}</CardTitle>
            <Badge tone="neutral">{counts.total ?? messages.length}</Badge>
          </div>
          <div className="flex items-center gap-1.5">
            {PRIORITIES.map((option) => (
              <Badge key={option} tone={PRIORITY_TONES[option] ?? "neutral"}>
                {option}: {counts[option] ?? 0}
              </Badge>
            ))}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void controller.loadCeoMessages()}
              title="Neu laden"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", controller.ceoLoading && "animate-spin")} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {controller.ceoError && !controller.ceoLoading && (
            <Banner tone="danger" title="CEO-Inbox nicht lesbar">
              {controller.ceoError}
            </Banner>
          )}
          {!controller.ceoLoading && messages.length === 0 ? (
            <EmptyState
              title={t("view.inbox.ceo_empty", "Noch keine Anweisungen")}
              description="Sende links die erste Anweisung – sie erscheint anschließend hier als Quittung."
            />
          ) : (
            messages.map((message, index) => (
              <CeoMessageRow key={message.id ?? `ceo-${index}`} message={message} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </span>
      {children}
      {hint && <span className="block text-xs text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

function CeoMessageRow({ message }: { message: CeoInboxMessage }) {
  const priority = String(message.priority ?? "P2");
  const payloadKeys = Object.keys(message.payload ?? {});
  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={PRIORITY_TONES[priority] ?? "neutral"}>{priority}</Badge>
        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
          {message.source || "(ohne Quelle)"}
        </span>
        {message.status && <Badge tone="success">{message.status}</Badge>}
        <span className="ml-auto font-mono font-sans! text-xs text-[var(--text-muted)]">
          {message.received_at ?? "—"}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono font-sans! text-xs text-[var(--text-muted)]">
        <span>id: {message.id ?? "—"}</span>
        <span>trace: {message.trace_id || "—"}</span>
        {message.zustaendig && <span>zuständig: {message.zustaendig}</span>}
        {message.telegram_ack?.status && <span>tg: {message.telegram_ack.status}</span>}
      </div>
      {payloadKeys.length > 0 && (
        <pre className="select-text mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-xs)] bg-[var(--surface-canvas)] p-1.5 font-mono font-sans! text-xs text-[var(--text-secondary)]">
          {JSON.stringify(message.payload, null, 2)}
        </pre>
      )}
    </div>
  );
}
