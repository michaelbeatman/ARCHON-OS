/**
 * WatchdogData — füllt die Capture-Ansicht des Internet-Watchdogs mit echten API-Daten.
 *
 * Warum: ui/src/views/generated/WatchdogView.tsx ist eine Markup-Kopie des
 * ausgeloggten Zustands. Alle Listen (Feeds, Funde, Free-Tier-Modelle, Korb,
 * Quellen, Optionen) wurden im Original per JS gerendert und sind im statischen
 * Markup leer — die Panels zeigen nur "0 Funde", "0 Treffer", "0 angezeigt".
 *
 * Endpunkte (geprüft mit Session-Cookie aus scripts/parity/session.json):
 *   GET  /api/v1/watchdog/config       200  {enabled, targets[], recent_findings[], basket[], …}
 *   GET  /api/v1/watchdog/free-tier    200  {models[], counts{}, source_status{}, tracker_links[], …}
 *   POST /api/v1/watchdog/config       200  {ok, config}          (Schreiben)
 *   POST /api/v1/watchdog/run_now      200  Scan-Ergebnis
 *   POST /api/v1/watchdog/dispatch_action 200 {ok, task_id …}
 *   POST /api/v1/watchdog/free-tier/{scan,config,dismiss,restore}
 *
 * Muster wie AgentProfilesData: Chrome/Layout bleibt aus dem Capture, die
 * Inhalte kommen per Portal in die vorhandenen Container. Kein
 * dangerouslySetInnerHTML, kein iframe, kein '!important' in Inline-Styles.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type {
  FreeTierModel,
  FreeTierSnapshot,
  WatchdogConfig,
  WatchdogFinding,
  WatchdogTarget,
} from "@/lib/api";

const WD_CONFIG = "/api/v1/watchdog/config";
const WD_FREE = "/api/v1/watchdog/free-tier";
const WD_RUN = "/api/v1/watchdog/run_now";
const WD_DISPATCH = "/api/v1/watchdog/dispatch_action";

/* ---------------------------------------------------------------- Helfer */

function errText(url: string, e: unknown): string {
  const status = e instanceof Error ? e.message : "Netzwerkfehler";
  return `${status} — ${url}`;
}

async function loadJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}`);
  }
  return (await res.json()) as T;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return loadJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

/** "2026-12-04T19:58:47.210649" -> "04.12.2026, 19:58" (lokale Zeit). */
function fmtStamp(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString("de-DE")}, ${d.toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

function fmtClock(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

function ctxLabel(n?: number): string {
  if (!n) return "—";
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`;
  if (n >= 1000) return `${Math.round(n / 100) / 10}k`;
  return String(n);
}

/** ISO -> Tage seit Release (Fallback, wenn die API kein Feld liefert). */
function daysAgo(iso?: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.round((Date.now() - d.getTime()) / 86_400_000));
}

const TIER_META: Record<string, { label: string; cls: string }> = {
  fresh_drop: {
    label: "Frisch",
    cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
  },
  curated_promo: {
    label: "Aktions-Deal",
    cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  },
  codename_test: {
    label: "Codename",
    cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
  },
  gateway_exclusive: {
    label: "Gateway-Exklusiv",
    cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25",
  },
  shared_pool: {
    label: "Shared Pool",
    cls: "bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]",
  },
};

function tierMeta(tier?: string): { label: string; cls: string } {
  return (tier && TIER_META[tier]) || {
    label: tier || "Unbekannt",
    cls: "bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]",
  };
}

/** Portal in einen vorhandenen Container; fehlt er, wird nichts gerendert. */
function Portal({ id, children }: { id: string; children: ReactNode }) {
  const el = typeof document === "undefined" ? null : document.getElementById(id);
  return el ? createPortal(<div data-wd="">{children}</div>, el) : null;
}

function Chip({ children, cls }: { children: ReactNode; cls: string }) {
  return (
    <span
      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono font-bold shrink-0 ${cls}`}
    >
      {children}
    </span>
  );
}

/** Capture-Platzhalter ausblenden — nur fremde Knoten, unsere bleiben stehen. */
function hidePlaceholder(el: HTMLElement): void {
  [...el.children].forEach((child) => {
    if (!(child as HTMLElement).hasAttribute("data-wd")) {
      (child as HTMLElement).style.display = "none";
    }
  });
}

type Notice = { text: string; bad?: boolean } | null;

/* ------------------------------------------------------------- Komponente */

export function WatchdogData() {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [cfg, setCfg] = useState<WatchdogConfig | null>(null);
  const [ft, setFt] = useState<FreeTierSnapshot | null>(null);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [ftError, setFtError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const [subTab, setSubTab] = useState<string>("radar");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [selFinding, setSelFinding] = useState<string | null>(null);

  const [tierFilter, setTierFilter] = useState<string>("all");
  const [ftSearch, setFtSearch] = useState<string>("");
  const [hideShared, setHideShared] = useState<boolean>(true);
  const [only200k, setOnly200k] = useState<boolean>(false);
  const [onlyTools, setOnlyTools] = useState<boolean>(false);
  const [selModel, setSelModel] = useState<string | null>(null);

  const cfgRef = useRef<WatchdogConfig | null>(null);
  const ftRef = useRef<FreeTierSnapshot | null>(null);
  useEffect(() => {
    cfgRef.current = cfg;
  }, [cfg]);
  useEffect(() => {
    ftRef.current = ft;
  }, [ft]);

  /* ------------------------------------------------------- Container-Suche */
  useEffect(() => {
    let alive = true;
    const find = () => {
      const el = document.getElementById("view-watchdog");
      if (el && alive) {
        setRoot(el);
        return true;
      }
      return false;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const stop = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(stop);
    };
  }, []);

  /* --------------------------------------------------------------- Laden */
  const reloadCfg = async (): Promise<void> => {
    setCfgError(null);
    try {
      const data = await loadJson<WatchdogConfig>(WD_CONFIG);
      setCfg(data);
    } catch (e) {
      setCfgError(errText(WD_CONFIG, e));
    }
  };

  const reloadFt = async (signal?: AbortSignal): Promise<void> => {
    setFtError(null);
    try {
      const data = await loadJson<FreeTierSnapshot>(WD_FREE, signal ? { signal } : undefined);
      setFt(data);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setFtError(errText(WD_FREE, e));
    }
  };

  useEffect(() => {
    if (!root) return;
    const ctl = new AbortController();
    void loadJson<WatchdogConfig>(WD_CONFIG, { signal: ctl.signal })
      .then((data) => {
        setCfg(data);
        setCfgError(null);
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setCfgError(errText(WD_CONFIG, e));
      });
    void reloadFt(ctl.signal);
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  const flash = (text: string, bad?: boolean): void => {
    setNotice({ text, bad });
    window.setTimeout(() => setNotice((n) => (n && n.text === text ? null : n)), 3200);
  };

  const saveCfg = async (patch: Partial<WatchdogConfig>): Promise<void> => {
    try {
      const res = await loadJson<{ ok?: boolean; config?: WatchdogConfig }>(WD_CONFIG, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (res.config) setCfg(res.config);
      flash("Gespeichert");
    } catch (e) {
      flash(`Speichern fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
    }
  };

  /* ------------------------------------------------------------- Aktionen */
  const actions = {
    subtab(key: string) {
      setSubTab(key);
    },
    async runNow() {
      try {
        const res = await loadJson<{ config?: WatchdogConfig }>(WD_RUN, { method: "POST" });
        if (res.config) setCfg(res.config);
        else await reloadCfg();
        flash("Scan abgeschlossen");
      } catch (e) {
        flash(`Scan fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
      }
    },
    async freeScan() {
      try {
        const res = await postJson<FreeTierSnapshot>(`${WD_FREE}/scan`, {});
        setFt(res);
        flash("Free-Tier-Scan abgeschlossen");
      } catch (e) {
        flash(`Live-Scan fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
      }
    },
    async dispatchBasket() {
      const basket = cfgRef.current?.basket ?? [];
      if (!basket.length) {
        flash("Sammelkorb ist leer", true);
        return;
      }
      try {
        const res = await postJson<{ ok?: boolean; task_id?: string; error?: string }>(WD_DISPATCH, {
          action_type: "bundle_content",
          findings: basket,
        });
        if (res.ok) {
          await saveCfg({ basket: [] });
          flash(`Bündel-Auftrag angelegt${res.task_id ? ` (${res.task_id})` : ""}`);
        } else {
          flash(res.error || "Übergabe abgelehnt", true);
        }
      } catch (e) {
        flash(`Übergabe fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
      }
    },
    toggleBasket(f: WatchdogFinding) {
      const cur = cfgRef.current;
      if (!cur) return;
      const key = (x: WatchdogFinding) => x.id ?? x.link ?? x.title ?? "";
      const basket = cur.basket ?? [];
      const exists = basket.some((b) => key(b) === key(f));
      void saveCfg({
        basket: exists ? basket.filter((b) => key(b) !== key(f)) : [...basket, f],
      });
    },
    toggleTarget(id?: string) {
      const cur = cfgRef.current;
      if (!cur || !id) return;
      void saveCfg({
        targets: (cur.targets ?? []).map((t) => (t.id === id ? { ...t, active: !t.active } : t)),
      });
    },
    removeTarget(id?: string) {
      const cur = cfgRef.current;
      if (!cur || !id) return;
      void saveCfg({ targets: (cur.targets ?? []).filter((t) => t.id !== id) });
    },
    addTarget() {
      const cur = cfgRef.current;
      if (!cur) return;
      const get = (id: string) =>
        (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value.trim() ??
        "";
      const name = get("wd-input-name");
      const category = get("wd-input-category") || "Markt & Bau";
      const type = get("wd-input-type") || "search_feed";
      const query = get("wd-input-query");
      if (!name || !query) {
        flash("Name und Query/URL sind Pflicht", true);
        return;
      }
      const created: WatchdogTarget = {
        id: `target-${Date.now().toString(36)}`,
        name,
        category,
        type,
        query_or_url: query,
        active: true,
        last_check: null,
        last_status: "Neu angelegt",
      };
      void saveCfg({ targets: [...(cur.targets ?? []), created] });
      const form = document.getElementById("wd-inline-add-form");
      if (form) form.classList.add("hidden");
    },
    async dismissModel(key?: string) {
      if (!key) return;
      try {
        setFt(await postJson<FreeTierSnapshot>(`${WD_FREE}/dismiss`, { key }));
      } catch (e) {
        flash(`Ausblenden fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
      }
    },
    async restoreDismissed() {
      try {
        setFt(await postJson<FreeTierSnapshot>(`${WD_FREE}/restore`, {}));
        flash("Ausgeblendete Einträge wiederhergestellt");
      } catch (e) {
        flash(`Wiederherstellen fehlgeschlagen: ${e instanceof Error ? e.message : "Netzwerkfehler"}`, true);
      }
    },
    async patchFt(patch: Record<string, unknown>) {
      try {
        setFt(await postJson<FreeTierSnapshot>(`${WD_FREE}/config`, patch));
      } catch (e) {
        flash(
          `Free-Tier-Einstellung nicht gespeichert: ${e instanceof Error ? e.message : "Netzwerkfehler"}`,
          true,
        );
      }
    },
    saveSettings() {
      const cur = cfgRef.current;
      if (!cur) return;
      const kwEl = document.getElementById("wd-cfg-priority-keywords") as HTMLInputElement | null;
      const thEl = document.getElementById("wd-cfg-basket-threshold") as HTMLInputElement | null;
      const keywords = (kwEl?.value ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const raw = Number(thEl?.value ?? cur.basket_threshold ?? 3);
      const threshold = Math.min(15, Math.max(1, Math.round(raw) || 3));
      void saveCfg({ priority_keywords: keywords, basket_threshold: threshold });
    },
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  /* ------------------------------------------- Klick-/Input-Verdrahtung */
  useEffect(() => {
    if (!root) return;

    const onClick = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const btn = target.closest<HTMLElement>("[data-legacy-click], #wd-scan-now-btn, #wd-ft-scan-btn");
      if (!btn) return;
      const raw = btn.getAttribute("data-legacy-click") ?? "";
      const call = /^(\w+)\(([^)]*)\)/.exec(raw);
      const fn = call?.[1] ?? "";
      const arg = (call?.[2] ?? "").replace(/['"]/g, "").trim();

      const handled = (() => {
        if (btn.id === "wd-scan-now-btn" || fn === "triggerWatchdogRunNow") {
          void actionsRef.current.runNow();
          return true;
        }
        if (btn.id === "wd-ft-scan-btn" || fn === "triggerFreeTierScanNow") {
          void actionsRef.current.freeScan();
          return true;
        }
        if (fn === "switchWatchdogSubTab") {
          actionsRef.current.subtab(arg);
          return true;
        }
        if (fn === "filterWatchdogByCategory") {
          setCatFilter(arg || "all");
          return true;
        }
        if (fn === "setFreeTierFilter") {
          setTierFilter(arg || "all");
          return true;
        }
        if (fn === "dispatchWatchdogBasket") {
          void actionsRef.current.dispatchBasket();
          return true;
        }
        if (fn === "saveAndCloseWatchdogSettingsModal") {
          actionsRef.current.saveSettings();
          return true;
        }
        if (fn === "toggleWatchdogGlobalEnabled") {
          const cur = cfgRef.current;
          if (cur) void saveCfg({ enabled: !cur.enabled });
          return true;
        }
        if (fn === "restoreFreeTierDismissed") {
          void actionsRef.current.restoreDismissed();
          return true;
        }
        if (fn === "setWatchdogInterval") {
          const minutes = Number(arg);
          if (Number.isFinite(minutes) && minutes > 0) void saveCfg({ interval_minutes: minutes });
          return true;
        }
        if (fn === "submitWatchdogNewTarget") {
          actionsRef.current.addTarget();
          return true;
        }
        if (fn === "toggleWatchdogAddForm") {
          const form = document.getElementById("wd-inline-add-form");
          if (form) form.classList.toggle("hidden", arg === "false");
          // Kombi-Aktion aus dem Quellen-Tab: "...; switchWatchdogSubTab('radar')"
          const jump = /switchWatchdogSubTab\('([^']+)'\)/.exec(raw);
          if (jump?.[1]) actionsRef.current.subtab(jump[1]);
          return true;
        }
        if (fn === "toggleWatchdogSourcesCollapse") {
          const expanded = document.getElementById("watchdog-sources-expanded-header");
          const collapsed = document.getElementById("watchdog-sources-collapsed-header");
          const col = document.getElementById("watchdog-sources-col");
          const isCollapsed = collapsed ? !collapsed.classList.contains("hidden") : false;
          expanded?.classList.toggle("hidden", !isCollapsed);
          collapsed?.classList.toggle("hidden", isCollapsed);
          if (col) {
            col.style.width = isCollapsed ? "240px" : "56px";
            col.style.minWidth = isCollapsed ? "240px" : "56px";
            col.style.maxWidth = isCollapsed ? "240px" : "56px";
          }
          return true;
        }
        return false;
      })();

      if (handled) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };

    const onInput = (ev: Event) => {
      const el = ev.target as HTMLInputElement | null;
      if (!el) return;
      if (el.id === "wd-findings-search-input") setSearch(el.value);
      else if (el.id === "wd-ft-search-input") setFtSearch(el.value);
    };

    const onChange = (ev: Event) => {
      const el = ev.target as HTMLInputElement | HTMLSelectElement | null;
      if (!el) return;
      if (el.id === "wd-ft-hide-shared") setHideShared((el as HTMLInputElement).checked);
      else if (el.id === "wd-ft-only-200k") setOnly200k((el as HTMLInputElement).checked);
      else if (el.id === "wd-ft-only-tools") setOnlyTools((el as HTMLInputElement).checked);
      else if (el.id === "wd-modal-chan-telegram") {
        const cur = cfgRef.current;
        if (cur) {
          void saveCfg({
            channels: { ...(cur.channels ?? {}), telegram: (el as HTMLInputElement).checked },
          });
        }
      } else if (el.id === "wd-ft-interval-select" || el.id === "wd-ft-cfg-notify" || el.id === "wd-ft-cfg-excl-shared") {
        const intervalEl = document.getElementById("wd-ft-interval-select") as HTMLSelectElement | null;
        const notifyEl = document.getElementById("wd-ft-cfg-notify") as HTMLInputElement | null;
        const exclEl = document.getElementById("wd-ft-cfg-excl-shared") as HTMLInputElement | null;
        void actionsRef.current.patchFt({
          interval_minutes: Number(intervalEl?.value ?? 60),
          notify_on_new: !!notifyEl?.checked,
          notify_exclude_shared_pool: !!exclEl?.checked,
        });
      }
    };

    root.addEventListener("click", onClick, true);
    root.addEventListener("input", onInput, true);
    root.addEventListener("change", onChange, true);
    return () => {
      root.removeEventListener("click", onClick, true);
      root.removeEventListener("input", onInput, true);
      root.removeEventListener("change", onChange, true);
    };
  }, [root]);

  /* ------------------------------------------------ Tab-/Badge-Spiegelung */
  useEffect(() => {
    if (!root) return;
    const panels = ["radar", "freetier", "basket", "sources", "settings"];
    const titles: Record<string, string> = {
      radar: "Internet-Watchdog — Radar",
      freetier: "Internet-Watchdog — Free-Tier",
      basket: "Internet-Watchdog — Korb",
      sources: "Internet-Watchdog — Quellen",
      settings: "Internet-Watchdog — Optionen",
    };
    panels.forEach((key) => {
      const panel = document.getElementById(`watchdog-subtab-${key}`);
      if (panel) panel.classList.toggle("hidden", key !== subTab);
      const btn = document.getElementById(`watchdog-subtab-btn-${key}`);
      if (!btn) return;
      const active = key === subTab;
      btn.classList.toggle("active-cadre-tab", active);
      btn.classList.toggle("opacity-80", !active);
      const tile = btn.querySelector<HTMLElement>(".tile-icon-wrap");
      tile?.classList.toggle("active-tile", active);
      const label = btn.querySelector<HTMLElement>(".watchdog-tab-label");
      if (label) {
        label.classList.toggle("text-red-600", active);
        label.classList.toggle("font-bold", active);
        label.classList.toggle("text-[var(--muted-foreground)]", !active);
        label.classList.toggle("font-medium", !active);
      }
    });
    const title = document.getElementById("watchdog-main-title");
    if (title && titles[subTab]) title.textContent = titles[subTab];
  }, [root, subTab]);

  /* ---------------------------------------------------- Zähler & Kennzahlen */
  const targets = cfg?.targets ?? [];
  const findings = cfg?.recent_findings ?? [];
  const basket = cfg?.basket ?? [];
  const threshold = Number(cfg?.basket_threshold ?? 3);
  const intervalMinutes = Number(cfg?.interval_minutes ?? 0);

  const filteredTargets = targets.filter(
    (t) => catFilter === "all" || (t.category ?? "").toLowerCase() === catFilter.toLowerCase(),
  );
  const q = search.trim().toLowerCase();
  const filteredFindings = findings.filter((f) => {
    if (catFilter !== "all" && (f.category ?? "").toLowerCase() !== catFilter.toLowerCase()) return false;
    if (!q) return true;
    return `${f.title ?? ""} ${f.target_name ?? ""} ${f.category ?? ""}`.toLowerCase().includes(q);
  });

  const models = ft?.models ?? [];
  const counts = ft?.counts ?? {};
  const ftQ = ftSearch.trim().toLowerCase();
  const filteredModels = models.filter((m) => {
    if (tierFilter !== "all" && m.tier !== tierFilter) return false;
    if (tierFilter === "all" && hideShared && m.tier === "shared_pool") return false;
    if (only200k && Number(m.context_length ?? 0) < 200_000) return false;
    if (onlyTools && !m.tools_supported) return false;
    if (!ftQ) return true;
    return `${m.name ?? ""} ${m.model_id ?? ""} ${m.provider_label ?? ""} ${m.description ?? ""}`
      .toLowerCase()
      .includes(ftQ);
  });

  useEffect(() => {
    const setText = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    if (!cfg) return;
    setText("wd-findings-total-badge", `${findings.length} Funde`);
    setText("wd-findings-counter-label", `${filteredFindings.length} Treffer`);
    setText("wd-sources-count-badge", String(targets.length));
    setText(
      "wd-sources-active-ratio",
      `${targets.filter((t) => t.active).length}/${targets.length} aktiv`,
    );
    setText("wd-sources-footer-interval", `${intervalMinutes || 30} Min.`);
    setText(
      "wd-last-scan-time-badge",
      cfg.last_run ? `Letzter Scan: ${fmtClock(cfg.last_run)}` : "Letzter Scan: —",
    );
    setText("wd-basket-count", String(basket.length));
    setText("wd-basket-max", String(threshold));
    const pillText = document.getElementById("wd-status-pill-text");
    if (pillText) pillText.textContent = cfg.enabled === false ? "Pausiert" : "Aktiv";
    const pill = document.getElementById("wd-status-pill");
    if (pill) {
      const on = cfg.enabled !== false;
      pill.classList.toggle("bg-emerald-500/10", on);
      pill.classList.toggle("border-emerald-500/25", on);
      pill.classList.toggle("text-emerald-600", on);
      pill.classList.toggle("bg-[var(--secondary)]", !on);
      pill.classList.toggle("text-[var(--muted-foreground)]", !on);
    }
    const dot = document.querySelector<HTMLElement>("#wd-status-pill span");
    if (dot) dot.classList.toggle("animate-pulse", cfg.enabled !== false);
    setText("wd-cat-active-label", catFilter === "all" ? "Alle" : catFilter);
  }, [cfg, findings.length, filteredFindings.length, targets, basket.length, threshold, intervalMinutes, catFilter]);

  useEffect(() => {
    if (!ft) return;
    const setText = (id: string, text: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setText("wd-ft-kpi-fresh", `${counts.fresh_drop ?? 0} Frisch (≤14T)`);
    setText("wd-ft-kpi-promo", `${counts.curated_promo ?? 0} Aktions-Deals`);
    setText("wd-ft-kpi-codename", `${counts.codename_test ?? 0} Codename`);
    setText("wd-ft-kpi-exclusive", `${counts.gateway_exclusive ?? 0} Gateway-Exklusiv`);
    setText("wd-ft-kpi-shared", `${counts.shared_pool ?? 0} Shared Pool`);
    setText("wd-ft-kpi-new", `${counts.new_since_last ?? 0} Neu`);
    setText("wd-ft-last-scan", ft.last_scan ? fmtClock(ft.last_scan) : "Noch nie");
    setText("wd-ft-visible-count", `${filteredModels.length} angezeigt`);
    setText("wd-ft-removed-count", String((ft.removed_recently ?? []).length));
    setText(
      "wd-ft-dismissed-label",
      `Ausgeblendete (${counts.dismissed ?? 0}) wiederherstellen`,
    );
    const dismissed = counts.dismissed ?? 0;
    const newCount = counts.new_since_last ?? 0;
    document.getElementById("wd-ft-dismissed-bar")?.classList.toggle("hidden", dismissed <= 0);
    const newKpi = document.getElementById("wd-ft-kpi-new");
    if (newKpi) newKpi.classList.toggle("hidden", newCount <= 0);
    const badge = document.getElementById("wd-freetier-tab-badge");
    const promoCount =
      (counts.fresh_drop ?? 0) +
      (counts.curated_promo ?? 0) +
      (counts.codename_test ?? 0) +
      (counts.gateway_exclusive ?? 0);
    if (badge) {
      badge.textContent = String(promoCount);
      badge.classList.toggle("hidden", promoCount <= 0);
    }
  }, [ft, counts.fresh_drop, counts.curated_promo, counts.codename_test, counts.gateway_exclusive, counts.shared_pool, counts.new_since_last, counts.dismissed, filteredModels.length]);

  /* Kategorie-/Tier-Chips und Formularfelder an den Zustand angleichen. */
  useEffect(() => {
    if (!root) return;
    root.querySelectorAll<HTMLElement>(".wd-cat-btn").forEach((btn) => {
      const arg = /filterWatchdogByCategory\('([^']*)'\)/.exec(
        btn.getAttribute("data-legacy-click") ?? "",
      )?.[1];
      const key = (arg ?? "").replace(/&amp;/g, "&");
      const active = (key || "all") === catFilter || (catFilter === "all" && (key || "all") === "all");
      btn.classList.toggle("bg-[var(--secondary)]", active);
      btn.classList.toggle("font-bold", active);
      btn.classList.toggle("text-[var(--foreground)]", active);
      btn.classList.toggle("text-[var(--muted-foreground)]", !active);
    });
    root.querySelectorAll<HTMLElement>(".wd-ft-tier-btn").forEach((btn) => {
      const active = (btn.getAttribute("data-ft-tier") ?? "all") === tierFilter;
      btn.classList.toggle("bg-[var(--secondary)]", active);
      btn.classList.toggle("font-bold", active);
      btn.classList.toggle("text-[var(--foreground)]", active);
      btn.classList.toggle("text-[var(--muted-foreground)]", !active);
    });
  }, [root, catFilter, tierFilter]);

  useEffect(() => {
    if (!root || !cfg) return;
    const kw = document.getElementById("wd-cfg-priority-keywords") as HTMLInputElement | null;
    if (kw && document.activeElement !== kw) kw.value = (cfg.priority_keywords ?? []).join(", ");
    const th = document.getElementById("wd-cfg-basket-threshold") as HTMLInputElement | null;
    if (th && document.activeElement !== th) th.value = String(cfg.basket_threshold ?? 3);
    const telegram = document.getElementById("wd-modal-chan-telegram") as HTMLInputElement | null;
    if (telegram) telegram.checked = !!cfg.channels?.telegram;
    root.querySelectorAll<HTMLElement>(".wd-interval-btn").forEach((btn) => {
      const active = Number(btn.getAttribute("data-interval")) === Number(cfg.interval_minutes);
      btn.classList.toggle("bg-[var(--secondary)]", active);
      btn.classList.toggle("font-bold", active);
      btn.classList.toggle("border-[var(--foreground)]", active);
    });
    const dispatch = document.getElementById("btn-wd-dispatch-basket") as HTMLButtonElement | null;
    if (dispatch) dispatch.disabled = basket.length === 0;
  }, [root, cfg, cfg?.interval_minutes, basket.length]);

  useEffect(() => {
    if (!root) return;
    const preview = document.getElementById("wd-finding-preview-body");
    if (preview) hidePlaceholder(preview);
    const detail = document.getElementById("wd-ft-detail-body");
    if (detail) hidePlaceholder(detail);
    const removed = document.getElementById("wd-ft-removed-list");
    if (removed) hidePlaceholder(removed);
  }, [root]);

  if (!root) return null;

  const selectedFinding = findings.find((f) => f.id === selFinding) ?? null;
  const selectedModel = models.find((m) => m.key === selModel) ?? null;
  const inBasket = (f: WatchdogFinding) =>
    basket.some((b) => (b.id ?? b.link ?? b.title) === (f.id ?? f.link ?? f.title));

  const errorLine = (text: string) => (
    <div className="p-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[10.5px] font-mono text-rose-600 dark:text-rose-400 break-words">
      {text}
    </div>
  );

  const emptyLine = (text: string) => (
    <div className="py-6 text-center text-[11px] font-mono text-[var(--muted-foreground)]">{text}</div>
  );

  /* ------------------------------------------------------------- Radar-Tab */
  const sourcesRows = cfgError
    ? errorLine(cfgError)
    : !cfg
      ? emptyLine("Lade Radar-Quellen …")
      : filteredTargets.length === 0
        ? emptyLine("Keine Quelle in dieser Kategorie.")
        : filteredTargets.map((t) => (
            <div
              key={t.id ?? t.name}
              className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 space-y-0.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-[var(--foreground)] truncate">
                  {t.name ?? t.id}
                </span>
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: t.active ? "#22c55e" : "#94a3b8" }}
                />
              </div>
              <div className="text-[9.5px] font-mono text-[var(--muted-foreground)] truncate">
                {t.category ?? "ohne Kategorie"} · {t.type ?? "—"}
              </div>
              <div className="text-[9.5px] font-mono text-[var(--muted-foreground)] truncate" title={t.query_or_url}>
                {t.query_or_url ?? "—"}
              </div>
              <div className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">
                {t.last_status ?? "noch nicht geprüft"}
                {t.last_check ? ` · ${fmtClock(t.last_check)}` : ""}
              </div>
            </div>
          ));

  const findingsRows = cfgError
    ? errorLine(cfgError)
    : !cfg
      ? emptyLine("Lade Funde …")
      : filteredFindings.length === 0
        ? emptyLine(
            findings.length === 0
              ? "Der letzte Scan hat keine Funde ergeben."
              : "Kein Fund passt zu Filter/Suche.",
          )
        : filteredFindings.map((f) => (
            <button
              key={f.id ?? `${f.title}-${f.detected_at}`}
              type="button"
              onClick={() => setSelFinding(f.id ?? null)}
              className="w-full text-left p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/25 hover:bg-[var(--secondary)]/60 transition"
              style={
                selFinding && f.id === selFinding
                  ? { borderColor: "var(--accent, #6366f1)" }
                  : undefined
              }
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--foreground)] leading-snug">
                  {f.title ?? "(ohne Titel)"}
                </span>
                {inBasket(f) ? <Chip cls="bg-amber-500/10 text-amber-600 border-amber-500/25">Korb</Chip> : null}
              </div>
              <div className="flex items-center gap-2 mt-1 text-[9.5px] font-mono text-[var(--muted-foreground)]">
                <span className="truncate">{f.target_name ?? "—"}</span>
                <span className="shrink-0">{f.detected_at ?? fmtStamp(f.published as string)}</span>
              </div>
              <div className="text-[9px] font-mono text-[var(--muted-foreground)] truncate mt-0.5">
                {f.category ?? ""}
              </div>
            </button>
          ));

  const findingDetail = !selectedFinding ? (
    emptyLine("Wähle links einen Fund aus.")
  ) : (
    <div className="space-y-2">
      <div className="text-xs font-bold text-[var(--foreground)] leading-snug">
        {selectedFinding.title ?? "(ohne Titel)"}
      </div>
      <div className="space-y-1 text-[10.5px] font-mono text-[var(--muted-foreground)]">
        <div>
          <span className="text-[var(--foreground)]">Quelle:</span> {selectedFinding.target_name ?? "—"}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Kategorie:</span> {selectedFinding.category ?? "—"}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Erkannt:</span>{" "}
          {selectedFinding.detected_at ?? fmtStamp(selectedFinding.last_check as string)}
        </div>
        {selectedFinding.published ? (
          <div>
            <span className="text-[var(--foreground)]">Veröffentlicht:</span>{" "}
            {String(selectedFinding.published)}
          </div>
        ) : null}
      </div>
      {selectedFinding.link ? (
        <a
          href={String(selectedFinding.link)}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-[10.5px] font-mono text-sky-600 dark:text-sky-400 break-all hover:underline"
        >
          {String(selectedFinding.link)}
        </a>
      ) : (
        <div className="text-[10px] font-mono text-[var(--muted-foreground)]">Kein Link im Fund.</div>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <button
          type="button"
          onClick={() => actions.toggleBasket(selectedFinding)}
          className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-[10px] font-mono font-bold cursor-pointer"
        >
          {inBasket(selectedFinding) ? "Aus Korb entfernen" : "In Korb legen"}
        </button>
      </div>
    </div>
  );

  /* -------------------------------------------------------- Free-Tier-Tab */
  const sourceStatus = Object.entries(ft?.source_status ?? {});

  const ftSources = ftError
    ? errorLine(ftError)
    : !ft
      ? emptyLine("Lade Gateways …")
      : sourceStatus.length === 0
        ? emptyLine("Keine Gateway-Statusmeldung im Snapshot.")
        : sourceStatus.map(([key, s]) => (
            <div
              key={key}
              className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-bold text-[var(--foreground)] truncate">
                  {s.label ?? key}
                </span>
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: s.ok ? "#22c55e" : "#ef4444" }}
                />
              </div>
              <div className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">
                {s.ok ? `${s.count ?? 0} Einträge` : "Fehler"}
                {typeof s.latency_ms === "number" ? ` · ${s.latency_ms} ms` : ""}
                {s.enabled === false ? " · aus" : ""}
              </div>
              <div className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">
                {s.message ?? ""}
              </div>
            </div>
          ));

  const modelRows = ftError
    ? errorLine(ftError)
    : !ft
      ? emptyLine("Lade Modelle …")
      : filteredModels.length === 0
        ? emptyLine(
            models.length === 0
              ? "Der Free-Tier-Snapshot enthält keine Modelle."
              : "Kein Modell passt zu Filter/Suche.",
          )
        : filteredModels.map((m: FreeTierModel) => {
            const tm = tierMeta(m.tier);
            const days = m.days_since_release ?? daysAgo(m.release_date);
            const active = selModel === m.key;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelModel(m.key)}
                className="w-full text-left p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/25 hover:bg-[var(--secondary)]/60 transition space-y-1"
                style={active ? { borderColor: "var(--accent, #6366f1)" } : undefined}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--foreground)] truncate">
                    {m.name ?? m.model_id ?? m.key}
                  </span>
                  <Chip cls={tm.cls}>{tm.label}</Chip>
                </div>
                <div className="text-[9.5px] font-mono text-[var(--muted-foreground)] truncate">
                  {m.provider_label ?? m.provider ?? "—"} · {ctxLabel(m.context_length)} Kontext
                  {days !== null ? ` · ${days} T` : ""}
                </div>
                <div className="flex gap-1 flex-wrap">
                  {m.tools_supported ? <Chip cls="bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25">Tools</Chip> : null}
                  {m.reasoning_supported ? <Chip cls="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/25">Reasoning</Chip> : null}
                  {m.vision_supported ? <Chip cls="bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/25">Vision</Chip> : null}
                  {m.is_new ? <Chip cls="bg-emerald-500 text-white border-emerald-500">Neu</Chip> : null}
                </div>
              </button>
            );
          });

  const modelDetail = !selectedModel ? (
    emptyLine("Wähle links ein Modell aus.")
  ) : (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold text-[var(--foreground)]">
          {selectedModel.name ?? selectedModel.model_id ?? selectedModel.key}
        </span>
        <Chip cls={tierMeta(selectedModel.tier).cls}>{tierMeta(selectedModel.tier).label}</Chip>
      </div>
      <div className="space-y-1 text-[10.5px] font-mono text-[var(--muted-foreground)]">
        <div>
          <span className="text-[var(--foreground)]">Modell-ID:</span>{" "}
          {selectedModel.model_id ?? selectedModel.key}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Provider:</span>{" "}
          {selectedModel.provider_label ?? selectedModel.provider ?? "—"}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Kontext:</span>{" "}
          {selectedModel.context_length ?? "—"} Tokens · Ausgabe {selectedModel.max_output ?? "—"}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Release:</span>{" "}
          {selectedModel.release_date ?? "—"}
          {selectedModel.expires_at ? ` · läuft ab ${selectedModel.expires_at}` : ""}
        </div>
        <div>
          <span className="text-[var(--foreground)]">Base-URL:</span> {selectedModel.base_url ?? "—"}
        </div>
        <div>
          <span className="text-[var(--foreground)]">OpenCode-Ref:</span>{" "}
          {selectedModel.opencode_ref ?? "—"}
        </div>
      </div>
      {selectedModel.description ? (
        <p className="text-[10.5px] text-[var(--muted-foreground)] leading-relaxed">
          {selectedModel.description}
        </p>
      ) : null}
      {selectedModel.rate_limit_hint ? (
        <p className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
          Limit: {selectedModel.rate_limit_hint}
        </p>
      ) : null}
      {selectedModel.privacy_note ? (
        <p className="text-[10px] font-mono text-rose-600 dark:text-rose-400">
          Datenschutz: {selectedModel.privacy_note}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {selectedModel.source_url ? (
          <a
            href={selectedModel.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-[10px] font-mono font-bold"
          >
            Quelle öffnen
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => void actions.dismissModel(selectedModel.key)}
          className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[10px] font-mono text-[var(--muted-foreground)] cursor-pointer"
        >
          Ausblenden
        </button>
      </div>
    </div>
  );

  const trackerRows = !ft ? null : (ft.tracker_links ?? []).map((l) => (
    <a
      key={l.id ?? l.url}
      href={l.url}
      target="_blank"
      rel="noopener noreferrer"
      className="block text-[10.5px] font-mono text-sky-600 dark:text-sky-400 hover:underline truncate"
      title={l.note ?? l.url}
    >
      {l.name ?? l.url}
      {l.kind ? ` · ${l.kind}` : ""}
    </a>
  ));

  const removedRows = !ft
    ? null
    : (ft.removed_recently ?? []).length === 0
      ? (
          <div className="text-[10px] font-mono text-[var(--muted-foreground)] py-3 text-center">
            Keine ausgelaufenen Promos protokolliert.
          </div>
        )
      : (ft.removed_recently ?? []).map((r, i) => (
          <div
            key={r.key ?? `${r.name}-${i}`}
            className="flex items-center justify-between gap-2 py-0.5 border-b border-[var(--border)]/60 last:border-0"
          >
            <span className="truncate">{r.name ?? r.model_id ?? r.key}</span>
            <span className="shrink-0 text-[9px] text-[var(--muted-foreground)]">
              {r.removed_at ? fmtStamp(r.removed_at) : ""}
            </span>
          </div>
        ));

  /* ------------------------------------------------------------- Korb-Tab */
  const basketRows = !cfg
    ? emptyLine("Lade Sammelkorb …")
    : basket.length === 0
      ? emptyLine(
          `Der Sammelkorb ist leer. Schwelle für die Bündel-Synthese: ${threshold} Funde.`,
        )
      : basket.map((f) => (
          <div
            key={f.id ?? `${f.title}-${f.link}`}
            className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-start justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-bold text-[var(--foreground)] leading-snug">
                {f.title ?? "(ohne Titel)"}
              </div>
              <div className="text-[10px] font-mono text-[var(--muted-foreground)]">
                {f.target_name ?? "—"} · {f.category ?? "—"} · {f.detected_at ?? "—"}
              </div>
              {f.link ? (
                <a
                  href={String(f.link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-[10px] font-mono text-sky-600 dark:text-sky-400 break-all hover:underline"
                >
                  {String(f.link)}
                </a>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => actions.toggleBasket(f)}
              className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[10px] font-mono text-[var(--muted-foreground)] cursor-pointer shrink-0"
            >
              Entfernen
            </button>
          </div>
        ));

  /* ---------------------------------------------------------- Quellen-Tab */
  const allSourceRows = cfgError
    ? errorLine(cfgError)
    : !cfg
      ? emptyLine("Lade Quellen …")
      : targets.length === 0
        ? emptyLine("Keine Quellen konfiguriert.")
        : targets.map((t) => (
            <div
              key={t.id ?? t.name}
              className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-[var(--foreground)]">{t.name ?? t.id}</span>
                  <Chip cls="bg-[var(--card)] text-[var(--foreground)] border-[var(--border)]">
                    {t.type ?? "—"}
                  </Chip>
                  <Chip
                    cls={
                      t.active
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25"
                        : "bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]"
                    }
                  >
                    {t.active ? "aktiv" : "inaktiv"}
                  </Chip>
                </div>
                <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] break-all">
                  {t.query_or_url ?? "—"}
                </div>
                <div className="text-[9.5px] font-mono text-[var(--muted-foreground)]">
                  {t.category ?? "ohne Kategorie"} · letzter Check {fmtStamp(t.last_check)} ·{" "}
                  {t.last_status ?? "—"}
                </div>
              </div>
              <div className="flex flex-col gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => actions.toggleTarget(t.id)}
                  className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[10px] font-mono cursor-pointer"
                >
                  {t.active ? "Pausieren" : "Aktivieren"}
                </button>
                <button
                  type="button"
                  onClick={() => actions.removeTarget(t.id)}
                  className="px-2 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[10px] font-mono cursor-pointer"
                >
                  Entfernen
                </button>
              </div>
            </div>
          ));

  return (
    <>
      <Portal id="wd-sources-list">{sourcesRows}</Portal>
      <Portal id="wd-findings-stream-container">{findingsRows}</Portal>
      <Portal id="wd-finding-preview-body">{findingDetail}</Portal>

      <Portal id="wd-ft-sources-status">{ftSources}</Portal>
      <Portal id="wd-ft-models-list">{modelRows}</Portal>
      <Portal id="wd-ft-detail-body">{modelDetail}</Portal>
      <Portal id="wd-ft-tracker-links">{trackerRows}</Portal>
      <Portal id="wd-ft-removed-list">{removedRows}</Portal>

      <Portal id="wd-basket-full-grid">{basketRows}</Portal>
      <Portal id="wd-sources-full-list">{allSourceRows}</Portal>

      {notice ? (
        <Portal id="view-watchdog">
          <div
            className={`fixed bottom-4 right-4 z-[60] px-3 py-2 rounded-xl border shadow-lg text-[11px] font-mono ${
              notice.bad
                ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300"
                : "border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]"
            }`}
          >
            {notice.text}
          </div>
        </Portal>
      ) : null}
    </>
  );
}
