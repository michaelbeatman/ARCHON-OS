/** Alte Aufrufe „Einstellungen öffnen“ führen auf die Seite /app/settings. */
import { useEffect } from "react";
import { goTo } from "@/lib/navigate";

export function OpenSettings({ detail, onClose }: { detail?: Record<string, unknown> | null; onClose?: () => void }) {
  useEffect(() => {
    const args = Array.isArray(detail?.args) ? detail.args : [];
    const tab = typeof args[0] === "string" ? args[0] : "";
    goTo(tab ? `/app/settings?tab=${encodeURIComponent(tab)}` : "/app/settings");
    onClose?.();
  }, [detail, onClose]);
  return null;
}
