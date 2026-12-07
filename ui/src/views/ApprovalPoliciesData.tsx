/**
 * ApprovalPoliciesData — füllt die Freigabe-Regeln mit echten Daten.
 *
 * Die Panels des Captures (#approvals-tab-finance/-email/-system/-autonomy)
 * sind leer: die Regeln werden im Original zur Laufzeit geholt. Quelle:
 *   GET /api/operations/approvals/policies
 *   → { policies: [{ id, domain, policy_key, policy_value, label,
 *                    description, updated_at, updated_by }] }
 *
 * Umschalten der Kategorie-Tabs passiert hier, weil es für diese Ansicht
 * keine erfasste Unter-Ansicht gibt (SubStateSwitch kann nichts zeigen).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Policy = {
  id: number;
  domain: string;
  policy_key: string;
  policy_value: string;
  label: string;
  description?: string;
  updated_at?: string;
  updated_by?: string;
};

const REIHENFOLGE = ["finance", "autonomy", "email", "system", "compliance"] as const;

export function ApprovalPoliciesData({ viewId }: { viewId: string }) {
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [aktiv, setAktiv] = useState<string>("finance");
  const [panels, setPanels] = useState<Record<string, HTMLElement>>({});
  const [offene, setOffene] = useState<number | null>(null);
  const beobachter = useRef<MutationObserver | null>(null);

  // Panels + Zähler finden (View wird lazy gemountet)
  useEffect(() => {
    if (viewId !== "approval-policies") return;
    let alive = true;

    const suche = () => {
      const gefunden: Record<string, HTMLElement> = {};
      REIHENFOLGE.forEach((d) => {
        const el = document.getElementById(`approvals-tab-${d}`);
        if (el) gefunden[d] = el;
      });
      if (!alive) return;
      if (Object.keys(gefunden).length) setPanels(gefunden);
      return Object.keys(gefunden).length > 0;
    };

    if (!suche()) {
      beobachter.current = new MutationObserver(() => {
        if (suche()) beobachter.current?.disconnect();
      });
      beobachter.current.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      alive = false;
      beobachter.current?.disconnect();
    };
  }, [viewId]);

  // Daten laden
  useEffect(() => {
    if (viewId !== "approval-policies") return;
    let alive = true;
    let ctl = new AbortController();
    const laden = () => {
      ctl.abort();
      ctl = new AbortController();
      const { signal } = ctl;
      fetch("/api/operations/approvals/policies", { headers: { Accept: "application/json" }, signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d) => {
          if (!alive) return;
          setPolicies(Array.isArray(d?.policies) ? d.policies : []);
          setFehler(null);
        })
        .catch((e: unknown) => {
          if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
          const msg = e instanceof Error ? e.message : String(e);
          setFehler(`Regeln nicht ladbar (${msg})`);
          setPolicies([]);
        });
      fetch("/api/operations/approvals/requests", { headers: { Accept: "application/json" }, signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive) return;
          if (Array.isArray(d?.requests)) setOffene(d.requests.length);
        })
        .catch(() => undefined);
    };
    laden();
    const iv = window.setInterval(laden, 30000);
    return () => {
      alive = false;
      ctl.abort();
      window.clearInterval(iv);
    };
  }, [viewId]);

  // Zähler-Badges: Fremd-Schreibzugriff (kein Portal — siehe Kommentar am JSX).
  useEffect(() => {
    if (viewId !== "approval-policies" || offene === null) return;
    const b = document.getElementById("approvals-pending-badge");
    if (b) b.textContent = `${offene} Ausstehend`;
    const q = document.getElementById("approvals-queue-count");
    if (q) q.textContent = String(offene);
  }, [viewId, offene]);

  // Tab-Umschaltung (setApprovalsSubTab) — Panels ein-/ausblenden
  useEffect(() => {
    if (viewId !== "approval-policies") return;
    const onClick = (ev: MouseEvent) => {
      const t = (ev.target as HTMLElement | null)?.closest?.("[data-legacy-click]") as HTMLElement | null;
      if (!t) return;
      const roh = t.getAttribute("data-legacy-click") || "";
      const m = roh.match(/setApprovalsSubTab\(\s*['"]([^'"]+)['"]/i);
      const ziel = m?.[1];
      if (!ziel) return;
      setAktiv(ziel);
      Object.entries(panels).forEach(([d, el]) => {
        if (!el) return;
        el.style.setProperty("display", d === ziel ? "flex" : "none", "important");
      });
      document.querySelectorAll<HTMLElement>('[id^="approvals-subtab-btn-"]').forEach((b) => {
        const an = b.id === `approvals-subtab-btn-${ziel}`;
        b.style.background = an ? "var(--accent)" : "";
        b.style.color = an ? "#ffffff" : "";
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [viewId, panels]);

  // Startzustand: nur aktive Kategorie sichtbar
  useEffect(() => {
    Object.entries(panels).forEach(([d, el]) => {
      el.style.setProperty("display", d === aktiv ? "flex" : "none", "important");
    });
  }, [panels, aktiv]);

  const nachDomain = useMemo(() => {
    const map: Record<string, Policy[]> = {};
    (policies || []).forEach((p) => {
      const liste = map[p.domain] || (map[p.domain] = []);
      liste.push(p);
    });
    return map;
  }, [policies]);

  if (viewId !== "approval-policies") return null;
  if (!Object.keys(panels).length) return null;

  return (
    <>
      {/* Zähler-Badges als Fremd-Schreibzugriff statt Portal: Die Badges
          tragen Capture-Text („0 Ausstehend"); ein Portal-Span würde sich
          anhängen („0 Ausstehend 0 Ausstehend" / „00"). Der statische Baum
          rendert diese Knoten nie neu. */}
      {REIHENFOLGE.map((domain) => {
        const ziel = panels[domain];
        if (!ziel) return null;
        const liste = nachDomain[domain] || [];
        return (
          <FragmentPortal key={domain} ziel={ziel}>
            {fehler && <div style={{ fontSize: 11, color: "#dc2626" }}>{fehler}</div>}
            {!fehler && policies === null && (
              <div style={{ fontSize: 11, color: "var(--muted-foreground)" }}>Regeln werden geladen …</div>
            )}
            {!fehler && policies !== null && liste.length === 0 && (
              <div style={{ fontSize: 11, color: "var(--muted-foreground)" }}>
                Für diese Kategorie sind keine Regeln hinterlegt.
              </div>
            )}
            {liste.map((p) => (
              <div
                key={p.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr auto",
                  gap: 4,
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  background: "var(--card)",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{p.label}</span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: "var(--muted-foreground)" }}>
                    {p.policy_key}
                  </span>
                  {p.description && (
                    <span style={{ fontSize: 11, color: "var(--muted-foreground)" }}>{p.description}</span>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "var(--page-bg)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {p.policy_value}
                  </span>
                  {p.updated_at && (
                    <span style={{ fontSize: 9.5, color: "var(--muted-foreground)" }}>
                      {p.updated_at.slice(0, 16).replace("T", " ")}
                      {p.updated_by ? ` · ${p.updated_by}` : ""}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </FragmentPortal>
        );
      })}
    </>
  );
}

/** Portal in ein bereits gerendertes Panel (React darf den Wirt nicht besitzen). */
function FragmentPortal({ ziel, children }: { ziel: HTMLElement; children: React.ReactNode }) {
  const [bereit, setBereit] = useState(false);
  useEffect(() => setBereit(true), []);
  if (!bereit) return null;
  return createPortal(children, ziel);
}
