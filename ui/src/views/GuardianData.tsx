/**
 * GuardianData — bindet den echten Legacy-Controller (guardian.js) auf Token-Guard
 * (#guard-kpi-tokens) an, inkl. Stats, Tagesbudget, Plugins, Sessions & Drosselung.
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

type GuardianWindow = Window & {
  loadGuardianData?: (isManual?: boolean) => Promise<void> | void;
};

export function GuardianData() {
  useEffect(() => {
    let active = true;

    const mountGuardian = () => {
      const host = document.getElementById("guard-kpi-tokens");
      if (!host || host.dataset.guardMounted === "1") return;
      host.dataset.guardMounted = "1";
      void scriptLaden("/static/js/guardian.js").then(() => {
        if (!active) return;
        const w = window as GuardianWindow;
        void w.loadGuardianData?.();
      });
    };

    mountGuardian();
    const obs = new MutationObserver(() => mountGuardian());
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      active = false;
      obs.disconnect();
    };
  }, []);

  return null;
}
