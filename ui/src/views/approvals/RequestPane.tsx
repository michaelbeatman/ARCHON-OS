import { useEffect, useState, type ReactNode } from "react";
import { HelpCircle, KeyRound } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Pane } from "@/components/ui";
import { apiFetch, type ApprovalActionResponse, type ApprovalRequestItem } from "@/lib/api";
import { longWhen, toMillis } from "@/lib/messageTime";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { approveRequest } from "./approveRequest";
import { briefText } from "./briefText";
import { formatAmount } from "./shared";

/** Freigabe aus der Warteschlange samt der Zusatzangaben, die der Server je nach Art mitschickt. */
export type OpenRequest = ApprovalRequestItem & { reason?: string; description?: string; tool?: string; agent_id?: string };

export function isRights(request: OpenRequest): boolean {
  return /^gate-/.test(request.id) || /permission|rights|system|tool|security/i.test(request.domain ?? "");
}

/** Zeigt eine Ansicht die Freigaben selbst, braucht es den schwebenden Hinweis am Rand nicht. */
export function useOwnApprovalList(active: boolean) {
  useEffect(() => {
    if (!active) return;
    document.body.classList.add("archon-approvals-shown");
    return () => document.body.classList.remove("archon-approvals-shown");
  }, [active]);
}

const PAYLOAD_LABELS: Record<string, string> = {
  package: "Paket",
  paket: "Paket",
  command: "Befehl",
  exact_text: "Genau das passiert",
  tool: "Werkzeug",
  tool_name: "Werkzeug",
  path: "Pfad",
  url: "Adresse",
  reason: "Wofür",
  purpose: "Wofür",
  description: "Beschreibung",
  impact: "Wirkung",
  wirkung: "Wirkung",
  scope: "Gültig für",
  recipient: "Empfänger",
  model: "Modell",
};

function payloadOf(request: OpenRequest): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(request.payload_json || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function factsOf(request: OpenRequest, nameOf: (id: string) => string): Array<[string, string]> {
  const payload = payloadOf(request);
  const facts: Array<[string, string]> = [];
  const add = (label: string, value: unknown) => {
    const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
    if (text && !facts.some(([known, shown]) => known === label || shown === text)) facts.push([label, text]);
  };
  for (const [key, label] of Object.entries(PAYLOAD_LABELS)) add(label, payload[key]);
  add("Wofür", request.reason);
  add("Beschreibung", request.description);
  add("Werkzeug", request.tool);
  if (request.amount) add("Betrag", formatAmount(request.amount, request.currency));
  const who = request.requester_id || request.agent_id || request.created_by;
  if (who) add("Angefragt von", nameOf(who));
  if (request.first_approver) add("Erste Freigabe", nameOf(request.first_approver));
  if (request.expires_at) add("Läuft ab", longWhen(toMillis(request.expires_at)));
  return facts;
}

/** Rechte Seite für eine offene Freigabe: worum es geht, dann Erlauben oder Verbieten. */
export function RequestPane({
  request,
  nameOf = (id) => id,
  tools,
  why,
  inlineReason,
  onDone,
}: {
  request: OpenRequest;
  nameOf?: (id: string) => string;
  /** Weitere Knöpfe links in der Leiste. */
  tools?: ReactNode;
  /** Warum gefragt wird, in einem Satz. */
  why?: string;
  /** Feld für den Ablehnungsgrund steht direkt unter den Angaben. */
  inlineReason?: boolean;
  onDone: (notice: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const rights = isRights(request);
  const brief = briefText(payloadOf(request).body);

  const run = async (work: () => Promise<unknown>, notice: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
      onDone(notice);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const allow = () => run(() => approveRequest(request.id, request.content_hash), rights ? "Erlaubt." : "Freigegeben.");
  const deny = () =>
    run(
      () => apiFetch<ApprovalActionResponse>(`/api/operations/approvals/requests/${encodeURIComponent(request.id)}/reject`, { method: "POST", body: { reason: reason.trim() } }),
      rights ? "Verboten." : "Abgelehnt.",
    );

  return (
    <Pane className="flex h-full min-h-[380px] flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <div>
          <h2 className="text-lg font-semibold break-words">{request.title || "Freigabe"}</h2>
          <p className="text-xs text-[var(--ds-text-muted)]">
            {[rights ? "Rechte-Anfrage" : "Freigabe", longWhen(toMillis(request.created_at))].filter(Boolean).join(" · ")}
          </p>
        </div>
        {request.requires_four_eyes || request.requires_passkey || String(request.status).startsWith("escalated") ? (
          <div className="flex flex-wrap gap-1.5">
            {request.requires_four_eyes ? <Chip>Zwei Personen müssen zustimmen</Chip> : null}
            {request.requires_passkey ? (
              <Chip>
                <KeyRound className="h-3 w-3" />
                Mit Passkey bestätigen
              </Chip>
            ) : null}
            {String(request.status).startsWith("escalated") ? <Chip tone="warn">Wartet schon lange</Chip> : null}
          </div>
        ) : null}
        {why ? <Hint icon={<HelpCircle className="h-4 w-4" />}>{why}</Hint> : null}
        <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-[max-content_minmax(0,1fr)]">
          {factsOf(request, nameOf).map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
        {brief ? (
          <section>
            <h3 className="mb-1.5 text-[13px] font-semibold">Auftrag</h3>
            <div className="max-h-[320px] overflow-y-auto rounded-[10px] border border-[var(--ds-border)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">{brief}</div>
          </section>
        ) : null}
        {inlineReason ? (
          <label className="block space-y-1">
            <span className="block text-[13px] font-semibold">Grund (bei Ablehnung Pflicht)</span>
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={2000} placeholder="Der Agent liest das." className={FIELD_CLASS} />
          </label>
        ) : null}
        <Fold label="Rohdaten">
          <pre className="max-h-72 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs whitespace-pre-wrap select-text">
            {JSON.stringify({ ...request, payload_json: undefined, inhalt: payloadOf(request) }, null, 2)}
          </pre>
        </Fold>
      </div>
      <div className="shrink-0 space-y-2 border-t border-[var(--ds-border)] px-4 py-3">
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {denying ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim()) void deny();
            }}
          >
            <span className="min-w-[200px] flex-1">
              <Input autoFocus value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Warum nicht? Der Agent liest das." aria-label="Begründung" maxLength={2000} />
            </span>
            <Button variant="ghost" onClick={() => setDenying(false)}>
              Abbrechen
            </Button>
            <Button type="submit" variant="danger" disabled={busy || !reason.trim()}>
              {rights ? "Verbieten" : "Ablehnen"}
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {tools}
            <span className="ml-auto flex gap-2">
              <Button disabled={busy || (inlineReason && !reason.trim())} onClick={() => (inlineReason ? void deny() : setDenying(true))}>
                {rights ? "Verbieten" : "Ablehnen"}
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => void allow()}>
                {busy ? "Einen Moment …" : rights ? "Erlauben" : "Freigeben"}
              </Button>
            </span>
          </div>
        )}
      </div>
    </Pane>
  );
}
