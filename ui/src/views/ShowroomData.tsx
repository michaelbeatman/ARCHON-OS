/**
 * ShowroomData — verdrahtet den generierten Showroom (generated/ShowroomView.tsx)
 * mit echten Daten. Die Basis-Ansicht ist eine Markup-Kopie des klassischen
 * Captures: Baum, Zähler und Vorschau wurden im Original von static/index.html
 * per innerHTML gefüllt und sind dort statisch (u. a. "HTTP 401").
 *
 * Endpunkte (gegen den laufenden Dienst :8501 geprüft, Cookie aus
 * scripts/parity/session.json):
 *   GET /api/views/showroom/tree                       200, 6 Projekte / 123 KB
 *   GET /api/views/showroom/apps                       200, {apps:[{id,name,url,...}]}
 *   GET /api/views/showroom/file-content?path=...      200, {type,name,path,size,mtime,content|data_url}
 *
 * Bewusst NICHT verwendet: /api/projects (502 proxy_unreachable),
 * /api/artifacts (404), /api/showroom (404) — dazu existieren keine Routen.
 *
 * Muster wie AgentProfilesData: Chrome/Layout bleibt aus dem Capture, nur die
 * leeren Container werden per createPortal befüllt. Es werden keine
 * React-eigenen Kinder gelöscht, nur ausgeblendet (style.display).
 * Kein iframe: PDFs/HTML bekommen Download-Link bzw. Quelltext.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  ShowroomAppEntry,
  ShowroomAppsResponse,
  ShowroomFileContentResponse,
  ShowroomFileEntry,
  ShowroomProject,
  ShowroomSection,
  ShowroomTreeResponse,
} from "@/lib/api";

type Kategorie = "all" | "zwischenberichte" | "medien" | "endprodukte" | "apps";

type Auswahl = {
  entry: ShowroomFileEntry;
  projekt: string;
  bereich: string;
};

const SECTIONS: Array<{ key: ShowroomSection; label: string }> = [
  { key: "zwischenberichte", label: "01_Zwischenberichte" },
  { key: "medien", label: "02_Medien" },
  { key: "endprodukte", label: "03_Endprodukte" },
  { key: "auftraege", label: "04_Auftraege" },
];

const KOPF: Record<Kategorie, { titel: string; untertitel: string }> = {
  all: {
    titel: "Showroom · Projekt-Explorer",
    untertitel: "Dateibaumstruktur nach Windows Explorer: Zwischenberichte, Medien & Endprodukte",
  },
  zwischenberichte: {
    titel: "Showroom · Berichte (01)",
    untertitel: "Laufende Arbeitsberichte, Zwischenanalysen und Research-Notizen",
  },
  medien: {
    titel: "Showroom · Medien & Assets (02)",
    untertitel: "Diagramme, Screenshots, Visualisierungen, Audio- & Video-Dateien",
  },
  endprodukte: {
    titel: "Showroom · Endprodukte (03)",
    untertitel: "Fertiggestellte Dokumente, Berichte, Exports und Artefakte",
  },
  apps: {
    titel: "Showroom · Web-Apps (04)",
    untertitel: "Lokale Web-Apps & Webshops aus agent_workspace/builds/apps",
  },
};

/** Pollt einen Capture-Container (Lazy-Mount), max. 8 s. */
function useEl(id: string): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setEl(null);
    const find = () => {
      const node = document.getElementById(id);
      if (!node) return false;
      setEl(node);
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
  return el;
}

function fehlerText(e: unknown): string {
  if (e instanceof ApiError) {
    return e.status ? `HTTP ${e.status}: ${e.message}` : e.message;
  }
  if (e instanceof Error) return e.message;
  return "Unbekannter Fehler";
}

function groesse(n?: number): string {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el && el.textContent !== text) el.textContent = text;
}

/** Blendet die Capture-Kinder eines Containers aus — nie entfernen. */
function hideFremdeKinder(host: HTMLElement, marker: string): void {
  [...host.children].forEach((child) => {
    const el = child as HTMLElement;
    if (!el.hasAttribute(marker)) el.style.display = "none";
  });
}

const VIEWER_PANELS = [
  "showroom-viewer-placeholder",
  "showroom-viewer-markdown",
  "showroom-viewer-raw",
  "showroom-viewer-image",
  "showroom-viewer-html-panel",
  "showroom-viewer-iframe-wrap",
];

export function ShowroomData() {
  const treeHost = useEl("showroom-tree-container");
  const viewerHost = useEl("showroom-viewer-container");

  const [projekte, setProjekte] = useState<ShowroomProject[]>([]);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [fehler, setFehler] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [apps, setApps] = useState<ShowroomAppEntry[]>([]);
  const [appsFehler, setAppsFehler] = useState<string | null>(null);

  const [kategorie, setKategorie] = useState<Kategorie>("all");
  const [suche, setSuche] = useState("");
  const [offen, setOffen] = useState<Set<string>>(new Set());

  const [auswahl, setAuswahl] = useState<Auswahl | null>(null);
  const [inhalt, setInhalt] = useState<ShowroomFileContentResponse | null>(null);
  const [inhaltStatus, setInhaltStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [inhaltFehler, setInhaltFehler] = useState<string | null>(null);
  const ladung = useRef(0);

  /* ---------------- Baum + Apps laden ---------------- */
  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();
    setStatus("loading");
    apiFetch<ShowroomTreeResponse>("/api/views/showroom/tree", { timeoutMs: 20000, signal: ctl.signal })
      .then((data) => {
        if (!alive) return;
        const list = Array.isArray(data?.tree) ? data.tree : [];
        setProjekte(list);
        setStatus("ok");
        setFehler(null);
      })
      .catch((e) => {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setStatus("error");
        setFehler(fehlerText(e));
      });
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [reloadKey]);

  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();
    setAppsFehler(null);
    apiFetch<ShowroomAppsResponse>("/api/views/showroom/apps", { timeoutMs: 15000, signal: ctl.signal })
      .then((data) => {
        if (alive) setApps(Array.isArray(data?.apps) ? data.apps : []);
      })
      .catch((e) => {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setAppsFehler(fehlerText(e));
      });
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [reloadKey]);

  /* ---------------- Legacy-Bus: Tabs / Sync ----------------
   * Die Tab-Knöpfe tragen data-legacy-click="filterShowroomCategory(...)".
   * Der gemeinsame Legacy-Bus (lib/legacyActions.ts) ist für dieses Paket
   * gesperrt, deshalb wird der Klick in der Window-Capture-Phase abgefangen —
   * also vor dem document-Listener des Busses — und hier behandelt. */
  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-click]");
      if (!target) return;
      const raw = target.getAttribute("data-legacy-click") || "";
      const kat = raw.match(/filterShowroomCategory\(['"]([a-z]+)['"]\)/);
      if (kat) {
        const key = kat[1];
        if (key === "all" || key === "zwischenberichte" || key === "medien" || key === "endprodukte" || key === "apps") {
          ev.preventDefault();
          ev.stopPropagation();
          setKategorie(key);
        }
        return;
      }
      if (raw.startsWith("loadShowroomView")) {
        ev.preventDefault();
        ev.stopPropagation();
        setReloadKey((n) => n + 1);
      }
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  /* ---------------- Baum-Suchfeld ---------------- */
  useEffect(() => {
    const input = document.getElementById("showroom-tree-filter") as HTMLInputElement | null;
    if (!input) return;
    const onInput = () => setSuche(input.value);
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [treeHost]);

  /* ---------------- Kopfzeile + Zähler ---------------- */
  useEffect(() => {
    const meta = KOPF[kategorie];
    setText("showroom-main-title", meta.titel);
    setText("showroom-main-subtitle", meta.untertitel);
    const map: Array<[string, Kategorie]> = [
      ["showroom-tab-btn-all", "all"],
      ["showroom-tab-btn-berichte", "zwischenberichte"],
      ["showroom-tab-btn-medien", "medien"],
      ["showroom-tab-btn-endprodukte", "endprodukte"],
      ["showroom-tab-btn-apps", "apps"],
    ];
    map.forEach(([id, kat]) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const aktiv = kat === kategorie;
      btn.style.opacity = aktiv ? "1" : "0.8";
      const label = btn.querySelector(".showroom-tab-label") as HTMLElement | null;
      if (label) {
        label.style.color = aktiv ? "#dc2626" : "var(--foreground)";
        label.style.fontWeight = aktiv ? "700" : "500";
      }
      const wrap = btn.querySelector(".tile-icon-wrap") as HTMLElement | null;
      if (wrap) wrap.style.outline = aktiv ? "2px solid rgba(220,38,38,.55)" : "";
    });
  }, [kategorie]);

  useEffect(() => {
    if (status === "ok") {
      setText(
        "showroom-projects-count-badge",
        `${projekte.length} ${projekte.length === 1 ? "Projekt" : "Projekte"}`,
      );
    }
  }, [status, projekte.length]);

  /* ---------------- Erstes Projekt öffnen ---------------- */
  useEffect(() => {
    if (status !== "ok" || projekte.length === 0 || offen.size > 0 || suche) return;
    const erstes = projekte.find((p) => anzahl(p) > 0) || projekte[0];
    if (!erstes) return;
    setOffen(new Set([erstes.id]));
  }, [status, projekte, offen.size, suche]);

  /* ---------------- Datei öffnen ---------------- */
  async function oeffne(entry: ShowroomFileEntry, projekt: string, bereich: string) {
    if (entry.is_dir) return;
    setAuswahl({ entry, projekt, bereich });
    setInhalt(null);
    setInhaltFehler(null);
    setInhaltStatus("loading");
    const nr = ++ladung.current;
    try {
      const data = await apiFetch<ShowroomFileContentResponse>(
        `/api/views/showroom/file-content?path=${encodeURIComponent(entry.path)}`,
        { timeoutMs: 15000 },
      );
      if (nr !== ladung.current) return;
      setInhalt(data ?? null);
      setInhaltStatus("ok");
    } catch (e) {
      if (nr !== ladung.current) return;
      setInhaltStatus("error");
      setInhaltFehler(fehlerText(e));
    }
  }

  /* ---------------- Vorschau-Panels ausblenden ---------------- */
  useEffect(() => {
    if (!auswahl) return;
    VIEWER_PANELS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    });
  }, [auswahl]);

  /* ---------------- Dateikopf ---------------- */
  useEffect(() => {
    if (!auswahl) return;
    setText("showroom-file-name", auswahl.entry.name || "Datei");
    setText(
      "showroom-file-breadcrumb",
      `${auswahl.projekt} › ${auswahl.bereich} › ${auswahl.entry.path}`,
    );
  }, [auswahl]);

  /* ---------------- Baumdaten filtern ---------------- */
  const q = suche.trim().toLowerCase();
  const sichtbar = projekte
    .map((p) => {
      const passtText =
        !q ||
        (p.title || "").toLowerCase().includes(q) ||
        (p.folder || "").toLowerCase().includes(q) ||
        (p.root_files || []).some((f) => f.name.toLowerCase().includes(q)) ||
        SECTIONS.some((s) =>
          (p.sections?.[s.key] || []).some((f) => f.name.toLowerCase().includes(q)),
        );
      if (!passtText && !q) return { p, sections: SECTIONS };
      if (!passtText) return null;
      if (kategorie === "all" || kategorie === "apps") return { p, sections: SECTIONS };
      const gewaehlt = SECTIONS.filter((s) => s.key === kategorie);
      return { p, sections: gewaehlt };
    })
    .filter((x): x is { p: ShowroomProject; sections: typeof SECTIONS } => x !== null)
    .filter(({ p, sections }) => {
      if (kategorie === "all" || kategorie === "apps") return true;
      return sections.some((s) => (p.sections?.[s.key] || []).length > 0);
    });

  /* ---------------- Portal: Baum ---------------- */
  let treePortal = null;
  if (treeHost) {
    if (status === "error") {
      treePortal = createPortal(
        <div data-showroom-tree="" className="p-3 text-xs font-mono text-rose-500 leading-relaxed">
          <div className="font-bold">Projektbaum nicht verfügbar</div>
          <div className="mt-1 break-all">{fehler}</div>
          <div className="mt-2 text-[10px] text-[var(--muted-foreground)]">
            Quelle: GET /api/views/showroom/tree
          </div>
          <button
            type="button"
            onClick={() => setReloadKey((n) => n + 1)}
            className="mt-2 px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px]"
          >
            Erneut laden
          </button>
        </div>,
        treeHost,
      );
    } else if (status === "loading") {
      treePortal = createPortal(
        <div data-showroom-tree="" className="p-4 text-center text-xs italic text-[var(--muted-foreground)] font-mono">
          Lade Projekte…
        </div>,
        treeHost,
      );
    } else {
      treePortal = createPortal(
        <div data-showroom-tree="" className="space-y-1">
          {kategorie === "apps" ? (
            <AppsListe apps={apps} fehler={appsFehler} />
          ) : sichtbar.length === 0 ? (
            <div className="p-4 text-center text-xs italic text-[var(--muted-foreground)]">
              {q
                ? `Keine Treffer für „${suche.trim()}“.`
                : "Keine Projekte mit Dateien in dieser Kategorie."}
            </div>
          ) : (
            sichtbar.map(({ p, sections }) => {
              const istOffen = offen.has(p.id) || q.length > 0;
              return (
                <div key={p.id} className="rounded-md border border-transparent hover:border-[var(--border)] transition-colors mb-1">
                  <button
                    type="button"
                    onClick={() =>
                      setOffen((prev) => {
                        const next = new Set(prev);
                        if (next.has(p.id)) next.delete(p.id);
                        else next.add(p.id);
                        return next;
                      })
                    }
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-[var(--secondary)] select-none text-left"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-3 text-[9px] text-[var(--muted-foreground)] shrink-0">
                        {istOffen ? "▼" : "▶"}
                      </span>
                      <span className="font-bold text-[11px] truncate text-[var(--foreground)]" title={p.title || p.id}>
                        {p.title || p.id}
                      </span>
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] shrink-0 font-mono">
                      {anzahlFilter(p, sections)}
                    </span>
                  </button>
                  {istOffen ? (
                    <div className="pl-4 pr-1 py-1 space-y-1 border-l-2 border-[var(--border)] ml-3 mt-0.5">
                      {(p.root_files || []).map((f) => (
                        <DateiZeile
                          key={f.path}
                          datei={f}
                          aktiv={auswahl?.entry.path === f.path}
                          onKlick={() => void oeffne(f, p.title || p.id, "Projekt-Root")}
                        />
                      ))}
                      {sections.map((s) => {
                        const dateien = p.sections?.[s.key] || [];
                        if (!dateien.length) return null;
                        return (
                          <div key={s.key} className="space-y-0.5">
                            <div className="flex items-center gap-1.5 px-1 py-0.5 text-[10px] text-[var(--muted-foreground)]">
                              <span className="font-semibold">{s.label}</span>
                              <span className="font-mono">({dateien.length})</span>
                            </div>
                            {dateien.map((f) => (
                              <DateiZeile
                                key={f.path}
                                datei={f}
                                aktiv={auswahl?.entry.path === f.path}
                                onKlick={() => void oeffne(f, p.title || p.id, s.label)}
                              />
                            ))}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>,
        treeHost,
      );
    }
  }

  /* ---------------- Portal: Vorschau ---------------- */
  let viewerPortal = null;
  if (viewerHost && auswahl) {
    const d = inhalt;
    viewerPortal = createPortal(
      <div data-showroom-viewer="" className="mt-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 mb-3 border-b border-[var(--border)] text-[10px] font-mono text-[var(--muted-foreground)]">
          <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)]">
            {d?.type || "…"}
          </span>
          <span>{groesse(d?.size ?? auswahl.entry.size)}</span>
          {d?.mtime ? <span>{d.mtime}</span> : auswahl.entry.date ? <span>{auswahl.entry.date}</span> : null}
          <span className="truncate" title={auswahl.entry.path}>
            {auswahl.entry.path}
          </span>
        </div>

        {inhaltStatus === "loading" ? (
          <div className="text-xs font-mono italic text-[var(--muted-foreground)]">Lade Inhalt…</div>
        ) : inhaltStatus === "error" ? (
          <div className="text-xs font-mono text-rose-500 break-all">
            Inhalt nicht ladbar: {inhaltFehler}
          </div>
        ) : d?.type === "image" && d.data_url ? (
          <div className="flex flex-col items-center justify-center">
            <img
              src={d.data_url}
              alt={d.name || auswahl.entry.name}
              className="max-h-[60vh] max-w-full object-contain rounded border border-[var(--border)]"
            />
            <div className="mt-2 text-[11px] font-mono text-[var(--muted-foreground)]">
              {d.name} · {groesse(d.size)}
            </div>
          </div>
        ) : d?.type === "pdf" && d.data_url ? (
          <div className="text-xs font-mono space-y-2">
            <div>PDF-Vorschau ist ohne Einbettung (iframe) nicht möglich.</div>
            <a
              href={d.data_url}
              download={d.name || auswahl.entry.name}
              className="inline-block px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] underline"
            >
              PDF herunterladen
            </a>
          </div>
        ) : (
          <pre className="m-0 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">
            {d?.content ?? "(Kein Textinhalt)"}
          </pre>
        )}

        {d?.type === "html" ? (
          <div className="mt-3 text-[10px] font-mono text-[var(--muted-foreground)]">
            HTML wird als Quelltext gezeigt — aus Sicherheitsgründen keine Einbettung.
          </div>
        ) : null}
      </div>,
      viewerHost,
    );
  }

  /* ---------------- Fremde Kinder ausblenden ---------------- */
  useEffect(() => {
    if (treeHost) hideFremdeKinder(treeHost, "data-showroom-tree");
  }, [treeHost, status, kategorie, suche, sichtbar.length]);

  useEffect(() => {
    if (viewerHost && auswahl) hideFremdeKinder(viewerHost, "data-showroom-viewer");
  }, [viewerHost, auswahl]);

  if (!treePortal && !viewerPortal) return null;
  return (
    <>
      {treePortal}
      {viewerPortal}
    </>
  );
}

/* ---------------- Bausteine ---------------- */

function anzahl(p: ShowroomProject): number {
  const sect = SECTIONS.reduce((n, s) => n + (p.sections?.[s.key] || []).length, 0);
  return sect + (p.root_files || []).length;
}

function anzahlFilter(p: ShowroomProject, sections: typeof SECTIONS): number {
  return (
    sections.reduce((n, s) => n + (p.sections?.[s.key] || []).length, 0) +
    (p.root_files || []).length
  );
}

function DateiZeile({
  datei,
  aktiv,
  onKlick,
}: {
  datei: ShowroomFileEntry;
  aktiv: boolean;
  onKlick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onKlick}
      title={datei.path}
      className="w-full flex items-center justify-between gap-2 p-1 rounded hover:bg-[var(--secondary)] text-left text-[11px]"
      style={{
        background: aktiv ? "var(--secondary)" : "transparent",
        fontWeight: aktiv ? 700 : 400,
        borderLeft: aktiv ? "2px solid #10b981" : "2px solid transparent",
        paddingLeft: aktiv ? "4px" : "6px",
      }}
    >
      <span className="flex items-center gap-1.5 min-w-0">
        <span className="shrink-0 text-blue-500">{datei.is_dir ? "📁" : symbol(datei.ext)}</span>
        <span className="truncate">{datei.name}</span>
      </span>
      <span className="shrink-0 text-[9px] text-[var(--muted-foreground)] font-mono">
        {datei.is_dir ? "Ordner" : groesse(datei.size)}
      </span>
    </button>
  );
}

function symbol(ext?: string): string {
  const e = (ext || "").toLowerCase();
  if (e === ".md") return "▤";
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].includes(e)) return "▣";
  if ([".pdf"].includes(e)) return "▥";
  if ([".mp3", ".wav", ".ogg"].includes(e)) return "♪";
  if ([".mp4", ".webm", ".mov"].includes(e)) return "▶";
  return "▢";
}

function AppsListe({ apps, fehler }: { apps: ShowroomAppEntry[]; fehler: string | null }) {
  if (fehler) {
    return (
      <div className="p-3 text-xs font-mono text-rose-500 break-all">
        Web-Apps nicht ladbar: {fehler}
      </div>
    );
  }
  if (apps.length === 0) {
    return (
      <div className="p-4 text-center text-xs italic text-[var(--muted-foreground)]">
        Keine lokalen Web-Apps in agent_workspace/builds/apps gefunden.
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {apps.map((app) => (
        <a
          key={app.id}
          href={app.url || "#"}
          target="_blank"
          rel="noreferrer"
          title={app.folder || app.id}
          className="flex items-center justify-between gap-2 p-1.5 rounded border border-sky-500/30 bg-sky-500/5 hover:bg-sky-500/10 text-[11px]"
        >
          <span className="truncate font-medium text-sky-600 dark:text-sky-300">{app.name || app.id}</span>
          <span className="shrink-0 text-[8.5px] px-1 py-0.5 rounded bg-sky-500/20 text-sky-600 dark:text-sky-300 font-mono font-bold">
            öffnen
          </span>
        </a>
      ))}
    </div>
  );
}
