/**
 * GuardianData — füllt den Token-Guardian mit echter Telemetrie.
 *
 * Warum: GuardianView.tsx ist eine Markup-Kopie. Alle Zahlen standen als
 * Demo-Werte im Markup ("--", "$--", "-- / 34", Drosselung = 5), weil
 * static/js/guardian.js die Werte per fetch + innerHTML nachzog.
 *
 * Zuordnung (aus guardian.js / watchdog_controller.js):
 *   /api/guardian/stats?timeframe=…  -> KPI-Kacheln, Idle-Badge, Profil-,
 *                                       Modell- und Session-Tabellen
 *   /api/guardian/config             -> Tages-Budget, aktive Plugins, MCP-Tools
 *   /api/concurrency/status          -> Reiter "Drosselung"
 *
 * Timeout: /api/guardian/stats braucht kalt ~3,5 s (Vollscan über alle
 * state.db). Deshalb bekommt jeder Request einen EIGENEN AbortController mit
 * 7000 ms; der Stats-Request wird nach einem Abbruch genau einmal wiederholt
 * (der Server rechnet den abgebrochenen Request zu Ende und hält das Ergebnis
 * 10 s im Cache — der zweite Aufruf kommt aus dem Cache). Kein Endpunkt darf
 * die anderen mit in den Timeout ziehen.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const FETCH_TIMEOUT_MS = 7000;
/** Zweiter Versuch nur für bekannt langsame Endpunkte (siehe fetchSlow). */
const SLOW_RETRY_TIMEOUT_MS = 6000;
const CONFIG_RETRY_TIMEOUT_MS = 16000;
const RETRY_DELAY_MS = 1200;

type Profile = {
  profile: string;
  total_tokens?: number;
  total_calls?: number;
  total_cost?: number;
  cache_read_tokens?: number;
};
type Model = { model: string; calls?: number; total_tokens?: number; cost?: number };
type Session = {
  session_id: string;
  profile?: string;
  model?: string;
  calls?: number;
  input_tokens?: number;
  output_tokens?: number;
  cache_tokens?: number;
  total_tokens?: number;
  cost?: number;
  last_seen?: string;
  last_seen_ts?: number;
};
type Stats = {
  status?: string;
  grand_total_tokens?: number;
  grand_total_cost?: number;
  grand_total_calls?: number;
  last_activity_str?: string;
  idle_seconds?: number;
  idle_str?: string;
  checked_at?: string;
  profiles?: Profile[];
  models?: Model[];
  sessions?: Session[];
};
type Plugin = { id?: string; name?: string; enabled?: boolean; tools?: string[] };
type Config = {
  status?: string;
  budget?: { daily_budget?: number; task_budget?: number };
  limits?: {
    max_context_tokens?: number;
    max_history_messages?: number;
    max_steps_per_task?: number;
    session_timeout_seconds?: number;
    cache_ttl_hours?: number;
    watchdog_interval_seconds?: number;
  };
  plugins?: Plugin[];
};
type RegistryPlugin = { id?: string; name?: string; enabled?: boolean; tools?: { name?: string }[] };
type PluginRegistry = { status?: string; plugins?: RegistryPlugin[] };
type Concurrency = {
  status?: string;
  concurrency?: {
    active_agents?: number;
    max_concurrent_agents?: number;
    available_slots?: number;
    queued_tasks_count?: number;
    utilization_percent?: number;
  };
};

type Panel<T> =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ok"; data: T };

type FetchResult<T> = { ok: true; data: T } | { ok: false; error: string };

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Ein Request, ein eigener AbortController — hart nach `timeoutMs` abgebrochen. */
async function fetchJson<T>(url: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<FetchResult<T>> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: "same-origin" });
    if (!res.ok) {
      const msg =
        res.status === 401
          ? "Login erforderlich (401)"
          : res.status === 403
            ? "Keine Berechtigung (403)"
            : res.status === 404
              ? "Endpunkt nicht gefunden (404)"
              : res.status === 502
                ? "Backend nicht erreichbar (502)"
                : `Fehler ${res.status}`;
      return { ok: false, error: msg };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      return { ok: false, error: `Zeitüberschreitung (${(timeoutMs / 1000).toFixed(1).replace(".", ",")} s)` };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Netzwerkfehler" };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Bekannt langsame Endpunkte (Stats: Vollscan ~3,5 s; Config: Plugin-Scan im
 * Container 4–10 s) bekommen zwei getrennte Versuche mit je eigenem
 * AbortController: 2,5 s für schnelle Rückmeldung, danach ein zweiter Lauf
 * mit 6 s Luft. Kein Request blockiert dabei einen anderen.
 */
async function fetchSlow<T>(url: string, retryTimeoutMs: number = SLOW_RETRY_TIMEOUT_MS): Promise<FetchResult<T>> {
  const first = await fetchJson<T>(url, FETCH_TIMEOUT_MS);
  if (first.ok) return first;
  if (!first.error.startsWith("Zeitüberschreitung")) return first;
  await sleep(RETRY_DELAY_MS);
  return fetchJson<T>(url, retryTimeoutMs);
}

function useElement(id: string): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let alive = true;
    setEl(null);
    const find = () => {
      const node = document.getElementById(id);
      if (node && alive) {
        setEl(node);
        return true;
      }
      return false;
    };
    if (find()) return () => void (alive = false);
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const stop = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(stop);
    };
  }, [id]);
  return el;
}

function hideCapture(container: HTMLElement, marker: string) {
  [...container.childNodes].forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent || "").trim()) node.textContent = "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.hasAttribute(marker)) return;
    el.style.display = "none";
  });
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

const fmt = (v: unknown) => num(v).toLocaleString("de-DE");

function setText(id: string, value: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

const TF_LABEL: Record<string, string> = {
  "24h": "24 Std.",
  "7d": "7 Tage",
  "30d": "30 Tage",
  all: "Gesamt",
};

const EMPTY = "py-6 text-center text-xs italic text-[var(--muted-foreground)]";
const CELL = "py-2.5 px-4 font-mono text-[11px] text-[var(--muted-foreground)]";

export function GuardianData() {
  const profilesHost = useElement("guard-profiles-table-body");
  const modelsHost = useElement("guard-models-table-body");
  const sessionsHost = useElement("guard-sessions-table-body");

  const [timeframe, setTimeframe] = useState("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [stats, setStats] = useState<Panel<Stats>>({ state: "loading" });
  const [config, setConfig] = useState<Panel<Config>>({ state: "loading" });
  const [registry, setRegistry] = useState<Panel<RegistryPlugin[]>>({ state: "loading" });
  const [conc, setConc] = useState<Panel<NonNullable<Concurrency["concurrency"]>>>({ state: "loading" });
  const [profileQuery, setProfileQuery] = useState("");
  const [sessionQuery, setSessionQuery] = useState("");

  // Vier Requests, vier eigene Controller — und bewusst KEIN Promise.all:
  // sonst wartet das Drosselungs-Panel (30 ms) auf den Plugin-Scan (bis 16 s).
  useEffect(() => {
    let alive = true;
    setStats({ state: "loading" });
    setConfig({ state: "loading" });
    setRegistry({ state: "loading" });
    setConc({ state: "loading" });

    void (async () => {
      const s = await fetchSlow<Stats>(`/api/guardian/stats?timeframe=${encodeURIComponent(timeframe)}`);
      if (!alive) return;
      setStats(s.ok ? { state: "ok", data: s.data } : { state: "error", message: s.error });
    })();

    void (async () => {
      // Plugin-Erkennung in /api/guardian/config: im Container gemessen 4–16 s.
      const c = await fetchSlow<Config>("/api/guardian/config", CONFIG_RETRY_TIMEOUT_MS);
      if (!alive) return;
      setConfig(c.ok ? { state: "ok", data: c.data } : { state: "error", message: c.error });
    })();

    void (async () => {
      const r = await fetchJson<PluginRegistry>("/api/v1/plugins");
      if (!alive) return;
      setRegistry(
        r.ok && Array.isArray(r.data.plugins)
          ? { state: "ok", data: r.data.plugins }
          : { state: "error", message: r.ok ? "Leere Antwort" : r.error },
      );
    })();

    void (async () => {
      const k = await fetchJson<Concurrency>("/api/concurrency/status");
      if (!alive) return;
      setConc(
        k.ok && k.data.concurrency
          ? { state: "ok", data: k.data.concurrency }
          : { state: "error", message: k.ok ? "Leere Antwort" : k.error },
      );
    })();

    return () => {
      alive = false;
    };
  }, [timeframe, reloadKey]);

  // Zeitfenster- und Aktualisieren-Knöpfe der Basis-Ansicht bedienen
  // (data-legacy-click zeigt sonst nur einen "nicht angeschlossen"-Toast).
  useEffect(() => {
    const view = document.getElementById("view-guardian");
    if (!view) return;
    const onClick = (e: Event) => {
      const t = e.target as HTMLElement | null;
      const btn = t?.closest?.("button");
      if (!btn) return;
      if (btn.id === "guard-refresh-btn") {
        setReloadKey((n) => n + 1);
        return;
      }
      if (btn.id.startsWith("guard-tf-btn-")) {
        const tf = btn.id.slice("guard-tf-btn-".length);
        if (tf in TF_LABEL) setTimeframe(tf);
      }
    };
    view.addEventListener("click", onClick);
    return () => view.removeEventListener("click", onClick);
  }, []);

  // Filterfelder der Tabellen (Elemente stammen aus der Basis-Ansicht).
  useEffect(() => {
    const pf = document.getElementById("guard-profile-filter") as HTMLInputElement | null;
    const sf = document.getElementById("guard-sessions-filter") as HTMLInputElement | null;
    const onPf = () => setProfileQuery(pf?.value || "");
    const onSf = () => setSessionQuery(sf?.value || "");
    pf?.addEventListener("input", onPf);
    sf?.addEventListener("input", onSf);
    return () => {
      pf?.removeEventListener("input", onPf);
      sf?.removeEventListener("input", onSf);
    };
  }, []);

  // Kopfzahlen
  useEffect(() => {
    setText("guard-kpi-tf-label", TF_LABEL[timeframe] ?? timeframe);
    if (stats.state === "error") {
      setText("guard-kpi-tokens", "n/a");
      setText("guard-kpi-calls", "n/a");
      setText("guard-kpi-cost", "n/a");
      setText("guard-kpi-idle", `Nicht verfügbar: ${stats.message}`);
      setText("guard-kpi-top-profile", "n/a");
      setText("guard-kpi-top-tokens", "Keine Telemetrie");
      setText("guard-idle-badge", "n/a");
      setText("guard-sessions-badge", "—");
      return;
    }
    if (stats.state !== "ok") return;
    const s = stats.data;
    setText("guard-kpi-tokens", fmt(s.grand_total_tokens));
    setText("guard-kpi-calls", `${fmt(s.grand_total_calls)} Calls`);
    setText("guard-kpi-cost", `$${num(s.grand_total_cost).toFixed(2)}`);
    setText("guard-kpi-idle", `Inaktiv: ${s.idle_str || "—"}`);
    setText("guard-idle-badge", s.idle_str || "—");
    setText("guard-checked-badge", `Stand: ${s.checked_at || "—"}`);
    const list = s.profiles ?? [];
    const top = list[0];
    setText("guard-kpi-top-profile", top ? top.profile : "Keine Daten");
    setText("guard-kpi-top-tokens", top ? `${fmt(top.total_tokens)} Tokens` : "Keine Telemetrie");
    setText("guard-sessions-badge", String((s.sessions ?? []).length));
  }, [stats, timeframe]);

  // Budget aus /api/guardian/config (langsam, deshalb separat).
  useEffect(() => {
    if (config.state === "ok") {
      setText("guard-kpi-daily-budget", `$${num(config.data.budget?.daily_budget ?? 0).toFixed(2)}`);
      const l = config.data.limits;
      const setVal = (id: string, v: unknown) => {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el && v !== undefined && v !== null) el.value = String(v);
      };
      setVal("guard-set-max-context", l?.max_context_tokens);
      setVal("guard-set-max-history", l?.max_history_messages);
      setVal("guard-set-task-budget", config.data.budget?.task_budget);
      setVal("guard-set-max-steps", l?.max_steps_per_task);
      setVal("guard-set-timeout", l?.session_timeout_seconds);
      setVal("guard-set-cache-ttl", l?.cache_ttl_hours);
      setVal("guard-set-watchdog-interval", l?.watchdog_interval_seconds);
    } else if (config.state === "error") {
      setText("guard-kpi-daily-budget", "n/a");
    }
  }, [config]);

  // Plugin-Zähler aus der schnellen Registry (/api/v1/plugins, ~30 ms).
  useEffect(() => {
    if (registry.state === "ok") {
      const plugins = registry.data;
      const enabled = plugins.filter((p) => p.enabled).length;
      setText("guard-kpi-plugins", `${enabled} / ${plugins.length}`);
      const tools = new Set<string>();
      plugins.forEach((p) => (p.tools ?? []).forEach((t) => { if (t?.name) tools.add(t.name); }));
      setText("guard-kpi-mcp-tools", `${tools.size} MCP Tools`);
      return;
    }
    if (registry.state === "error") {
      setText("guard-kpi-plugins", "n/a");
      setText("guard-kpi-mcp-tools", `Registry: ${registry.message}`);
    }
  }, [registry]);

  useEffect(() => {
    if (conc.state !== "ok") {
      if (conc.state === "error") {
        setText("concurrency-active-count", "n/a");
        setText("concurrency-available-count", "n/a");
        setText("concurrency-limit-display", "n/a");
        setText("guard-concurrency-badge", "—");
      }
      return;
    }
    const c = conc.data;
    const active = num(c.active_agents);
    const limit = num(c.max_concurrent_agents);
    const free = num(c.available_slots);
    setText("concurrency-active-count", String(active));
    setText("concurrency-available-count", String(free));
    setText("concurrency-limit-display", String(limit));
    setText("guard-concurrency-badge", String(active));
    const bar = document.getElementById("concurrency-active-bar");
    if (bar) {
      const pct = limit > 0 ? Math.min(100, (active / limit) * 100) : 0;
      bar.style.width = `${pct.toFixed(1)}%`;
    }
    const slider = document.getElementById("concurrency-slider") as HTMLInputElement | null;
    if (slider && limit > 0) {
      slider.value = String(Math.min(limit, Number(slider.max) || 16));
      setText("concurrency-slider-val", slider.value);
    }
  }, [conc]);

  // Capture-Zeilen ausblenden
  useEffect(() => {
    if (profilesHost) hideCapture(profilesHost, "data-archon-guard");
  }, [profilesHost, stats, profileQuery]);
  useEffect(() => {
    if (modelsHost) hideCapture(modelsHost, "data-archon-guard");
  }, [modelsHost, stats]);
  useEffect(() => {
    if (sessionsHost) hideCapture(sessionsHost, "data-archon-guard");
  }, [sessionsHost, stats, sessionQuery]);

  const profRows = useMemo(() => {
    if (stats.state !== "ok") return [];
    const q = profileQuery.trim().toLowerCase();
    const list = stats.data.profiles ?? [];
    return q ? list.filter((p) => (p.profile || "").toLowerCase().includes(q)) : list;
  }, [stats, profileQuery]);

  const modRows = useMemo(() => {
    if (stats.state !== "ok") return [];
    return stats.data.models ?? [];
  }, [stats]);

  const sesRows = useMemo(() => {
    if (stats.state !== "ok") return [];
    const q = sessionQuery.trim().toLowerCase();
    const list = stats.data.sessions ?? [];
    if (!q) return list;
    return list.filter((s) =>
      [s.session_id, s.profile, s.model].some((v) => (v || "").toLowerCase().includes(q)),
    );
  }, [stats, sessionQuery]);

  const stateRow = (cols: number, message: string, error = false) => (
    <tr data-archon-guard="state">
      <td colSpan={cols} className={`${EMPTY} ${error ? "text-rose-500" : ""}`}>
        {message}
      </td>
    </tr>
  );

  let profBody: ReactNode = null;
  if (stats.state === "loading") {
    profBody = stateRow(4, "Lade Telemetrie …");
  } else if (stats.state === "error") {
    profBody = stateRow(4, `Telemetrie nicht ladbar: ${stats.message}`, true);
  } else if (stats.state === "ok" && profRows.length === 0) {
    profBody = stateRow(
      4,
      profileQuery ? "Kein Profil passt zum Filter." : "Keine Nutzungsdaten im gewählten Zeitraum.",
    );
  } else if (stats.state === "ok") {
    profBody = profRows.map((p) => (
      <tr key={p.profile} data-archon-guard="profiles" className="hover:bg-[var(--secondary)]/40 transition">
        <td className="py-2.5 px-4 font-semibold text-[var(--foreground)]">{p.profile}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(p.total_calls)}</td>
        <td className="py-2.5 px-4 text-right font-mono font-bold text-[var(--foreground)]">{fmt(p.total_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono">${num(p.total_cost).toFixed(2)}</td>
      </tr>
    ));
  }

  let modBody: ReactNode = null;
  if (stats.state === "loading") {
    modBody = stateRow(4, "Lade Modelldaten …");
  } else if (stats.state === "error") {
    modBody = stateRow(4, "Modelldaten nicht ladbar.", true);
  } else if (stats.state === "ok" && modRows.length === 0) {
    modBody = stateRow(4, "Keine Modelldaten im gewählten Zeitraum.");
  } else if (stats.state === "ok") {
    modBody = modRows.map((m) => (
      <tr key={m.model} data-archon-guard="models" className="hover:bg-[var(--secondary)]/40 transition">
        <td className="py-2.5 px-4 font-semibold text-[var(--foreground)] truncate max-w-[220px]">{m.model}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(m.calls)}</td>
        <td className="py-2.5 px-4 text-right font-mono font-bold text-[var(--foreground)]">{fmt(m.total_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono">${num(m.cost).toFixed(2)}</td>
      </tr>
    ));
  }

  let sesBody: ReactNode = null;
  if (stats.state === "loading") {
    sesBody = stateRow(11, "Lade Sitzungen …");
  } else if (stats.state === "error") {
    sesBody = stateRow(11, `Sitzungen nicht ladbar: ${stats.message}`, true);
  } else if (stats.state === "ok" && sesRows.length === 0) {
    sesBody = stateRow(
      11,
      sessionQuery ? "Keine Sitzung passt zum Filter." : "Keine Sitzungen im gewählten Zeitraum.",
    );
  } else if (stats.state === "ok") {
    sesBody = sesRows.map((s, i) => (
      <tr
        key={`${s.session_id}-${s.model || ""}-${i}`}
        data-archon-guard="sessions"
        className="hover:bg-[var(--secondary)]/40 transition"
      >
        <td className="py-2.5 px-3 text-center text-[var(--muted-foreground)]">—</td>
        <td className="py-2.5 px-4 font-mono text-[11px] text-sky-500 whitespace-nowrap">{s.session_id}</td>
        <td className="py-2.5 px-4 font-semibold text-[var(--foreground)]">{s.profile || "—"}</td>
        <td className={`${CELL} truncate max-w-[200px]`}>{s.model || "—"}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(s.calls)}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(s.input_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(s.output_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono">{fmt(s.cache_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono font-bold text-[var(--foreground)]">{fmt(s.total_tokens)}</td>
        <td className="py-2.5 px-4 text-right font-mono">${num(s.cost).toFixed(4)}</td>
        <td className="py-2.5 px-4 text-right font-mono text-[11px] whitespace-nowrap">{s.last_seen || "—"}</td>
      </tr>
    ));
  }

  return (
    <>
      {profilesHost ? createPortal(<>{profBody}</>, profilesHost) : null}
      {modelsHost ? createPortal(<>{modBody}</>, modelsHost) : null}
      {sessionsHost ? createPortal(<>{sesBody}</>, sessionsHost) : null}
    </>
  );
}
