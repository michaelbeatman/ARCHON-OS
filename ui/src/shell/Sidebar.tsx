import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { goTo } from "@/lib/navigate";
import { Activity, Cpu, Moon, Palette, Puzzle, Search, Settings, SlidersHorizontal, Sun } from "lucide-react";
import { appHref, DASHBOARD, NAV_PILLARS, type NavItem, type NavPillar } from "../nav/navigation";
import { setModuleEnabled, useModuleStates } from "../lib/modules";
import { applySavedStudioOverrides } from "@/lib/applyStudioOverrides";
import { openDialog } from "@/lib/navigate";
import { startVisiblePolling } from "@/lib/polling";
import { syncLook } from "@/lib/lookSync";
import { useTheme } from "@/lib/theme";
import type { ArcxSurfaceItem } from "@/views/plugins/arcxTypes";
import { QuickSearch } from "./QuickSearch";
import { SidebarIdentityBar } from "./SidebarIdentityBar";

const CssLiveStudio = lazy(() => import("@/views/CssLiveStudio").then((m) => ({ default: m.CssLiveStudio })));


const COLLAPSE_KEY = "archon_sidebar_collapsed";
const HIDDEN_KEY = "archon_sidebar_hidden";
const WIRTSCHAFT_VISIBLE_KEY = "archon_sidebar_wirtschaft_visible_v3";
const MONO = "var(--ds-font-sans)";

/** Strg-, Cmd-, Umschalt- und Mittelklick überlässt der Link dem Browser. */
function opensNewTab(e: React.MouseEvent): boolean {
  return e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1;
}

function readSet(key: string, defaultValues: readonly string[] = []): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set(defaultValues);
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeSet(key: string, value: Set<string>) {
  try {
    window.localStorage.setItem(key, JSON.stringify([...value]));
  } catch {
    /* optional */
  }
}

/**
 * V3 (Optik-Paritaet zu /legacy): "Wirtschaft & ERP" ist standardmaessig
 * sichtbar und aufgeklappt. Einmal-Migration: entfernt "wirtschaft" aus
 * aelterem localStorage-Zustand (fruherer Default war versteckt); danach
 * gilt die Nutzerwahl wieder unveraendert. Flag wird im Hidden-Init gesetzt
 * (Hook-Reihenfolge: Collapsed-Init laeuft vorher im selben Render).
 */
function wirtschaftMigrationPending(): boolean {
  try {
    return !window.localStorage.getItem(WIRTSCHAFT_VISIBLE_KEY);
  } catch {
    return false;
  }
}

function markWirtschaftMigrationDone(): void {
  try {
    window.localStorage.setItem(WIRTSCHAFT_VISIBLE_KEY, "1");
  } catch {
    /* optional */
  }
}

const dotStyle = (color: string): React.CSSProperties => ({
  width: 6,
  height: 6,
  borderRadius: 999,
  background: color,
  flexShrink: 0,
  display: "inline-block",
});

/** Kleine Footer-Icons: mindestens 24px Zielgröße (WCAG 2.2 AA, 2.5.8) statt 23px. */
const iconBtn: React.CSSProperties = {
  width: 30,
  height: 30,
  padding: 0,
  borderRadius: 6,
  background: "transparent",
  border: 0,
  cursor: "pointer",
  color: "var(--foreground)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const OK = "#16a34a";
const WARN = "#f59e0b";
const BAD = "#dc2626";
const IDLE = "#a1a1aa";

const searchButton: React.CSSProperties = {
  width: "100%",
  height: 32,
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "0 8px",
  marginBottom: 6,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--muted-foreground)",
  fontSize: "var(--fs-sm)",
  fontFamily: MONO,
  cursor: "pointer",
};

const statusRow: React.CSSProperties = {
  width: "100%",
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "5px 6px",
  border: 0,
  borderRadius: 6,
  background: "transparent",
  color: "var(--foreground)",
  fontSize: "var(--fs-xs)",
  textAlign: "left",
  cursor: "pointer",
};

const statusValue: React.CSSProperties = { color: "var(--muted-foreground)", whiteSpace: "nowrap" };

const withV = (version?: string) => (version ? (version.startsWith("v") ? version : `v${version}`) : "—");

const footerLink: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  padding: "2px 0",
  fontSize: "var(--fs-xs)",
  fontFamily: MONO,
  color: "var(--muted-foreground)",
  background: "transparent",
  border: 0,
  cursor: "pointer",
};

interface SidebarProps {
  activePath: string;
  onNavigate: (path: string) => void;
}

/**
 * Sidebar — PIXEL-ABGLEICH gegen die klassische UI (static/index.html).
 * Gemessene Referenz (1600x1000):
 *   Breite 240px · Logo-Header 80px · Rahmen rechts 1px #e4e4e7
 *   Nav-Padding 8.75px 7px 2px
 *   Saeulen-Titel 9.5px JetBrains Mono / 700 / ls .475px / uppercase / .8 / #a1a1aa
 *   Eintrag 30px · padding 1px 7px · gap 8.75px · radius 6px · mb 1px
 *   Titel 11.662px / 600 / 14px / #09090b · Untertitel 9.5px mono / 11.875px / #a1a1aa
 *   Icon 14px / stroke 2 / #000
 *   Aktiv: bg #EEF2FF · #ef233c · Rahmen 1px #C7D2FE · Gewicht 600
 */
export function Sidebar({ activePath, onNavigate }: SidebarProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    const set = readSet(COLLAPSE_KEY);
    if (wirtschaftMigrationPending()) set.delete("wirtschaft");
    return set;
  });
  const [hidden, setHidden] = useState<Set<string>>(() => {
    const set = readSet(HIDDEN_KEY);
    if (wirtschaftMigrationPending()) {
      set.delete("wirtschaft");
      markWirtschaftMigrationDone();
    }
    return set;
  });
  const moduleStates = useModuleStates();
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [arcxSurfaces, setArcxSurfaces] = useState<ArcxSurfaceItem[]>([]);
  const [showSections, setShowSections] = useState(false);
  const [activeAgents, setActiveAgents] = useState<Array<{ id: string; status: string }>>([]);
  const [showStudio, setShowStudio] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [health, setHealth] = useState<{ archon?: string; core?: string; local?: boolean; dsgvo?: boolean; zeroEgress?: boolean }>({});
  const [healthStatus, setHealthStatus] = useState<"idle" | "ok" | "error">("idle");
  const [killswitch, setKillswitch] = useState<string | null>(null);
  const [versions, setVersions] = useState<{ archon?: string; core?: string; archonUpdate?: boolean; coreUpdate?: boolean }>({});
  const { resolvedTheme, toggleTheme: toggleProviderTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  const refreshActiveAgents = useCallback(async () => {
    try {
      const r = await fetch("/api/v1/gateway/list", { headers: { Accept: "application/json" } });
      if (!r.ok) return;
      const d = await r.json();
      const list = Array.isArray(d?.profiles) ? d.profiles : [];
      setActiveAgents(
        list
          .filter((p: { id?: string; status?: string }) => p && p.id && p.status === "running")
          .map((p: { id: string; status: string }) => ({ id: String(p.id), status: String(p.status) })),
      );
    } catch {
      /* optional */
    }
  }, []);

  useEffect(() => {
    void refreshActiveAgents();
    const stop = startVisiblePolling(() => void refreshActiveAgents(), 60_000);
    const onGatewayUpdated = () => void refreshActiveAgents();
    window.addEventListener("archon:gateway-updated", onGatewayUpdated);
    return () => {
      stop();
      window.removeEventListener("archon:gateway-updated", onGatewayUpdated);
    };
  }, [refreshActiveAgents]);

  const updateReady = versions.archonUpdate === true || versions.coreUpdate === true;
  const statusTone = killswitch || healthStatus === "error" ? BAD : healthStatus === "idle" ? IDLE : updateReady ? WARN : OK;
  const statusLabel = killswitch
    ? "Notstopp aktiv"
    : healthStatus === "error"
      ? "Server antwortet nicht"
      : healthStatus === "idle"
        ? "Wird geprüft"
        : updateReady
          ? "Update verfügbar"
          : "Alles läuft";

  const openUpdates = () => {
    try {
      window.sessionStorage.setItem("archon:settings-intent-tab", "update");
    } catch {
      /* sessionStorage optional */
    }
    goTo("/app/settings");
  };

  const toggleTheme = () => toggleProviderTheme();

  const refreshHealth = () => {
    setHealthStatus("idle");
    fetch("/api/system/health", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        setHealth((prev) => ({
          ...prev,
          archon: typeof d.version === "string" ? d.version : undefined,
          core: typeof d.core_version === "string" ? d.core_version : undefined,
          local: d.local_llm === true || d.llm_local === true,
          dsgvo: d.dsgvo === true,
        }));
        setKillswitch(typeof d.killswitch === "string" && d.killswitch ? d.killswitch : null);
        setHealthStatus("ok");
      })
      .catch(() => setHealthStatus("error"));
    fetch("/api/llm-providers/privacy-status", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (p && typeof p === "object") {
          const ze = Boolean((p as { config?: { zero_egress_strict?: boolean } }).config?.zero_egress_strict);
          setHealth((prev) => ({ ...prev, zeroEgress: ze }));
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    const onPrivUpdated = () => refreshHealth();
    window.addEventListener("archon:privacy-updated", onPrivUpdated);
    return () => window.removeEventListener("archon:privacy-updated", onPrivUpdated);
  }, []);

  // V1: echte Versionswerte wie in /legacy (Archon + Hermes-Core aus den
  // Update-Check-Endpunkten statt hartcodierter Fallbacks).
  useEffect(() => {
    const ctl = new AbortController();
    const to = window.setTimeout(() => ctl.abort(), 10000);
    void (async () => {
      try {
        const [aRes, cRes] = await Promise.allSettled([
          fetch("/api/v1/system/update/check?local_only=true", { headers: { Accept: "application/json" }, signal: ctl.signal }),
          fetch("/api/v1/hermes/update/check", { headers: { Accept: "application/json" }, signal: ctl.signal }),
        ]);
        const next: { archon?: string; core?: string; archonUpdate?: boolean; coreUpdate?: boolean } = {};
        if (aRes.status === "fulfilled" && aRes.value.ok) {
          const d = (await aRes.value.json().catch(() => ({}))) as { version?: unknown; update_available?: unknown };
          if (typeof d.version === "string" && d.version) next.archon = d.version;
          next.archonUpdate = d.update_available === true;
        }
        if (cRes.status === "fulfilled" && cRes.value.ok) {
          const d = (await cRes.value.json().catch(() => ({}))) as { installed_version?: unknown; update_available?: unknown };
          if (typeof d.installed_version === "string" && d.installed_version) next.core = d.installed_version;
          next.coreUpdate = d.update_available === true;
        }
        if (Object.keys(next).length) setVersions(next);
      } catch {
        /* Anzeige bleibt bei "—" */
      } finally {
        window.clearTimeout(to);
      }
    })();
    return () => {
      window.clearTimeout(to);
      ctl.abort();
    };
  }, []);

  // Alt+S öffnet das native CSS-Live-Studio (Paket 6b: keine Classic-Skripte mehr).
  const studioOeffnen = useCallback(() => {
    setShowStudio((v) => !v);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === "s" || e.key === "S" || e.code === "KeyS")) {
        e.preventDefault();
        studioOeffnen();
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studioOeffnen]);

  useEffect(() => {
    refreshHealth();
    void applySavedStudioOverrides();
    void syncLook();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const loadSurfaces = () => {
      fetch("/api/arcx/surfaces", { headers: { Accept: "application/json" } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && Array.isArray(d.surfaces)) setArcxSurfaces(d.surfaces as ArcxSurfaceItem[]);
        })
        .catch(() => {
          /* optional */
        });
    };
    loadSurfaces();
    window.addEventListener("archon:aex-updated", loadSurfaces);
    return () => window.removeEventListener("archon:aex-updated", loadSurfaces);
  }, []);

  useEffect(() => writeSet(COLLAPSE_KEY, collapsed), [collapsed]);
  useEffect(() => writeSet(HIDDEN_KEY, hidden), [hidden]);

  const hiddenNativeRoutes = useMemo(() => {
    const off = new Set<string>();
    for (const s of arcxSurfaces) {
      if (s.embed_mode === "native_route" && s.route && !s.active) {
        off.add(s.route);
      }
    }
    return off;
  }, [arcxSurfaces]);

  const customSidebarSurfaces = useMemo(
    () => arcxSurfaces.filter((s) => s.active && s.slot === "sidebar" && s.embed_mode === "iframe_sandbox"),
    [arcxSurfaces],
  );

  // Säulen mit Modul hängen allein am Modulschalter, alle anderen an der Browser-Auswahl.
  const isPillarVisible = useCallback(
    (p: NavPillar) => (p.moduleId ? moduleStates?.get(p.moduleId) === true : !hidden.has(p.id)),
    [hidden, moduleStates],
  );

  const togglePillar = (p: NavPillar) => {
    setSectionError(null);
    if (p.moduleId) {
      setModuleEnabled(p.moduleId, !isPillarVisible(p)).catch((err: unknown) =>
        setSectionError(
          `„${p.title}" konnte nicht umgeschaltet werden: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
      return;
    }
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(p.id)) next.delete(p.id);
      else next.add(p.id);
      return next;
    });
  };

  const pillars = useMemo(() => {
    const base = NAV_PILLARS.filter(isPillarVisible).map((p) => ({
      ...p,
      items: p.items.filter((item) => !hiddenNativeRoutes.has(item.path)),
    }));
    if (customSidebarSurfaces.length > 0) {
      base.push({
        id: "arcx_extensions",
        title: "ERWEITERUNGEN (ARCX)",
        items: customSidebarSurfaces.map((s) => ({
          id: `ext-${s.id}`,
          title: s.label || s.name,
          subtitle: s.subtitle || "ARCX Surface",
          path: s.route || `/ext/${s.id}`,
          icon: Puzzle,
        })),
      });
    }
    return base;
  }, [isPillarVisible, hiddenNativeRoutes, customSidebarSurfaces]);

  const toggleCollapse = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const renderItem = (item: NavItem) => {
    const active = activePath === item.path;
    const Icon = item.icon;
    return (
      <div
        key={item.id}
        className="group relative flex items-center"
        style={{ marginBottom: 2 }}
      >
        <a
          id={`nav-${item.id}`}
          href={appHref(item.path)}
          onClick={(e) => {
            if (opensNewTab(e)) return;
            e.preventDefault();
            onNavigate(item.path);
          }}
          title={`${item.subtitle} (Strg+Klick oder ↗: neuer Tab, Umschalt+Klick: neues Fenster)`}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "2px 24px 2px 8px",
            borderRadius: 6,
            border: active ? "2px solid var(--nav-active-line)" : "1px solid transparent",
            background: active ? "var(--nav-active-bg)" : "transparent",
            boxShadow: active
              ? "0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)"
              : "none",
            color: "var(--nav-link)",
            textAlign: "left",
            textDecoration: "none",
            cursor: "pointer",
            transition: "background-color 150ms, color 150ms",
          }}
          onMouseEnter={(e) => {
            if (!active) e.currentTarget.style.background = "var(--nav-hover)";
          }}
          onMouseLeave={(e) => {
            if (!active) e.currentTarget.style.background = "transparent";
          }}
        >
          <Icon size={16} strokeWidth={2} style={{ flexShrink: 0, color: "var(--nav-icon)" }} />
          <span style={{ minWidth: 0, flex: 1 }}>
            <span
              style={{
                display: "block",
                fontSize: "var(--fs-sm)",
                fontWeight: 600,
                lineHeight: "17px",
                color: "var(--nav-text)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {item.title}
            </span>
            <span
              style={{
                display: "block",
                fontSize: "var(--fs-xs)",
                fontFamily:
                  "var(--ds-font-sans)",
                lineHeight: "16px",
                color: "var(--muted-foreground)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {item.subtitle}
            </span>
          </span>
        </a>
        <a
          href={appHref(item.path)}
          target="_blank"
          rel="noopener noreferrer"
          title={`${item.title} in neuem Tab / Fenster öffnen`}
          aria-label={`${item.title} in neuem Tab öffnen`}
          className="absolute right-1.5 rounded px-1 py-0.5 text-xs font-bold text-zinc-400 opacity-0 transition hover:bg-zinc-200 hover:text-zinc-900 group-hover:opacity-100"
          style={{ textDecoration: "none" }}
        >
          ↗
        </a>
      </div>
    );
  };

  return (
    <aside
      style={{
        width: 240,
        minWidth: 240,
        maxWidth: 240,
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        background: "var(--nav-bg)",
        flexShrink: 0,
      }}
    >
      <a
        href={appHref(DASHBOARD.path)}
        onClick={(e) => {
          if (opensNewTab(e)) return;
          e.preventDefault();
          onNavigate(DASHBOARD.path);
        }}
        title="Dashboard / Mission Control"
        style={{
          boxSizing: "border-box",
          height: "var(--ds-header-height, 80px)",
          minHeight: "var(--ds-header-height, 80px)",
          maxHeight: "var(--ds-header-height, 80px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
          overflow: "hidden",
        }}
      >
        <img
          id="sidebar-logo-img"
          src={dark ? "/static/archon_os_logo_dark.png" : "/static/archon_os_logo.png?v=2026120401"}
          alt="Archon OS"
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </a>

      <nav
        aria-label="Hauptnavigation"
        className="archon-scroll"
        style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "8.75px 8px 2px" }}
      >
        {pillars.map((pillar, idx) => {
          const open = !collapsed.has(pillar.id);
          return (
            <Fragment key={pillar.id}>
              <button
                type="button"
                onClick={() => toggleCollapse(pillar.id)}
                aria-expanded={open}
                title={open ? "Sektion einklappen" : "Sektion ausklappen"}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "2px 8px",
                  marginTop: idx > 0 ? 2 : 0,
                  marginBottom: 2,
                  background: "transparent",
                  border: 0,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    fontSize: "var(--fs-xs)",
                    lineHeight: "9px",
                    color: "var(--muted-foreground)",
                    transform: open ? "rotate(0deg)" : "rotate(-90deg)",
                    transition: "transform 120ms",
                    display: "inline-block",
                    width: 8,
                  }}
                >
                  ▼
                </span>
                <span
                  style={{
                    fontSize: "var(--fs-xs)",
                    fontFamily: MONO,
                    fontWeight: 700,
                    letterSpacing: "0",
                    whiteSpace: "nowrap",
                    color: "var(--muted-foreground)",
                    userSelect: "none",
                  }}
                >
                  {pillar.title}
                </span>
                {pillar.badge && (
                  <span
                    title="Diese Sektion befindet sich noch im Aufbau (Alpha / Post-1.0)"
                    style={{
                      marginLeft: 4,
                      padding: "1.5px 5px",
                      borderRadius: 4,
                      fontSize: "var(--fs-xs)",
                      fontFamily: MONO,
                      fontWeight: 700,
                      letterSpacing: "0.4px",
                      textTransform: "uppercase",
                      background: "#dc2626",
                      color: "#ffffff",
                      lineHeight: 1.1,
                      userSelect: "none",
                    }}
                  >
                    {pillar.badge}
                  </span>
                )}
              </button>
              {open && pillar.items.map(renderItem)}
            </Fragment>
          );
        })}
      </nav>

      <div id="archon-sidebar-footer" style={{ padding: "6px 8px 4px", marginTop: "auto" }}>
        <button type="button" id="btn-sidebar-search" onClick={() => setShowSearch(true)} title="Schnellsuche (Strg+K)" style={searchButton}>
          <Search size={14} />
          <span style={{ flex: 1, textAlign: "left" }}>Suchen</span>
          <kbd style={{ fontFamily: MONO, fontSize: "var(--fs-xs)", border: "1px solid var(--border)", borderRadius: 5, padding: "0 5px", background: "var(--card)" }}>Strg K</kbd>
        </button>

        {killswitch ? (
          <div
            id="sidebar-killswitch-alert"
            style={{
              padding: 8,
              borderRadius: 12,
              border: "1px solid rgba(244,63,94,0.5)",
              background: "rgba(76,5,25,0.4)",
              color: "#fda4af",
              marginBottom: 4,
              userSelect: "none",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "var(--fs-xs)", fontWeight: 700, color: "#fb7185", minWidth: 0 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: "#f43f5e", flexShrink: 0 }} />
                <span style={{ fontFamily: MONO, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  KILL-SWITCH AKTIV
                </span>
              </div>
              <button
                type="button"
                onClick={() => goTo("/app/settings")}
                style={{ padding: "2px 8px", borderRadius: 4, background: "#e11d48", color: "#fff", fontFamily: MONO, fontSize: "var(--fs-xs)", fontWeight: 700, border: 0, cursor: "pointer", flexShrink: 0 }}
              >
                Prüfen
              </button>
            </div>
            <div style={{ fontSize: "var(--fs-xs)", color: "rgba(253,164,175,0.8)", fontFamily: MONO, marginTop: 2 }}>
              {killswitch}
            </div>
          </div>
        ) : null}

        <SidebarIdentityBar
          onOpenSettings={() => goTo("/app/settings")}
          statusTone={statusTone}
          statusText={`${statusLabel} · ${withV(versions.archon ?? health.archon)}`}
        >
          <button type="button" id="btn-sidebar-sync" onClick={refreshHealth} title="Zustand neu abfragen" style={statusRow}>
            <span id="health-status-dot" style={dotStyle(healthStatus === "ok" ? OK : healthStatus === "error" ? BAD : IDLE)} />
            <span style={{ flex: 1 }}>Verbindung zum Server</span>
            <span style={statusValue}>{healthStatus === "ok" ? "steht" : healthStatus === "error" ? "gestört" : "wird geprüft"}</span>
          </button>
          <button type="button" id="status-badge-local-llm" onClick={() => openDialog("openPrivacySettingsModal")} title="Datenschutz und lokales Modell öffnen" style={statusRow}>
            <span id="dot-local-llm" style={dotStyle(health.local ? OK : IDLE)} />
            <span style={{ flex: 1 }}>Lokales Modell</span>
            <span style={statusValue}>{health.local ? "erreichbar" : "nicht erreichbar"}</span>
          </button>
          <button
            type="button"
            id="status-badge-dsgvo"
            onClick={() => openDialog("openPrivacySettingsModal")}
            title={health.zeroEgress ? "Zero-Egress ist aktiv: Anbieter in der Cloud sind gesperrt" : "Datenschutz und lokales Modell öffnen"}
            style={statusRow}
          >
            <span id="dot-dsgvo" style={dotStyle(health.zeroEgress ? WARN : health.dsgvo ? OK : IDLE)} />
            <span style={{ flex: 1 }}>{health.zeroEgress ? "Zero-Egress" : "DSGVO-Schutz"}</span>
            <span style={statusValue}>{health.zeroEgress || health.dsgvo ? "an" : "aus"}</span>
          </button>
          <button type="button" id="sidebar-archon-version-row" onClick={() => openUpdates()} title="Archon OS Update-Status" style={statusRow}>
            <span id="dot-archon-update" style={dotStyle(versions.archonUpdate ? WARN : versions.archon ? OK : IDLE)} />
            <span style={{ flex: 1 }}>Archon</span>
            <span id="sidebar-archon-version-text" style={statusValue}>{withV(versions.archon)}{versions.archonUpdate ? " · Update da" : ""}</span>
          </button>
          <button type="button" id="status-badge-update" onClick={() => openUpdates()} title="Hermes Core-Update einsehen" style={statusRow}>
            <span id="dot-update" style={dotStyle(versions.coreUpdate ? WARN : versions.core ? OK : IDLE)} />
            <span id="label-update-text" style={{ flex: 1 }}>Hermes Core</span>
            <span id="label-update-version" style={statusValue}>{withV(versions.core)}{versions.coreUpdate ? " · Update da" : ""}</span>
          </button>
        </SidebarIdentityBar>

        {/* Icon-Leiste: Palette, Gateway, Settings, Hermes [H], Theme */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, paddingTop: 2 }}>
          <button
            type="button"
            id="btn-sidebar-active-agents"
            onClick={() => openDialog("openGatewayManagerModal")}
            title={`Gateway-Manager öffnen (${activeAgents.length} aktive Agenten)`}
            aria-label={`Gateway-Manager öffnen (${activeAgents.length} aktive Agenten)`}
            style={{ ...iconBtn, position: "relative" }}
          >
            <Activity size={14} aria-hidden />
            {activeAgents.length > 0 && (
              <span
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: 1,
                  right: 1,
                  minWidth: 12,
                  height: 12,
                  padding: "0 3px",
                  borderRadius: 999,
                  background: "#10b981",
                  color: "#ffffff",
                  fontSize: "var(--fs-xs)",
                  fontFamily: MONO,
                  fontWeight: 700,
                  lineHeight: "12px",
                  textAlign: "center",
                }}
              >
                {activeAgents.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.open(`http://${window.location.hostname || "localhost"}:20128`, "_blank", "noopener,noreferrer")}
            title="LLM Gateway (OmniRoute - Port 20128)"
            aria-label="LLM Gateway (OmniRoute, Port 20128) öffnen"
            style={iconBtn}
          >
            <Cpu size={14} aria-hidden />
          </button>
          <button
            type="button"
            id="btn-sidebar-settings"
            onClick={() => goTo("/app/settings")}
            title="Systemsteuerung & Einstellungen"
            aria-label="Systemsteuerung & Einstellungen öffnen"
            style={iconBtn}
          >
            <Settings size={14} aria-hidden />
          </button>
          <button
            type="button"
            id="btn-sidebar-css-studio"
            onClick={() => void studioOeffnen()}
            title="CSS-Live-Studio (Alt+S)"
            aria-label="CSS-Live-Studio öffnen (Alt+S)"
            style={iconBtn}
          >
            <Palette size={14} aria-hidden />
          </button>
          <button
            type="button"
            id="btn-sidebar-brain-studio"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBrainThemeStudioModal" } }))
            }
            title="Visual Studio (Galaxy & Quartz)"
            aria-label="Visual Studio (Galaxy & Quartz) öffnen"
            style={iconBtn}
          >
            <SlidersHorizontal size={14} aria-hidden />
          </button>
          <button
            type="button"
            id="btn-sidebar-theme"
            onClick={toggleTheme}
            title="Theme wechseln"
            aria-label={dark ? "Zum hellen Theme wechseln" : "Zum dunklen Theme wechseln"}
            style={iconBtn}
          >
            {dark ? <Moon size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
          </button>
        </div>

        {/* Rechtliches + Sektionen */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 11, paddingTop: 0, fontSize: "var(--fs-xs)", lineHeight: 1, color: "var(--muted-foreground)" }}>
          <a href="/api/legal/impressum" target="_blank" rel="noopener" className="hover:text-[var(--foreground)] transition" style={{ color: "inherit" }}>
            Impressum
          </a>
          <span>·</span>
          <a href="/api/legal/datenschutz" target="_blank" rel="noopener" className="hover:text-[var(--foreground)] transition" style={{ color: "inherit" }}>
            Datenschutz
          </a>
          <span>·</span>
          <button type="button" id="btn-sidebar-sections" onClick={() => setShowSections(true)} style={{ ...footerLink, fontSize: "var(--fs-xs)", padding: 0, lineHeight: 1 }} title="Sektionen ein-/ausblenden">
            Sektionen
          </button>
        </div>
      </div>

      {showSections ? (
        <div
          onClick={() => setShowSections(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 420, maxWidth: "90vw", maxHeight: "80vh", overflow: "auto", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 40px rgba(0,0,0,0.2)", padding: 16 }}
          >
            <div style={{ fontSize: "var(--fs-md)", fontWeight: 600, marginBottom: 4 }}>Sektionen ein-/ausblenden</div>
            <div style={{ fontSize: "var(--fs-xs)", fontFamily: MONO, color: "var(--muted-foreground)", marginBottom: 12 }}>
              Das Grundsystem bleibt vollständig. Ausgeblendete Sektionen verschwinden nur aus der Navigation. „Wirtschaft &amp; ERP" ruht dann ganz, die Daten bleiben erhalten.
            </div>
            {NAV_PILLARS.map((p) => (
              <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", fontSize: "var(--fs-xs)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={isPillarVisible(p)}
                  onChange={() => togglePillar(p)}
                />
                <span style={{ flex: 1 }}>{p.title}</span>
                <span style={{ fontSize: "var(--fs-xs)", fontFamily: MONO, color: "var(--muted-foreground)" }}>{p.items.length} Punkte</span>
              </label>
            ))}
            {sectionError ? (
              <div role="alert" style={{ fontSize: "var(--fs-xs)", color: "#ef233c", marginTop: 8 }}>{sectionError}</div>
            ) : null}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" onClick={() => setShowSections(false)} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--secondary)", color: "inherit", fontSize: "var(--fs-xs)", cursor: "pointer" }}>
                Schließen
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showStudio ? (
        <Suspense fallback={null}>
          <CssLiveStudio onClose={() => setShowStudio(false)} />
        </Suspense>
      ) : null}

      {showSearch ? <QuickSearch onClose={() => setShowSearch(false)} onOpenSettings={() => goTo("/app/settings")} /> : null}
    </aside>
  );
}
