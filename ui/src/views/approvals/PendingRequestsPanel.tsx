import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Inbox, RefreshCw, ShieldQuestion, X } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Skeleton } from "@/components/ui";
import { apiFetch, type ApprovalActionResponse, type ApprovalRequestItem, type ApprovalRequestsResponse } from "@/lib/api";
import { gateProofHeaders } from "./gateProof";
import { cn } from "@/lib/cn";
import {
  APPROVALS_API,
  classifyError,
  formatAmount,
  formatClock,
  isPendingStatus,
  requestStatusLabel,
  requestStatusTone,
  type ApprovalError,
  type TFn,
} from "@/views/approvals/shared";
import { ErrorBanner, NoticeBanner } from "@/views/approvals/Feedback";

export interface PendingRequestsPanelProps {
  t: TFn;
  /** Called after a successful approve/reject so the audit chain can refresh. */
  onChanged: () => void;
}

type FilterMode = "open" | "all";

export function PendingRequestsPanel({ t, onChanged }: PendingRequestsPanelProps) {
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<ApprovalError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>("open");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");
  const [rejectBusy, setRejectBusy] = useState<boolean>(false);

  const load = useCallback(async (signal?: AbortSignal, background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await apiFetch<ApprovalRequestsResponse>(`${APPROVALS_API}/requests`, { signal });
      setRequests(data?.requests ?? []);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(classifyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const visible = useMemo(
    () => (filter === "open" ? requests.filter((r) => isPendingStatus(r.status)) : requests),
    [requests, filter],
  );
  const openCount = useMemo(() => requests.filter((r) => isPendingStatus(r.status)).length, [requests]);

  const approve = useCallback(
    async (req: ApprovalRequestItem) => {
      setBusyId(req.id);
      setError(null);
      setNotice(null);
      try {
        await apiFetch<ApprovalActionResponse>(
          `${APPROVALS_API}/requests/${encodeURIComponent(req.id)}/approve`,
          { method: "POST", body: {}, headers: await gateProofHeaders(req.id) },
        );
        setNotice(
          t("view.approval_policies.approve_ok", "Freigabe für „{title}“ wurde erteilt.", {
            title: req.title || req.id,
          }),
        );
        await load(undefined, true);
        onChanged();
      } catch (err) {
        setError(classifyError(err));
      } finally {
        setBusyId(null);
      }
    },
    [load, onChanged, t],
  );

  const openReject = useCallback((req: ApprovalRequestItem) => {
    setRejectId(req.id);
    setRejectReason("");
    setError(null);
    setNotice(null);
  }, []);

  const confirmReject = useCallback(async () => {
    if (!rejectId) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setError({
        kind: "generic",
        message: t(
          "view.approval_policies.reject_reason_required",
          "Eine Ablehnung erfordert zwingend eine Begründung.",
        ),
      });
      return;
    }
    setRejectBusy(true);
    setError(null);
    try {
      await apiFetch<ApprovalActionResponse>(
        `${APPROVALS_API}/requests/${encodeURIComponent(rejectId)}/reject`,
        { method: "POST", body: { reason } },
      );
      setNotice(t("view.approval_policies.reject_ok", "Anfrage wurde mit Begründung abgelehnt."));
      setRejectId(null);
      setRejectReason("");
      await load(undefined, true);
      onChanged();
    } catch (err) {
      setError(classifyError(err));
    } finally {
      setRejectBusy(false);
    }
  }, [rejectId, rejectReason, load, onChanged, t]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <Inbox className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.approval_policies.queue_title", "Offene Freigabe-Anfragen")}</CardTitle>
          <Badge tone={openCount > 0 ? "warning" : "neutral"}>{openCount}</Badge>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="xs"
            variant={filter === "open" ? "primary" : "ghost"}
            onClick={() => setFilter("open")}
          >
            {t("view.approval_policies.filter_open", "Offen")}
          </Button>
          <Button
            size="xs"
            variant={filter === "all" ? "primary" : "ghost"}
            onClick={() => setFilter("all")}
          >
            {t("view.approval_policies.filter_all", "Alle")}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            title={t("view.approval_policies.refresh_title", "Anfragen aktualisieren")}
            aria-label={t("view.approval_policies.refresh_title", "Anfragen aktualisieren")}
            onClick={() => void load(undefined, true)}
            disabled={refreshing}
          >
            <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {error && <ErrorBanner error={error} t={t} />}
        {notice && (
          <NoticeBanner
            tone="success"
            title={t("view.approval_policies.action_ok_title", "Aktion ausgeführt")}
            message={notice}
          />
        )}

        {loading && requests.length === 0 && (
          <div className="space-y-1.5">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}

        {!loading && visible.length === 0 && (
          <EmptyState
            icon={<ShieldQuestion className="w-5 h-5" />}
            title={t("view.approval_policies.queue_empty", "Keine offenen Freigaben")}
            description={t(
              "view.approval_policies.pending_hint_title",
              "Alle Anfragen sind bearbeitet — neue Freigaben erscheinen hier automatisch.",
            )}
          />
        )}

        {visible.length > 0 && (
          <div className="overflow-x-auto archon-scroll">
            <table className="w-full border-collapse text-left select-text">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <th className="py-1.5 pr-2 font-semibold">
                    {t("view.approval_policies.th_id_title", "ID / Titel")}
                  </th>
                  <th className="py-1.5 px-2 font-semibold">
                    {t("view.approval_policies.th_area", "Bereich")}
                  </th>
                  <th className="py-1.5 px-2 font-semibold text-right">
                    {t("view.approval_policies.th_amount", "Betrag")}
                  </th>
                  <th className="py-1.5 px-2 font-semibold">
                    {t("view.approval_policies.th_status", "Status")}
                  </th>
                  <th className="py-1.5 pl-2 font-semibold text-right">
                    {t("view.approval_policies.th_actions", "Aktion")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((req) => {
                  const pending = isPendingStatus(req.status);
                  const busy = busyId === req.id;
                  return (
                    <tr
                      key={req.id}
                      className="border-b border-[var(--border-subtle)] last:border-0 align-top"
                    >
                      <td className="py-2 pr-2">
                        <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                          {req.title || t("view.approval_policies.untitled", "Ohne Titel")}
                        </div>
                        <div className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-0.5">
                          {req.reference_id ? `${req.reference_id} · ` : ""}
                          {req.id}
                        </div>
                        {req.status === "escalated" && (
                          <div className="text-xs font-mono font-sans! text-[var(--status-danger)] mt-0.5">
                            {t("view.approval_policies.escalated_hint", "Eskaliert um {time}", {
                              time: formatClock(req.escalated_at),
                            })}
                          </div>
                        )}
                        {req.status === "first_approved" && (
                          <div className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-0.5">
                            {t("view.approval_policies.first_approver_hint", "1. Freigabe: {user}", {
                              user: req.first_approver || "—",
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <Badge tone="neutral" className="text-xs">
                          {req.domain || "—"}
                        </Badge>
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-sans! text-xs text-[var(--text-primary)] whitespace-nowrap">
                        {formatAmount(req.amount, req.currency)}
                      </td>
                      <td className="py-2 px-2">
                        <Badge tone={requestStatusTone(req.status)} className="text-xs">
                          {requestStatusLabel(req.status)}
                        </Badge>
                        {req.requires_four_eyes ? (
                          <div className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-1">
                            {t("view.approval_policies.four_eyes_tag", "4-Augen")}
                          </div>
                        ) : null}
                        {req.rejected_reason && (
                          <div className="text-xs text-[var(--text-muted)] mt-1 max-w-[220px] break-words">
                            {req.rejected_reason}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pl-2">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="xs"
                            variant="success"
                            disabled={!pending || busy || rejectId === req.id}
                            onClick={() => void approve(req)}
                          >
                            <Check className="w-3 h-3" />
                            {t("view.approval_policies.approve", "Freigeben")}
                          </Button>
                          <Button
                            size="xs"
                            variant="danger"
                            disabled={!pending || busy || rejectId === req.id}
                            onClick={() => openReject(req)}
                          >
                            <X className="w-3 h-3" />
                            {t("view.approval_policies.reject_title", "Ablehnen")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {rejectId && (
          <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5 space-y-2">
            <p className="text-xs font-semibold text-[var(--status-danger)]">
              {t("view.approval_policies.reject_dialog_title", "Ablehnung begründen (Pflichtfeld)")}
            </p>
            <Input
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder={t(
                "view.approval_policies.ph_reject_reason",
                "Grund der Ablehnung (z. B. Beleg fehlt, Betrag unplausibel)…",
              )}
              maxLength={2000}
              autoFocus
            />
            <div className="flex items-center justify-end gap-1.5">
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setRejectId(null);
                  setRejectReason("");
                }}
                disabled={rejectBusy}
              >
                {t("view.approval_policies.cancel", "Abbrechen")}
              </Button>
              <Button
                size="xs"
                variant="danger"
                onClick={() => void confirmReject()}
                disabled={rejectBusy || !rejectReason.trim()}
              >
                {rejectBusy
                  ? t("view.approval_policies.saving", "Speichere…")
                  : t("view.approval_policies.reject_confirm", "Ablehnung bestätigen")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
