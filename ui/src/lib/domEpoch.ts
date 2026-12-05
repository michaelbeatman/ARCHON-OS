/**
 * DOM-Epoche — zählt, wie oft die sichtbare View-Wurzel (main [id^="view-"])
 * ausgetauscht wurde (Basis ↔ Substate, Substate ↔ Substate).
 *
 * Warum: SubStateSwitch ersetzt beim Tab-Klick die GESAMTE Ansicht gegen den
 * erfassten Unter-Ansicht-Snapshot. Die Datenkomponenten (ui/src/views/*Data)
 * lösen ihre Portal-Ziele aber nur beim Mount auf — nach dem Tausch hängen sie
 * an einem vom DOM getrennten Baum und die Ansicht zeigt Capture-Werte.
 *
 * AppShell abonniert die Epoche und mountet die Datenschicht mit key={epoch}:
 * jeder Wurzel-Tausch -> frischer Mount -> Komponenten finden die Container
 * des neuen Baums und füllen ihn mit echten Daten.
 *
 * Keine Endlosschleife: Die Datenschicht selbst mutiert nur INNERHALB der
 * View-Wurzel; die Epoche zählt ausschließlich, wenn die Wurzel-IDENTITÄT
 * wechselt (React unmountet den alten Baum). Browser-Detail: Die Mutation einer
 * Lösch-und-Neu-Einfüge-Sequenz kann die Wurzel kurz fehlen lassen — das
 * (Missing-)Fenster wird ignoriert, es zählt erst die nächste stabile Wurzel.
 */
import { useEffect, useState } from "react";

let epoch = 0;
let lastRoot: Element | null = null;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();

function currentRoot(): Element | null {
  const main = document.querySelector("#root main") || document.querySelector("main");
  if (!main) return null;
  return main.querySelector('[id^="view-"]');
}

function check(): void {
  const root = currentRoot();
  if (root && root !== lastRoot) {
    lastRoot = root;
    epoch += 1;
    listeners.forEach((cb) => cb());
  }
}

function ensureObserver(): void {
  if (observer || typeof document === "undefined") return;
  lastRoot = currentRoot();
  observer = new MutationObserver(() => {
    // Mikrotask-Sammlung: mehrere Mutation-Batches eines React-Commits
    // (unmount alt + mount neu) als EINEN Tausch werten.
    queueMicrotask(check);
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

export function subscribeDomEpoch(cb: () => void): () => void {
  ensureObserver();
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getDomEpoch(): number {
  return epoch;
}

/** React-Hook: aktueller Wurzel-Tausch-Zähler (re-rendert bei jedem Tausch). */
export function useDomEpoch(): number {
  const [value, setValue] = useState(epoch);
  useEffect(() => {
    const cb = () => setValue(epoch);
    listeners.add(cb);
    ensureObserver();
    // Falls der Tausch vor dem Mount passiert ist (Suspense-Fenster).
    if (epoch !== value) setValue(epoch);
    return () => {
      listeners.delete(cb);
    };
  }, [value]);
  return value;
}
