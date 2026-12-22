/**
 * Globales HITL-Freigabe-Overlay (rechts oben schwebend über allen Ansichten).
 *
 * Pollt `/api/operations/approvals/requests?status=pending` (vereinigt
 * Policy-Requests, Tool-Permission-Gates `gate-*`, CEO-Kader-Vorschläge
 * `cadre_model_change` und Mission-Freigaben) und erlaubt 1-Klick-Freigabe
 * oder direkten Sprung zu "Autonomie & Freigaben" aus jeder Ansicht heraus.
 */
import { useCallback, useEffect, useState } from "react";
import { Check, ChevronRight, ShieldAlert, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { apiFetch, type ApprovalRequestItem, type ApprovalRequestsResponse } from "@/lib/api";

const APPROVALS_API = "/api/operations/approvals";

export interface GlobalApprovalOverlayProps {
  enabled: boolean;
  onOpenApprovals: () => void;
}

export function GlobalApprovalOverlay({ enabled, onOpenApprovals }: GlobalApprovalOverlayProps) {
  const [items, setItems] = useState<ApprovalRequestItem[]>([]);
  const [minimized, setMinimized] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await apiFetch<ApprovalRequestsResponse>(`${APPROVALS_API}/requests?status=pending`);
      const list = Array.isArray(data?.requests) ? data.requests : [];
      setItems(list);
    } catch {
      /* leise ignorieren bei temporärem Verbindungsabbruch */
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void loadPending();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadPending();
    }, 20000);
    const onChanged = () => {
      setMinimized(false);
      void loadPending();
    };
    window.addEventListener("archon:approvals-changed", onChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("archon:approvals-changed", onChanged);
    };
  }, [enabled, loadPending]);

  const handleDecision = async (req: ApprovalRequestItem, action: "approve" | "reject") => {
    setBusyId(req.id);
    setToastMsg(null);
    try {
      await apiFetch(
        `${APPROVALS_API}/requests/${encodeURIComponent(req.id)}/${action}`,
        action === "approve"
          ? { method: "POST" }
          : { method: "POST", body: JSON.stringify({ reason: "Im Schnell-Overlay abgelehnt" }) },
      );
      setToastMsg(action === "approve" ? "✓ Freigegeben" : "Abgelehnt");
      window.setTimeout(() => setToastMsg(null), 2600);
      await loadPending();
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : "Aktion fehlgeschlagen");
    } finally {
      setBusyId(null);
    }
  };

  if (!enabled || (items.length === 0 && !toastMsg)) return null;

  if (items.length === 0 && toastMsg) {
    return (
      <div className="fixed top-20 right-5 z-50 rounded-[var(--ds-radius-lg)] border border-emerald-500/40 bg-[var(--ds-bg-surface)] px-3.5 py-2 text-[12px] font-semibold text-emerald-700 shadow-lg dark:text-emerald-300">
        {toastMsg}
      </div>
    );
  }

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className="fixed top-20 right-5 z-50 flex cursor-pointer items-center gap-2 rounded-full border border-amber-500/50 bg-[var(--ds-bg-surface)] px-3.5 py-2 text-[12px] font-bold text-[var(--ds-text-primary)] shadow-lg transition hover:border-[var(--ds-accent)]"
        title="Offene Freigaben anzeigen"
      >
        <ShieldAlert className="h-4 w-4 text-amber-500" />
        <span>{items.length} Freigabe{items.length > 1 ? "n" : ""}</span>
      </button>
    );
  }

  const top = items[0]!;
  const isBusy = busyId === top.id;

  return (
    <aside
      aria-label="Offene Freigaben"
      className="fixed top-20 right-5 z-50 w-[370px] max-w-[calc(100vw-2rem)] rounded-[var(--ds-radius-lg)] border border-amber-500/45 bg-[var(--ds-bg-surface)] p-3.5 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
          <span className="text-[12px] font-bold text-[var(--ds-text-primary)]">
            Freigabe erforderlich
          </span>
          <Badge tone="warning">{items.length}</Badge>
        </div>
        <button
          type="button"
          onClick={() => setMinimized(true)}
          className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          title="Minimieren"
          aria-label="Minimieren"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 space-y-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <Badge tone="neutral">{top.domain}</Badge>
          {top.reference_id && (
            <span className="truncate font-mono text-[10px] text-[var(--ds-text-muted)]">{top.reference_id}</span>
          )}
        </div>
        <p className="text-[12.5px] font-semibold leading-snug text-[var(--ds-text-primary)]">
          {top.title}
        </p>
      </div>

      {toastMsg && (
        <p className="mt-1.5 text-[11px] font-medium text-[var(--ds-accent)]">{toastMsg}</p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          variant="primary"
          disabled={isBusy}
          onClick={() => void handleDecision(top, "approve")}
        >
          <Check className="h-3.5 w-3.5" />
          Freigeben
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={isBusy}
          onClick={() => void handleDecision(top, "reject")}
        >
          <X className="h-3.5 w-3.5" />
          Ablehnen
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-[11px]"
          onClick={() => {
            setMinimized(true);
            onOpenApprovals();
          }}
        >
          Alle öffnen
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </aside>
  );
}
