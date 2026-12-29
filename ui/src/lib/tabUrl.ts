import { useEffect, useRef } from "react";

/**
 * Hält `?tab=` in der Adresse auf dem gewählten Reiter, damit Neuladen und
 * ein kopierter Link dort landen. Der erste Stand bleibt unangetastet: Er kommt
 * aus der Adresse oder ist der Standard. `null` steht für Reiter ohne Adresse.
 */
export function useTabInUrl(tab: string | null): void {
  const previous = useRef(tab);
  useEffect(() => {
    if (previous.current === tab) return;
    previous.current = tab;
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") === tab) return;
    if (tab) url.searchParams.set("tab", tab);
    else url.searchParams.delete("tab");
    // Der Direktlink auf eine Aufgabe gehört zum vorherigen Reiter.
    url.searchParams.delete("task");
    url.searchParams.delete("project");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [tab]);
}
