/**
 * ResearchData — bindet den echten Legacy-Controller (research_lab.js)
 * auf das Research-Lab (#research-history-list) an.
 */
import { useEffect } from "react";
import { scriptLaden } from "@/lib/classicScripts";

type ResearchWindow = Window & {
  loadResearchLab?: () => Promise<void> | void;
};

export function ResearchData() {
  useEffect(() => {
    let active = true;

    const mountResearch = () => {
      const host = document.getElementById("research-history-list");
      if (!host || host.dataset.researchMounted === "1") return;
      host.dataset.researchMounted = "1";
      void scriptLaden("/static/js/research_lab.js").then(() => {
        if (!active) return;
        const w = window as ResearchWindow;
        void w.loadResearchLab?.();
      });
    };

    mountResearch();
    const obs = new MutationObserver(() => mountResearch());
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      active = false;
      obs.disconnect();
    };
  }, []);

  return null;
}
