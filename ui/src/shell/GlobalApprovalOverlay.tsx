/**
 * Globales HITL-Freigabe-Overlay (persistentes Windows-Toast-Badge am rechten Rand).
 *
 * Lädt bei jeder gemeldeten Änderung `/api/operations/approvals/requests?status=open` (vereinigt
 * Policy-Requests, Tool-Permission-Gates `gate-*`, CEO-Kader-Vorschläge,
 * Decision-Tasks `dec:*` und Kanban-Autonomie-Freigaben `kanban:*`).
 *
 * Bleibt als kompaktes ~164x52px Badge dauerhaft am rechten Bildschirmrand
 * sichtbar, bis der Operator draufklickt und die Freigabe entscheidet.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ShieldAlert, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useFocusTrap } from "@/components/ui/useFocusTrap";
import { apiFetch, type ApprovalRequestItem } from "@/lib/api";
import { fetchOpenApprovals } from "@/lib/api/openApprovals";
import { useLiveReload } from "@/lib/live";
import { approveRequest } from "@/views/approvals/approveRequest";

const APPROVALS_API = "/api/operations/approvals";

export interface GlobalApprovalOverlayProps {
  enabled: boolean;
  onOpenApprovals: () => void;
}

export function GlobalApprovalOverlay({ enabled, onOpenApprovals }: GlobalApprovalOverlayProps) {
  const [items, setItems] = useState<ApprovalRequestItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const badgeRef = useRef<HTMLButtonElement | null>(null);
  const wasExpanded = useRef(false);

  const loadPending = useCallback(async () => {
    if (!enabled) return;
    const data = await fetchOpenApprovals();
    if (!data) return;
    const list = Array.isArray(data.requests) ? data.requests : [];
    setItems(list);
  }, [enabled]);

  // Fokus im aufgeklappten Panel halten (Tab/Shift+Tab), Escape klappt wieder zu.
  // Nur aktiv, solange das Panel auch gerendert ist (nicht im Toast-Zwischenzustand).
  const panelRef = useFocusTrap<HTMLElement>({
    active: enabled && expanded && items.length > 0,
    onEscape: () => setExpanded(false),
  });
  useEffect(() => {
    if (expanded) {
      wasExpanded.current = true;
      return;
    }
    if (!wasExpanded.current) return;
    wasExpanded.current = false;
    badgeRef.current?.focus({ preventScroll: true });
  }, [expanded]);

  useEffect(() => {
    if (!enabled) return;
    void loadPending();
    const onChanged = () => {
      void loadPending();
    };
    window.addEventListener("archon:approvals-changed", onChanged);
    return () => {
      window.removeEventListener("archon:approvals-changed", onChanged);
    };
  }, [enabled, loadPending]);
  useLiveReload(loadPending, ["approvals", "kanban"], { enabled });

  const handleDecision = async (req: ApprovalRequestItem, action: "approve" | "reject") => {
    setBusyId(req.id);
    setToastMsg(null);
    try {
      if (action === "approve") {
        await approveRequest(req.id, req.content_hash);
      } else {
        await apiFetch(`${APPROVALS_API}/requests/${encodeURIComponent(req.id)}/reject`, {
          method: "POST",
          body: { reason: "Im Schnell-Overlay abgelehnt" },
        });
      }
      setToastMsg(action === "approve" ? "✓ Freigegeben & gestartet" : "Abgelehnt");
      window.setTimeout(() => setToastMsg(null), 2600);
      await loadPending();
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
      window.dispatchEvent(new CustomEvent("archon:kanban-refresh"));
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : "Aktion fehlgeschlagen");
    } finally {
      setBusyId(null);
    }
  };

  if (!enabled || (items.length === 0 && !toastMsg)) return null;

  if (items.length === 0 && toastMsg) {
    return (
      <div className="fixed bottom-20 right-0 z-50 rounded-l-xl border border-r-0 border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-4 py-3 text-xs font-semibold text-[var(--ds-success)] shadow-2xl dark:text-[var(--ds-success)]">
        {toastMsg}
      </div>
    );
  }

  // Kleiner Zähler am rechten Rand, bleibt bis zum Klick sichtbar.
  if (!expanded) {
    return (
      <button
        ref={badgeRef}
        type="button"
        onClick={() => setExpanded(true)}
        className="archon-approval-hint fixed bottom-20 right-4 z-50 flex cursor-pointer items-center gap-2 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] py-1.5 pl-3 pr-1.5 text-[13px] font-semibold text-[var(--ds-text-primary)] shadow-lg"
        title="Offene Freigaben prüfen"
        aria-label={`${items.length} offene Freigabe(n) prüfen`}
      >
        Freigaben
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ef233c] px-1.5 text-xs text-white">{items.length}</span>
      </button>
    );
  }

  const top = items[0]!;
  const isBusy = busyId === top.id;

  return (
    <aside
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Offene Freigaben"
      className="fixed bottom-20 right-0 z-50 w-[370px] max-w-[calc(100vw-1rem)] rounded-l-xl border border-r-0 border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3.5 shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--ds-warning)]" />
          <span className="text-xs font-bold text-[var(--ds-text-primary)]">
            Freigabe erforderlich
          </span>
          <Badge tone="warning">{items.length}</Badge>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          title="Auf Badge verkleinern"
          aria-label="Auf Badge verkleinern"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2 h-[104px] space-y-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <Badge tone="neutral">{top.domain}</Badge>
          {top.reference_id && (
            <span className="truncate font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{top.reference_id}</span>
          )}
        </div>
        <p className="text-[12.5px] font-semibold leading-snug text-[var(--ds-text-primary)]">
          {top.title}
        </p>
      </div>

      {toastMsg && (
        <p className="mt-1.5 text-xs font-medium text-[var(--ds-accent)]">{toastMsg}</p>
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
          className="ml-auto text-xs"
          onClick={() => {
            setExpanded(false);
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
