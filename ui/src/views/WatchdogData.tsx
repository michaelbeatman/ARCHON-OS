/**
 * WatchdogData — bindet den echten Legacy-Controller (watchdog_controller.js)
 * auf #view-watchdog an, inkl. Radar, Free-Tier-Katalog, Sammelkorb, Quellen & Optionen.
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

type WatchdogWindow = Window & {
  initWatchdogView?: () => void;
};

export function WatchdogData() {
  useEffect(() => {
    let active = true;

    const mountWatchdog = () => {
      const host = document.getElementById("view-watchdog");
      if (!host || host.dataset.wdMounted === "1") return;
      host.dataset.wdMounted = "1";
      void scriptLaden("/static/js/watchdog_controller.js").then(() => {
        if (!active) return;
        const w = window as WatchdogWindow;
        w.initWatchdogView?.();
      });
    };

    mountWatchdog();
    const obs = new MutationObserver(() => mountWatchdog());
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      active = false;
      obs.disconnect();
    };
  }, []);

  return null;
}
