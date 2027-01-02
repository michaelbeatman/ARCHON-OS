/**
 * Kleiner wiederverwendbarer Focus-Trap für Dialoge (Modal, Drawer, Overlays).
 *
 * - hält Tab / Shift+Tab im Container
 * - setzt den initialen Fokus (respektiert vorhandenes autoFocus)
 * - gibt den Fokus beim Schließen an das vorher aktive Element zurück
 * - schließt auf Escape
 *
 * Verschachtelte Dialoge (z. B. Bestätigung über einem Aufgabenfenster) werden
 * über einen Stapel geordnet: nur der oberste Trap reagiert auf Tastendrücke.
 */
import { useEffect, useRef, type RefObject } from "react";

/** Potenziell fokussierbare Elemente; deaktivierte/versteckte filtert `focusableWithin`. */
export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "summary",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

export interface TrapKeyResult {
  kind: "escape" | "focus" | "none";
  /** Zielindex in der Fokusliste; -1 bedeutet: Container selbst fokussieren. */
  index: number;
}

/** Nächster Index mit Umlauf; ohne bekannten Fokus beginnt Tab vorne, Shift+Tab hinten. */
export function nextFocusIndex(currentIndex: number, count: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (currentIndex < 0) return shiftKey ? count - 1 : 0;
  const step = shiftKey ? -1 : 1;
  return (currentIndex + step + count) % count;
}

/** Reine Tastaturlogik des Traps (ohne DOM, node-testbar). */
export function trapKeyAction(key: string, shiftKey: boolean, currentIndex: number, count: number): TrapKeyResult {
  if (key === "Escape") return { kind: "escape", index: -1 };
  if (key !== "Tab") return { kind: "none", index: -1 };
  if (count <= 0) return { kind: "focus", index: -1 };
  return { kind: "focus", index: nextFocusIndex(currentIndex, count, shiftKey) };
}

/** Sichtbare, fokussierbare Elemente im Container in DOM-Reihenfolge. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute("disabled")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.tabIndex < 0) return false;
    if (typeof el.getClientRects === "function" && el.getClientRects().length === 0) return false;
    return true;
  });
}

/** Stapel der aktiven Traps: nur der zuletzt geöffnete Dialog bekommt Escape/Tab. */
const trapStack: symbol[] = [];

export interface FocusTrapOptions<T extends HTMLElement = HTMLElement> {
  /** Trap nur aktiv, solange der Dialog offen ist. */
  active: boolean;
  /** Wird bei Escape aufgerufen (nur für den obersten Dialog). */
  onEscape?: () => void;
  /** Bevorzugtes Startelement (z. B. ein Eingabefeld). */
  initialFocus?: RefObject<T | null> | RefObject<HTMLElement | null>;
  /** Fokus beim Schließen an das vorher aktive Element zurückgeben. Standard: true. */
  restoreFocus?: boolean;
  /** Bestehender Ref auf den Container, falls der Dialog schon einen hat. */
  containerRef?: RefObject<T | null>;
}

export function useFocusTrap<T extends HTMLElement = HTMLDivElement>({
  active,
  onEscape,
  initialFocus,
  restoreFocus = true,
  containerRef,
}: FocusTrapOptions<T>): RefObject<T | null> {
  const internalRef = useRef<T | null>(null);
  const ref = containerRef ?? internalRef;
  const escapeRef = useRef(onEscape);

  useEffect(() => {
    escapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;
    const id = Symbol("focus-trap");
    trapStack.push(id);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Initialen Fokus setzen: vorhandenes autoFocus im Dialog nicht überschreiben.
    if (!container.contains(document.activeElement)) {
      const explicit = initialFocus?.current;
      const auto = container.querySelector<HTMLElement>("[autofocus]");
      const target = explicit && container.contains(explicit) ? explicit : auto ?? focusableWithin(container)[0] ?? null;
      if (target) {
        target.focus({ preventScroll: true });
      } else {
        if (!container.hasAttribute("tabindex")) container.setAttribute("tabindex", "-1");
        container.focus({ preventScroll: true });
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (trapStack[trapStack.length - 1] !== id) return;
      if (event.key === "Escape") {
        if (event.defaultPrevented || !escapeRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        escapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = focusableWithin(container);
      const currentIndex = focusables.indexOf(document.activeElement as HTMLElement);
      const action = trapKeyAction(event.key, event.shiftKey, currentIndex, focusables.length);
      event.preventDefault();
      if (action.index < 0) {
        if (!container.hasAttribute("tabindex")) container.setAttribute("tabindex", "-1");
        container.focus({ preventScroll: true });
        return;
      }
      focusables[action.index]?.focus({ preventScroll: true });
    };

    // Capture-Phase: läuft vor Dialog-Innenleben (Menüs, Schnellsuche) und stoppt Escape dort.
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      const at = trapStack.indexOf(id);
      if (at >= 0) trapStack.splice(at, 1);
      if (restoreFocus && previous && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active, initialFocus, ref, restoreFocus]);

  return ref;
}
