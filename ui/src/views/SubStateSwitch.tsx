/**
 * SubStateSwitch — schaltet zwischen Basis-Ansicht und erfassten Unter-Ansichten.
 *
 * Wichtig (aus dem Screenshot gelernt): Die erfassten Unter-Ansichten sind
 * **komplette View-Snapshots** inklusive eigenem Header und eigener Tab-Leiste.
 * Ein Portal in den Pane eines bereits gerenderten Views führt deshalb zu
 * doppeltem Header. Richtig ist, die ganze Ansicht zu ersetzen — genau das
 * tut das Original beim Tab-Wechsel auch.
 *
 * Ablauf:
 *   1. Basis-View wird gerendert (Gerüst + Tab-Leiste aus dem Original-Markup).
 *   2. Klick auf einen Tab setzt den Slug.
 *   3. Ist für (viewId, slug) eine erfasste Unter-Ansicht vorhanden, wird sie
 *      statt der Basis gerendert — sie bringt ihre eigene Tab-Leiste mit.
 *   4. Klicks in der Unter-Ansicht werden genauso ausgewertet (der Vertrag
 *      annotiert sie mit denselben data-tab-Werten).
 *
 * Kein dangerouslySetInnerHTML, kein Legacy-JS: echte React-Komponenten.
 */
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { SUBSTATES, type SubStateMap } from "@/views/generated/substates";

function collapse(value: string): string {
  return value
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/ss/g, "s");
}

/** Findet den Schlüssel der erfassten Unter-Ansicht zu einem Tab-Slug.
 *  Die Erfassung hat Umlaute verloren ("bersicht" statt "uebersicht"),
 *  deshalb wird über das gemeinsame Suffix zugeordnet. */
export function matchSubState(
  map: Record<string, unknown> | undefined,
  tab: string,
): string | null {
  if (!map || !tab) return null;
  const target = collapse(tab);
  let best: string | null = null;
  let bestScore = 0;

  Object.keys(map).forEach((key) => {
    const k = collapse(key);
    let score = 0;
    if (k === target) {
      score = 100;
    } else if (target.length >= 4 && k.includes(target)) {
      // "labor" steckt in "researchlaborsubview" — Suffix-Vergleich allein
      // fand das nicht und ließ den Tab wirkungslos.
      score = 90;
    } else {
      let i = 0;
      while (
        i < k.length &&
        i < target.length &&
        k[k.length - 1 - i] === target[target.length - 1 - i]
      ) {
        i += 1;
      }
      score = (i / Math.max(k.length, target.length)) * 100;
    }
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  });

  return bestScore >= 50 ? best : null;
}

// Historie: DATA_VIEWS blockierte früher den Ansichts-Tausch in Daten-Ansichten,
// weil der Tausch die Live-Daten vernichtete. Seit die Datenschicht in App.tsx
// bei jedem Wurzel-Tausch frisch mountet (key={domEpoch}), ist der Schutz nicht
// mehr nötig — der Mechanismus ist überall aktiv, die Snapshots werden befüllt.

export function SubStateSwitch({
  viewId,
  base,
}: {
  viewId: string;
  base: ReactNode;
}) {
  const map: Record<string, unknown> | undefined = (SUBSTATES as SubStateMap)[viewId];
  const [slug, setSlug] = useState<string | null>(null);

  // Route gewechselt -> zurück auf die Basis
  useEffect(() => {
    setSlug(null);
  }, [viewId]);

  useEffect(() => {
    if (!map) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      // Klicks innerhalb geportaleter React-Views (z. B. innere Tabs in Organisation/Workflows)
      // duerfen niemals den aeusseren SubStateSwitch umschalten oder auf Operations zurueckspringen.
      if (target?.closest?.('[data-archon-datalist="1"]')) return;
      const tile = target?.closest?.('[role="tab"]') as HTMLElement | null;
      if (tile) {
        const tab = tile.getAttribute("data-tab");
        if (tab) setSlug(tab);
        return;
      }
      // Viele Tabs im Capture tragen kein role="tab", sondern rufen die
      // klassische Funktion: setApprovalsSubTab('finance'),
      // switchResearchSubTab('labor'), crmStudio.switchSubTab('kunden').
      // Ohne diese Brücke blieb der Klick wirkungslos.
      const klick = target?.closest?.("[data-legacy-click]") as HTMLElement | null;
      if (!klick) return;
      // Nur echte Tab-Elemente: id enthält "-subtab"/"-tab-btn" oder role=tab.
      // Ohne diese Prüfung schalteten auch Karten und Buttons die ganze Ansicht um.
      const istTab =
        klick.getAttribute("role") === "tab" ||
        /-sub?tab(-btn)?|subtab-btn|tab-btn/.test(klick.id || "");
      if (!istTab) return;
      const roh = klick.getAttribute("data-legacy-click") || "";
      const m = roh.match(/(\w*tab\w*)\(\s*['"]([^'"]+)['"]/i);
      if (m && m[2]) setSlug(m[2]);
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [map]);

  const key = useMemo(() => (map ? matchSubState(map, slug || "") : null), [map, slug]);

  // Nach dem Wechsel kann die aktive Pane im Capture noch verborgen sein
  // (die Umschaltung war beim Erfassen nicht durch). Statt das Markup zu
  // verbiegen, den Vertrag die Pane aktivieren lassen - dieselbe Logik,
  // die auch im Original schaltet.
  useEffect(() => {
    if (!key) return;
    const t = window.setTimeout(() => {
      const view = document.querySelector("main [id^='view-']");
      if (!view) return;
      const tile = [].slice
        .call(view.querySelectorAll('[role="tab"]'))
        .find((x: HTMLElement) => x.getAttribute("data-tab") === key) as HTMLElement | undefined;
      if (tile && tile.getAttribute("aria-selected") !== "true") {
        tile.click();
      } else if (tile) {
        tile.setAttribute("aria-selected", "true");
      }
    }, 260);
    return () => window.clearTimeout(t);
  }, [key]);
  const Sub = (map && key ? map[key] : null) as React.ComponentType | null;
  // Element memoisieren: AppShell re-rendert bei jedem Wurzel-Tausch (Epoche).
  // Ohne Memo würde der Sub-Baum mitgerendert und dabei von React beiseite
  // geräumte Portal-Hosts der Datenschicht verlieren (Handoff-Fallstrick 2).
  const subTree = useMemo(
    () =>
      Sub ? (
        <Suspense
          fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>Ansicht wird geladen …</div>}
        >
          <Sub />
        </Suspense>
      ) : null,
    [Sub],
  );

  if (subTree) {
    return subTree;
  }

  return <>{base}</>;
}
