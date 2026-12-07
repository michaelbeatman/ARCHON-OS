/**
 * DataLists — echte Inhalte für die Listen, die im Original per JS entstanden.
 *
 * Muster (bewährt bei AgentProfilesData): Layout/Chrome kommt aus dem Capture,
 * die Zeilen kommen aus der API. Kein dangerouslySetInnerHTML, echte React-
 * Komponenten via Portal in den jeweiligen Container.
 *
 * Zuordnung aus den klassischen Modulen ausgelesen (static/js/*.js):
 *   crm_studio.js              cd-ansprechpartner-list  <- /api/crm/contacts
 *   mission_control_cockpit.js mc-active-list           <- /api/mission-control/state
 *   research_lab.js            research-history-list    <- /api/v1/research/history
 *   skill_markt.js             boardroom-history-list   <- /api/boardroom/history
 *   approval_policies_…        (Policies-Tabelle)       <- /api/operations/approvals/policies
 *   watchdog_controller.js     wd-sources-list          <- /api/v1/watchdog/config
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { clearPlaceholder } from "@/views/clearPlaceholder";

type Entry = {
  view: string;
  endpoint: string;
  container: string;
  /** Pfad im JSON, unter dem das Array liegt (leer = Wurzel) */
  arrayKey?: string;
  /** Felder, die als Spalten gezeigt werden */
  fields: string[];
  empty?: string;
};

const ENTRIES: Entry[] = [
  {
    view: "crm",
    endpoint: "/api/crm/contacts",
    container: "cd-ansprechpartner-list",
    arrayKey: "contacts",
    fields: ["name", "company", "email", "status"],
    empty: "Noch keine Kontakte",
  },
  {
    view: "operations",
    endpoint: "/api/mission-control/state",
    container: "mc-active-list",
    fields: ["title", "status", "assignee"],
    empty: "Keine aktiven Aufgaben",
  },
  // research-history-list gehört ResearchData.tsx (useHost, Dossier-Liste) und
  // boardroom-history-list gehört BoardroomData.tsx — DataLists hätte hier als
  // zweiter Schreiber die React-Portal-Kinder der Eigner weggeräumt
  // (removeChild-Errors). Beide Einträge bewusst entfernt.
  {
    view: "approval-policies",
    endpoint: "/api/operations/approvals/policies",
    container: "approvals-policies-list",
    arrayKey: "policies",
    fields: ["name", "scope", "action"],
    empty: "Keine Policies",
  },
  {
    view: "items",
    endpoint: "/api/erp/items",
    container: "erp-items-list-container",
    fields: ["item_no", "title", "item_type"],
    empty: "Noch keine Artikel",
  },
  // Rechnungswesen (Belege/Verträge/Mahnwesen) macht FinanceData.tsx selbst:
  // Tabellen-Portale mit korrekten Feldnamen und eigenem Timeout. Ein zweiter
  // Schreiber auf dieselben <tbody> würde die Zeilen verdoppeln.
  {
    view: "inbox",
    endpoint: "/api/operations/approvals/requests",
    container: "inbox-approvals-table",
    fields: ["title", "requester", "status"],
    empty: "Keine Anträge",
  },
  {
    view: "plugins",
    endpoint: "/api/v1/plugins",
    container: "settings-plugins-registry-list",
    arrayKey: "plugins",
    fields: ["name", "version", "enabled"],
    empty: "Keine Plugins installiert",
  },
  // Internet-Watchdog wird von @/views/WatchdogData verdrahtet (eigene Panels,
  // eigene Container) — hier bewusst kein Eintrag: der generische Listen-
  // Renderer würde die statische Quellen-Spalte (#watchdog-sources-body)
  // leerräumen.
  {
    view: "operations-erp",
    endpoint: "/api/deals",
    container: "erp-offers-list-container",
    fields: ["title", "stage", "value"],
    empty: "Keine Vorgänge",
  },
  {
    view: "approval-policies",
    endpoint: "/api/operations/approvals/requests",
    container: "approvals-queue-tbody",
    fields: ["title", "requester", "status"],
    empty: "Keine Anträge in der Warteschlange",
  },
];

function asArray(data: unknown, arrayKey?: string): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    const candidates = [arrayKey, "items", "results", "data"].filter(Boolean) as string[];
    for (const k of candidates) {
      if (Array.isArray(o[k])) return o[k] as Record<string, unknown>[];
    }
  }
  return [];
}

function cell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const inner = o.name ?? o.title ?? o.label ?? o.id;
    return inner ? String(inner) : "—";
  }
  if (typeof value === "boolean") return value ? "ja" : "nein";
  return String(value);
}

function ListRows({ entry, container }: { entry: Entry; container: HTMLElement }) {
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();
    (async () => {
      try {
        const res = await fetch(entry.endpoint, { signal: ctl.signal });
        if (!res.ok) {
          if (alive) setError(res.status === 401 ? "Login erforderlich" : `Fehler ${res.status}`);
          return;
        }
        const data = await res.json();
        if (alive) {
          const list = asArray(data, entry.arrayKey);
          setRows(list);
          if (entry.view === "items" && list.length) {
            // Kopfzahlen der klassischen Ansicht nachziehen: die stammen aus dem
            // Capture (5 Artikel) und müssen die echte Anzahl/Marge zeigen.
            const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
            const anzahl = list.length;
            const avg = list.reduce((s2, x) => s2 + num((x as Record<string, unknown>).margin_pct), 0) / anzahl;
            const vol = list.reduce((s2, x) => s2 + num((x as Record<string, unknown>).sales_price_net), 0);
            const badge = document.getElementById("erp-items-count-badge");
            if (badge) badge.textContent = `${anzahl} von ${anzahl} Artikeln`;
            const kpi = document.getElementById("erp-items-mode-kpi");
            if (kpi) {
              kpi.textContent = `${anzahl} Positionen · Ø Marge ${avg.toFixed(1)}% · Volumen ${vol.toFixed(2)} €`;
            }
          }
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (alive) setError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [entry]);

  if (error) {
    return createPortal(
      <div className="text-center py-6 text-xs text-[var(--muted-foreground)] font-mono">{error}</div>,
      container,
    );
  }
  if (!rows) return null;

  // Skelett-Elemente entfernen, sobald echte Daten da sind. Nur Elemente
  // ohne unsere Markierung, nie Textknoten unserer eigenen Ausgabe.
  [...container.children].forEach((child) => {
    if (!child.hasAttribute("data-archon-datalist")) child.remove();
  });

  if (!rows.length) {
    clearPlaceholder(container);
    return createPortal(
      <div className="text-center py-6 text-xs text-[var(--muted-foreground)] font-mono">
        {entry.empty || "Keine Einträge"}
      </div>,
      container,
    );
  }

  return createPortal(
    <div data-archon-datalist="" style={{ display: "contents" }}>
      {rows.map((r, i) => {
        // Items: exakt das Kartenmarkup der klassischen UI (Capture-Karte),
        // damit Zeilenhöhe, Abstände und Typografie deckungsgleich sind.
        if (entry.view === "items") {
          const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
          const type = String(r.item_type ?? "");
          const chip =
            type === "saas"
              ? { label: "SaaS/Abo", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20" }
              : type === "service"
                ? { label: "Zeit/Service", cls: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20" }
                : type === "product"
                  ? { label: "Produkt/HW", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" }
                  : { label: "Pauschale", cls: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20" };
          // Marge wie im Original ohne überflüssige Nachkommastelle: 100% statt 100.0%
          const pct = (v: number) => {
            const t = v.toFixed(1);
            return t.endsWith(".0") ? t.slice(0, -2) : t;
          };
          return (
            <div
              key={i}
              className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60 transition cursor-pointer flex items-center justify-between gap-3 group"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">
                    {cell(r.item_no)}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border ${chip.cls}`}>{chip.label}</span>
                  <span className="text-xs font-bold text-[var(--foreground)] truncate">{cell(r.title)}</span>
                  <span className="text-[10px] font-mono text-[var(--muted-foreground)]">({cell(r.unit)})</span>
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">{cell(r.description)}</div>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  {r.supplier_name ? (
                    <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                      Lieferant: {cell(r.supplier_name)}
                    </span>
                  ) : null}
                  {r.track_inventory ? (
                    <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">
                      Lagerbestand: {cell(r.stock_qty)} Stk.
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                <div className="text-xs font-mono font-black text-[var(--foreground)]">
                  {num(r.sales_price_net).toFixed(2)} EUR{" "}
                  <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span>
                </div>
                <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  Marge: +{num(r.margin_eur).toFixed(2)} € ({pct(num(r.margin_pct))}%)
                </div>
                <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">
                  Öffnen (VARIO) →
                </span>
              </div>
            </div>
          );
        }
        return (
        <div
          key={i}
          className="flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] transition"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            {entry.fields.map((f, idx) => (
              <div
                key={f}
                className={
                  idx === 0
                    ? "font-bold text-xs sm:text-sm text-[var(--foreground)] truncate leading-snug"
                    : "text-[11px] font-medium text-[var(--muted-foreground)] truncate"
                }
              >
                {cell(r[f])}
              </div>
            ))}
          </div>
        </div>
        );
      })}
    </div>,
    container,
  );
}

/** Sucht und merkt sich einen Capture-Container (Lazy-Mount), max. 8 s. */
function useContainer(entry: Entry): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setEl(null);
    let alive = true;
    const find = () => {
      const node = document.getElementById(entry.container);
      if (!node) return false;
      node.setAttribute("data-archon-dl", entry.view);
      if (alive) setEl(node);
      return true;
    };
    if (find()) return () => { alive = false; };
    const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
    const to = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [entry]);
  return el;
}

/** Ein DataLists-Eintrag: Container suchen, dann Zeilen rendern. */
function EntryRows({ entry }: { entry: Entry }) {
  const container = useContainer(entry);
  if (!container) return null;
  return <ListRows entry={entry} container={container} />;
}

export function DataLists({ viewId }: { viewId: string }) {
  // Pro Ansicht können MEHRERE Einträge existieren (z. B. approval-policies:
  // Policy-Liste UND Antrags-Warteschlange). Früher lieferte find() nur den
  // ersten Treffer — der zweite Container blieb ungefüllt.
  const entries = ENTRIES.filter((e) => e.view === viewId);
  if (!entries.length) return null;
  return (
    <>
      {entries.map((e) => (
        <EntryRows key={e.container} entry={e} />
      ))}
    </>
  );
}
