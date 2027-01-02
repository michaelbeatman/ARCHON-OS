import { useCallback, useEffect, useState } from "react";
import { Inbox, KeyRound, Mail, MessageCircle, Plane, ReceiptText, ShieldQuestion } from "lucide-react";
import { Button, Chip, EmptyState, Hint, IconTile, Pane, Skeleton, Tabs } from "@/components/ui";
import {
  apiFetch,
  type ApprovalPoliciesResponse,
  type ApprovalPolicy,
  type ApprovalRequestItem,
  type ApprovalRequestsResponse,
  type DelegationResponse,
  type DelegationSettings,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useLiveReload } from "@/lib/live";
import { longWhen, shortWhen, toMillis } from "@/lib/messageTime";
import { goTo } from "@/lib/navigate";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { RequestPane } from "./RequestPane";
import { DOMAIN_LABEL, euro, timeLeft, whyAsked, type RuleDomain } from "./rules";
import { APPROVALS_API, DELEGATION_USER_ID, SUBSTITUTE_OPTIONS, classifyError, isPendingStatus, requestStatusLabel } from "./shared";

type Mode = "open" | "done";

const ICONS = { finance: ReceiptText, email: Mail, system: KeyRound } as const;

export function QueueTab({ onChanged, onCount }: { onChanged: () => void; onCount: (n: number) => void }) {
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [policies, setPolicies] = useState<ApprovalPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<Mode>("open");
  const [selectedId, setSelectedId] = useState("");

  const load = useCallback(async () => {
    try {
      const [list, rules] = await Promise.all([
        apiFetch<ApprovalRequestsResponse>(`${APPROVALS_API}/requests`),
        apiFetch<ApprovalPoliciesResponse>(`${APPROVALS_API}/policies`),
      ]);
      setRequests(list?.requests ?? []);
      setPolicies(rules?.policies ?? []);
      setError("");
    } catch (err) {
      setError(classifyError(err).message);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener("archon:approvals-changed", onChange);
    return () => window.removeEventListener("archon:approvals-changed", onChange);
  }, [load]);
  useLiveReload(load, ["approvals", "kanban"]);

  const open = requests.filter((r) => isPendingStatus(r.status));
  useEffect(() => onCount(open.length), [open.length, onCount]);
  const visible = mode === "open" ? open : requests.filter((r) => !isPendingStatus(r.status));
  const selected = visible.find((r) => r.id === selectedId) ?? visible[0] ?? null;
  const now = Date.now();

  const ask = (request: ApprovalRequestItem) => {
    const content = [
      "Rückfrage zu einer offenen Freigabe. Bitte erkläre sie mir, ich habe noch nicht entschieden.",
      `Freigabe: ${request.title || request.id}`,
      request.amount ? `Betrag: ${euro(request.amount)}` : "",
      request.requester_id ? `Eingereicht von: ${request.requester_id}` : "",
      request.payload_json ? `Angaben: ${request.payload_json}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      sessionStorage.setItem("archon:inbox-analyze-pending", content);
    } catch {
      /* das Ereignis unten reicht, wenn der Chat schon offen ist */
    }
    window.dispatchEvent(new CustomEvent("archon:inbox-to-chat", { detail: { content } }));
    goTo("/app/operations?tab=chat");
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs<Mode>
          items={[
            { id: "open", label: "Offen", badge: open.length || undefined },
            { id: "done", label: "Erledigt" },
          ]}
          value={mode}
          onChange={setMode}
          aria-label="Stand"
        />
        <span className="ml-auto">
          <Delegation onChanged={onChanged} onError={setError} />
        </span>
      </div>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {notice ? <Hint tone="ok">{notice}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {loading ? <Skeleton className="h-16 rounded-[12px]" /> : null}
          {!loading && !visible.length ? (
            <EmptyState
              icon={<Inbox className="h-4 w-4" />}
              title={mode === "open" ? "Nichts wartet auf dich" : "Noch nichts erledigt"}
              description={mode === "open" ? "Neue Freigaben erscheinen hier von selbst." : undefined}
            />
          ) : null}
          {visible.map((r) => {
            const Icon = ICONS[r.domain as keyof typeof ICONS] ?? ShieldQuestion;
            const left = mode === "open" ? timeLeft(toMillis(r.expires_at), now) : "";
            const area = DOMAIN_LABEL[r.domain as RuleDomain] ?? r.domain ?? "Freigabe";
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                aria-pressed={selected?.id === r.id}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5 text-left",
                  selected?.id === r.id ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                )}
              >
                <IconTile>
                  <Icon className="h-4 w-4" />
                </IconTile>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">
                    {r.title || "Freigabe"}
                    {r.amount ? `, ${euro(r.amount)}` : ""}
                  </span>
                  <span className="block truncate text-xs text-[var(--ds-text-muted)]">
                    {area}, {mode === "open" ? `seit ${shortWhen(toMillis(r.created_at))}` : requestStatusLabel(r.status)}
                  </span>
                </span>
                {left ? <Chip tone={left === "überfällig" ? "bad" : "warn"}>{left}</Chip> : null}
              </button>
            );
          })}
        </div>
        {selected && mode === "open" ? (
          <RequestPane
            key={selected.id}
            request={selected}
            why={whyAsked(selected, policies)}
            inlineReason
            tools={
              <Button variant="secondary" onClick={() => ask(selected)} title="Öffnet den Chat. Die Freigabe bleibt offen.">
                <MessageCircle className="h-4 w-4" />
                Rückfrage stellen
              </Button>
            }
            onDone={(text) => {
              // Neu geladen wird schon über das Ereignis „archon:approvals-changed".
              setNotice(text);
              onChanged();
            }}
          />
        ) : selected ? (
          <Pane className="min-h-0 space-y-3 overflow-y-auto p-5 text-[13px]">
            <h2 className="text-lg font-semibold">{selected.title || "Freigabe"}</h2>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
              {(
                [
                  ["Ergebnis", requestStatusLabel(selected.status)],
                  ["Betrag", selected.amount ? euro(selected.amount) : ""],
                  ["Eingereicht", longWhen(toMillis(selected.created_at))],
                  ["Grund der Ablehnung", selected.rejected_reason ?? ""],
                  ["Erste Freigabe", selected.first_approver ?? ""],
                  ["Kennung", [selected.reference_id, selected.id].filter(Boolean).join(" · ")],
                ] as const
              ).map(([label, value]) =>
                value ? (
                  <div key={label} className="contents">
                    <dt className="text-[var(--ds-text-muted)]">{label}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </Pane>
        ) : null}
      </div>
    </div>
  );
}

/** Urlaubsmodus: wer entscheidet, solange du weg bist. */
function Delegation({ onChanged, onError }: { onChanged: () => void; onError: (text: string) => void }) {
  const [settings, setSettings] = useState<DelegationSettings | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<DelegationResponse>(`${APPROVALS_API}/delegation?user_id=${encodeURIComponent(DELEGATION_USER_ID)}`);
      setSettings(data?.delegation ?? null);
    } catch (err) {
      onError(classifyError(err).message);
    }
  }, [onError]);
  useEffect(() => {
    void load();
  }, [load]);

  const active = settings?.is_active === true || settings?.is_active === 1;
  const choose = async (id: string) => {
    setSaving(true);
    const substitute = id || settings?.substitute_id || SUBSTITUTE_OPTIONS[0]!.id;
    try {
      await apiFetch(`${APPROVALS_API}/delegation`, {
        method: "POST",
        body: {
          user_id: DELEGATION_USER_ID,
          is_active: Boolean(id),
          substitute_id: substitute,
          substitute_name: SUBSTITUTE_OPTIONS.find((o) => o.id === substitute)?.name ?? substitute,
        },
      });
      await load();
      onChanged();
    } catch (err) {
      onError(classifyError(err).message);
    }
    setSaving(false);
  };

  return (
    <label className="flex items-center gap-2 text-[13px]" title="Die Vertretung übernimmt alle offenen Freigaben, auch die Zweitprüfung.">
      <Plane className="h-4 w-4" />
      Vertretung
      <select value={active ? (settings?.substitute_id ?? "") : ""} disabled={saving} onChange={(e) => void choose(e.target.value)} className={cn(FIELD_CLASS, "w-auto!")}>
        <option value="">aus</option>
        {SUBSTITUTE_OPTIONS.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
