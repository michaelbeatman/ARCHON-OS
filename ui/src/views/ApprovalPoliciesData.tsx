/**
 * ApprovalPoliciesData — rendert die native React-Ansicht (ApprovalPoliciesView)
 * direkt in #view-approval-policies.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { clearPlaceholder } from "@/views/clearPlaceholder";

const ApprovalPoliciesView = lazy(() =>
  import("@/views/approvals/ApprovalPoliciesView").then((m) => ({ default: m.ApprovalPoliciesView })),
);

export function ApprovalPoliciesData({ viewId }: { viewId?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (viewId && viewId !== "approval-policies") return;
    const sync = () => {
      const el = document.getElementById("view-approval-policies");
      if (el) {
        clearPlaceholder(el);
        setHost((prev) => (prev === el ? prev : el));
      }
    };
    sync();
    const obs = new MutationObserver(() => sync());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [viewId]);

  if ((viewId && viewId !== "approval-policies") || !host) return null;

  return createPortal(
    <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
      <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--text-muted)]">Lade Freigaberichtlinien…</div>}>
        <ApprovalPoliciesView />
      </Suspense>
    </div>,
    host,
  );
}
