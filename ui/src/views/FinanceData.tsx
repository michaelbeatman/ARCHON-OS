/**
 * FinanceData — lädt das originale Finance- & Treasury-Studio
 * (/static/js/finance_controller.js + /static/js/treasury_studio.js) 1:1
 * in die Rechnungswesen-Ansicht (#finance-receipts-tbody).
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

export function FinanceData() {
  useEffect(() => {
    let alive = true;
    const mountFinance = async () => {
      const host = document.getElementById("finance-receipts-tbody");
      if (!host || host.dataset.financeMounted === "1") return;
      host.dataset.financeMounted = "1";
      try {
        await Promise.all([
          scriptLaden("/static/js/finance_controller.js"),
          scriptLaden("/static/js/treasury_studio.js"),
        ]);
      } catch {
        return;
      }
      if (!alive) return;
      const w = window as unknown as { initFinanceView?: () => Promise<void> | void };
      if (typeof w.initFinanceView === "function") void w.initFinanceView();
    };
    void mountFinance();
    const obs = new MutationObserver(() => {
      void mountFinance();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      alive = false;
      obs.disconnect();
    };
  }, []);

  return null;
}
