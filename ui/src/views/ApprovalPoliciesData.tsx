/**
 * ApprovalPoliciesData — lädt die originale Approval-Policy-Engine
 * (/static/js/approval_policies_controller.js) 1:1 in #approvals-tab-finance.
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

export function ApprovalPoliciesData({ viewId }: { viewId: string }) {
  useEffect(() => {
    if (viewId !== "approval-policies") return;
    let alive = true;
    const mountApprovals = async () => {
      const host = document.getElementById("approvals-tab-finance");
      if (!host || host.dataset.approvalsMounted === "1") return;
      host.dataset.approvalsMounted = "1";
      try {
        await scriptLaden("/static/js/approval_policies_controller.js");
      } catch {
        return;
      }
      if (!alive) return;
      const w = window as unknown as { initApprovalPoliciesView?: () => Promise<void> | void };
      if (typeof w.initApprovalPoliciesView === "function") void w.initApprovalPoliciesView();
    };
    void mountApprovals();
    const obs = new MutationObserver(() => {
      void mountApprovals();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [viewId]);

  return null;
}
