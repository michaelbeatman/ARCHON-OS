/**
 * ResearchData — rendert die native React-Ansicht (ResearchLabView) direkt in #view-research.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { clearPlaceholder } from "@/views/clearPlaceholder";

const ResearchLabView = lazy(() =>
  import("@/views/research/ResearchLabView").then((m) => ({ default: m.ResearchLabView })),
);

export function ResearchData() {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const el = document.getElementById("view-research");
      if (el) {
        clearPlaceholder(el);
        setHost((prev) => (prev === el ? prev : el));
      }
    };
    sync();
    const obs = new MutationObserver(() => sync());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  if (!host) return null;

  return createPortal(
    <div data-archon-datalist="1" className="flex-1 min-h-0 flex flex-col w-full h-full overflow-y-auto">
      <Suspense fallback={<div className="p-6 text-xs font-mono text-[var(--text-muted)]">Lade Research Lab…</div>}>
        <ResearchLabView />
      </Suspense>
    </div>,
    host,
  );
}
