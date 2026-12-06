// DialogHost — schließt die 41 generierten Dialoge an die Legacy-Aktionen an.
//
// Bisher zeigten `open*Modal(...)`-Klicks nur einen Hinweis. Jetzt dispatcht
// der Legacy-Bus ein CustomEvent `archon:open-dialog`; dieser Host löst den
// Namen gegen die Dialog-Registry auf, entfernt das Capture-`hidden` und zeigt
// den Dialog in einer Overlay-Ebene. Schließen per Backdrop, ✕ oder Escape.

import { Suspense, useEffect, useRef, useState } from "react";
import { DIALOG_COMPONENTS } from "@/views/generated/dialogs";

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/^open|^show/, "")
    .replace(/modalview|dialogview|view|modal|dialog/g, "")
    .replace(/[^a-z0-9]+/g, "");

export function DialogHost() {
  const [key, setKey] = useState<string | null>(null);
  const [seq, setSeq] = useState(0);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<{ name?: string }>).detail;
      const wanted = normalize(detail?.name || "");
      if (!wanted) return;
      const keys = Object.keys(DIALOG_COMPONENTS);
      // 1:1, dann Teiltreffer in beide Richtungen
      const exact = keys.find((k) => k === wanted);
      const partial =
        exact ||
        keys.find((k) => k.startsWith(wanted) || wanted.startsWith(k)) ||
        keys.find((k) => k.includes(wanted) || wanted.includes(k));
      if (partial) {
        setKey(partial);
        setSeq((n) => n + 1);
      } else {
        // eslint-disable-next-line no-console
        console.info("[dialog-host] kein Dialog für", detail?.name, "— Kandidaten:", keys.slice(0, 5));
      }
    };
    const onClose = () => setKey(null);
    window.addEventListener("archon:open-dialog", onOpen as EventListener);
    window.addEventListener("archon:close-dialog", onClose);
    return () => {
      window.removeEventListener("archon:open-dialog", onOpen as EventListener);
      window.removeEventListener("archon:close-dialog", onClose);
    };
  }, []);

  useEffect(() => {
    if (!key) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setKey(null);
    };
    window.addEventListener("keydown", close);
    // Capture-Marup trägt überall `hidden`; der Host steuert die Sichtbarkeit.
    // Capture-Markup trägt überall `hidden`; der Lazy-Import braucht Zeit.
    // Deshalb pollen statt einmalig nach 30 ms.
    const iv = window.setInterval(() => {
      const root = hostRef.current;
      if (!root) return;
      let any = false;
      root.querySelectorAll<HTMLElement>(".hidden, [aria-hidden='true']").forEach((el) => {
        el.classList.remove("hidden");
        el.removeAttribute("aria-hidden");
        if (getComputedStyle(el).display === "none") el.style.display = "block";
        any = true;
      });
      if (any) window.clearInterval(iv);
    }, 80);
    window.setTimeout(() => window.clearInterval(iv), 4000);
    return () => {
      window.removeEventListener("keydown", close);
      window.clearInterval(iv);
    };
  }, [key, seq]);

  if (!key) return null;
  const Comp = DIALOG_COMPONENTS[key];
  if (!Comp) return null;

  return (
    <>
      <div
        onClick={() => setKey(null)}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,.45)",
          zIndex: 2000,
        }}
      />
      <div
        role="presentation"
        onClick={(e) => e.stopPropagation()}
        style={{ position: "fixed", inset: 0, zIndex: 2001, overflow: "auto", pointerEvents: "none" }}
      >
        <div style={{ pointerEvents: "auto" }} key={seq} ref={hostRef}>
          <Suspense fallback={null}>
            <Comp />
          </Suspense>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setKey(null)}
        title="Dialog schließen (Esc)"
        style={{
          position: "fixed",
          top: 14,
          right: 14,
          zIndex: 2002,
          padding: "6px 12px",
          borderRadius: 8,
          border: "1px solid #e2e8f0",
          background: "#fff",
          color: "#0f172a",
          fontSize: 12,
          fontWeight: 600,
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(0,0,0,.18)",
        }}
      >
        ✕ Schließen
      </button>
    </>
  );
}
