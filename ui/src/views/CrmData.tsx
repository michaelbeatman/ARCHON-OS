/**
 * CrmData — lädt das originale CRM-Studio (/static/js/crm_studio.js) 1:1
 * in die Capture-Ansicht (#view-addresses / #crm-kontakte-table-body),
 * sobald der Host im DOM erscheint (inkl. Subtab-Wechsel über SubStateSwitch).
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

export function CrmData({ viewId }: { viewId: string }) {
  useEffect(() => {
    if (viewId !== "addresses") return;
    let alive = true;
    const mountCrm = async () => {
      const host = document.getElementById("crm-kontakte-table-body");
      if (!host || host.dataset.crmMounted === "1") return;
      host.dataset.crmMounted = "1";
      try {
        await scriptLaden("/static/js/crm_studio.js");
      } catch {
        return;
      }
      if (!alive) return;
      const w = window as unknown as { initAddressesView?: () => void };
      if (typeof w.initAddressesView === "function") w.initAddressesView();
    };
    void mountCrm();
    const obs = new MutationObserver(() => {
      void mountCrm();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, [viewId]);

  return null;
}
