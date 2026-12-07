/**
 * ResearchData — füllt das Research-Lab mit echten Daten.
 *
 * Warum: ResearchView.tsx ist ein Capture des ausgeloggten Zustands. Die
 * Dossier-Liste (#research-history-list) und das Quellen-Raster
 * (#research-curated-sources-grid) wurden im Original von
 * static/js/research_lab.js per innerHTML gefüllt — im Markup sind sie leer.
 * Die Zähler (#research-stat-engines, #research-stat-dossiers,
 * #research-sources-count-badge) zeigen den Stand der Capture-Sitzung.
 *
 * Endpunkte (gegen den laufenden Dienst geprüft, Cookie aus
 * scripts/parity/session.json):
 *   GET /api/v1/research/providers  200, {providers:[{id,name,is_configured,...}]}
 *   GET /api/v1/research/history    200, {dossiers:[{filename,title,modified,size_bytes}]}
 *   GET /api/v1/research/sources    200, {sources:[{id,name,category,domain,tier_level,...}]}
 *   GET /api/v1/research/dossier/{filename}  200, {content}
 *
 * Die Komponente wird in ResearchView und in alle drei Unter-Ansichten
 * (Labor/Dossiers/Quellen) gemountet, weil der SubStateSwitch die ganze
 * Ansicht austauscht und die Container dadurch neu entstehen.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ensureHost } from "@/views/clearPlaceholder";
import type {
  ResearchDossierEntry,
  ResearchProvider,
  ResearchSource,
} from "@/lib/api";

type Status = "idle" | "loading" | "ok" | "error";

/** Sucht einen Capture-Container (Lazy-Mount) und legt einen eigenen Host an. */
function useHost(id: string): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(null);
    const find = () => {
      const el = document.getElementById(id);
      if (!el) return false;
      setHost(ensureHost(el));
      return true;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const to = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [id]);

  return host;
}

/**
 * Text eines Capture-Elements nachziehen (Muster aus AgentProfilesData).
 * Schreibt in den vorhandenen Textknoten statt in `textContent`: ein Ersetzen
 * würde den Knoten zerstören, den React beim Unmount entfernen will.
 */
function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.childNodes.length === 0) {
    el.textContent = text;
    return;
  }
  const only = el.childNodes.length === 1 ? el.firstChild : null;
  if (only && only.nodeType === Node.TEXT_NODE) {
    if (only.nodeValue !== text) only.nodeValue = text;
  }
}

const FILTERS: Array<{ id: string; cat: string }> = [
  { id: "rf-cat-all", cat: "all" },
  { id: "rf-cat-inv", cat: "Investitionen & Geopolitik" },
  { id: "rf-cat-wirt", cat: "Wirtschaft & Finanzen" },
  { id: "rf-cat-tech", cat: "Technologie & KI" },
  { id: "rf-cat-pol", cat: "Politik & Wissenschaft" },
];

const ACTIVE_CLS =
  "px-2.5 py-1 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold transition";
const IDLE_CLS =
  "px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] transition";

function tierBadgeClass(level?: number): string {
  if (level === 1) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25";
  if (level === 3) return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25";
  if (level === 4) return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25";
  return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25";
}

function isHttp(url?: string): boolean {
  return !!url && /^https?:\/\//i.test(url);
}

export function ResearchData() {
  const listHost = useHost("research-history-list");
  const gridHost = useHost("research-curated-sources-grid");

  const [providers, setProviders] = useState<ResearchProvider[] | null>(null);
  const [history, setHistory] = useState<ResearchDossierEntry[] | null>(null);
  const [sources, setSources] = useState<ResearchSource[] | null>(null);
  const [historyStatus, setHistoryStatus] = useState<Status>("idle");
  const [sourcesStatus, setSourcesStatus] = useState<Status>("idle");
  const [historyError, setHistoryError] = useState<string>("");
  const [sourcesError, setSourcesError] = useState<string>("");

  const [cat, setCat] = useState<string>("all");
  const [openDossier, setOpenDossier] = useState<{
    filename: string;
    title: string;
    content: string | null;
    error: string | null;
  } | null>(null);

  /* ----------------------------- Laden ----------------------------- */

  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();

    (async () => {
      try {
        const res = await fetch("/api/v1/research/providers", { signal: ctl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (alive) setProviders(Array.isArray(data?.providers) ? data.providers : []);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (alive) setProviders(null);
      }
    })();

    (async () => {
      setHistoryStatus("loading");
      try {
        const res = await fetch("/api/v1/research/history", { signal: ctl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;
        setHistory(Array.isArray(data?.dossiers) ? data.dossiers : []);
        setHistoryStatus("ok");
        setHistoryError("");
      } catch (e) {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setHistoryStatus("error");
        setHistoryError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();

    (async () => {
      setSourcesStatus("loading");
      try {
        const res = await fetch("/api/v1/research/sources", { signal: ctl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;
        setSources(Array.isArray(data?.sources) ? data.sources : []);
        setSourcesStatus("ok");
        setSourcesError("");
      } catch (e) {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setSourcesStatus("error");
        setSourcesError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();

    return () => {
      alive = false;
      ctl.abort();
    };
  }, []);

  /* ------------------------- Zähler im Header ------------------------- */

  useEffect(() => {
    if (providers === null) return;
    const aktiv = providers.filter((p) => p.is_configured).length;
    setText("research-stat-engines", `${aktiv} aktiv`);
  }, [providers]);

  useEffect(() => {
    if (historyStatus === "ok" && history) {
      setText("research-stat-dossiers", String(history.length));
    } else if (historyStatus === "error") {
      setText("research-stat-dossiers", "--");
    }
  }, [history, historyStatus]);

  /* ------------------------- Quellen-Filter ------------------------- */

  useEffect(() => {
    // window-Capture läuft vor dem Legacy-Aktionsbus auf document (capture) und
    // verhindert dessen „noch nicht verdrahtet"-Toast für diese Filterknöpfe.
    const onClick = (ev: MouseEvent) => {
      const t = (ev.target as HTMLElement | null)?.closest?.(
        "#rf-cat-all,#rf-cat-inv,#rf-cat-wirt,#rf-cat-tech,#rf-cat-pol",
      ) as HTMLElement | null;
      if (!t) return;
      const hit = FILTERS.find((f) => f.id === t.id);
      if (!hit) return;
      ev.preventDefault();
      ev.stopPropagation();
      setCat(hit.cat);
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    FILTERS.forEach((f) => {
      const el = document.getElementById(f.id);
      if (el) el.className = f.cat === cat ? ACTIVE_CLS : IDLE_CLS;
    });
  }, [cat]);

  /* ------------------------- Dossier öffnen ------------------------- */

  const openDossierFile = async (entry: ResearchDossierEntry) => {
    setOpenDossier({ filename: entry.filename, title: entry.title, content: null, error: null });
    setText("research-archive-active-title", entry.title);
    try {
      const res = await fetch(`/api/v1/research/dossier/${encodeURIComponent(entry.filename)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (typeof data?.content === "string") {
        setOpenDossier((prev) =>
          prev && prev.filename === entry.filename ? { ...prev, content: data.content } : prev,
        );
      } else {
        throw new Error("Antwort ohne Inhalt");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Netzwerkfehler";
      setOpenDossier((prev) =>
        prev && prev.filename === entry.filename ? { ...prev, error: msg } : prev,
      );
    }
  };

  /* ----------------------------- Zähler Quellen ----------------------------- */

  const sichtbareQuellen = (sources ?? []).filter((s) => cat === "all" || s.category === cat);

  useEffect(() => {
    if (sourcesStatus !== "ok" || !sources) return;
    setText("research-sources-count-badge", `${sichtbareQuellen.length} / ${sources.length} Quellen`);
  }, [sources, sourcesStatus, sichtbareQuellen.length]);

  /* ----------------------------- Render ----------------------------- */

  const portalTargets: Array<{ host: HTMLElement; node: ReactNode }> = [];

  if (listHost) {
    portalTargets.push({
      host: listHost,
      node: (
        <div data-research-history="" className="space-y-1.5">
          {historyStatus === "error" && (
            <div className="p-2 text-[11px] font-mono text-rose-500 text-center">
              Dossiers konnten nicht geladen werden ({historyError})
            </div>
          )}
          {historyStatus === "loading" && (
            <div className="p-2 text-[11px] font-mono text-[var(--muted-foreground)] text-center">
              Lade Dossier-Archiv...
            </div>
          )}
          {historyStatus === "ok" && history && history.length === 0 && (
            <div className="p-2 text-[11px] font-mono text-[var(--muted-foreground)] text-center italic">
              Noch keine Dossiers archiviert.
            </div>
          )}
          {(history ?? []).map((d) => (
            <button
              key={d.filename}
              type="button"
              onClick={() => void openDossierFile(d)}
              className="w-full text-left p-2 rounded-lg border border-[var(--border)] bg-[var(--page-bg)] hover:border-zinc-400 dark:hover:border-zinc-600 cursor-pointer transition flex items-center justify-between group"
            >
              <div className="min-w-0 flex-1 pr-2">
                <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                  {d.title || d.filename}
                </div>
                <div className="text-[10px] text-[var(--muted-foreground)] font-mono">
                  {d.modified} · {(d.size_bytes / 1024).toFixed(1)} KB
                </div>
              </div>
              <span className="text-[var(--muted-foreground)] shrink-0">›</span>
            </button>
          ))}
        </div>
      ),
    });
  }

  if (gridHost) {
    portalTargets.push({
      host: gridHost,
      node: (
        <div data-research-sources="" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {sourcesStatus === "error" && (
            <div className="col-span-full p-4 text-center text-xs font-mono text-rose-500">
              Quellen konnten nicht geladen werden ({sourcesError})
            </div>
          )}
          {sourcesStatus === "loading" && (
            <div className="col-span-full p-4 text-center text-xs font-mono text-[var(--muted-foreground)]">
              Lade verifizierte Quellen...
            </div>
          )}
          {sourcesStatus === "ok" && sichtbareQuellen.length === 0 && (
            <div className="col-span-full p-4 text-center text-xs font-mono text-[var(--muted-foreground)]">
              Keine Quellen für diesen Filter vorhanden.
            </div>
          )}
          {sichtbareQuellen.map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between gap-2 shadow-2xs hover:border-[var(--muted-foreground)] transition"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold font-mono text-[var(--foreground)] truncate">
                    {s.name}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0 ${tierBadgeClass(s.tier_level)}`}
                  >
                    Lvl {s.tier_level ?? "?"} · {String(s.tier_name || "").split(" ")[0]}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)] line-clamp-2 leading-relaxed">
                  {s.description || ""}
                </p>
              </div>
              <div className="pt-2 border-t border-[var(--border)]/60 flex items-center justify-between text-[10px] font-mono gap-2">
                <span className="text-[var(--muted-foreground)] truncate">
                  {s.source_type === "rss" ? "RSS Feed" : "Search Feed"} · {s.domain}
                </span>
                {isHttp(s.homepage) ? (
                  <a
                    href={s.homepage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-500 hover:underline flex items-center gap-0.5 shrink-0"
                  >
                    Webseite ↗
                  </a>
                ) : (
                  <span className="text-[var(--muted-foreground)] shrink-0">—</span>
                )}
              </div>
            </div>
          ))}
        </div>
      ),
    });
  }

  const archivePortal = openDossier ? <ArchiveSlot dossier={openDossier} /> : null;

  return (
    <>
      {portalTargets.map((p) => createPortal(p.node, p.host))}
      {archivePortal}
    </>
  );
}

/** Zeigt den Dossier-Inhalt im Archiv-Pane; der Host entsteht erst bei Auswahl,
 *  damit der Capture-Hinweis „Kein Dossier ausgewählt" sichtbar bleibt. */
function ArchiveSlot({
  dossier,
}: {
  dossier: { filename: string; title: string; content: string | null; error: string | null };
}) {
  const host = useHost("research-archive-content-view");
  if (!host) return null;
  return createPortal(
    <div data-research-archive="">
      <div className="text-[10px] font-mono text-[var(--muted-foreground)] mb-2">
        {dossier.filename}
      </div>
      {dossier.error && (
        <div className="text-rose-500 font-mono text-xs">
          Dossier konnte nicht geladen werden ({dossier.error})
        </div>
      )}
      {!dossier.error && dossier.content === null && (
        <div className="text-[var(--muted-foreground)] font-mono text-xs">Lade Dossier...</div>
      )}
      {dossier.content !== null && <div className="whitespace-pre-wrap">{dossier.content}</div>}
    </div>,
    host,
  );
}

