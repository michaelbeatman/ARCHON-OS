import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Cpu, Moon, Palette, Settings, SlidersHorizontal, Sun, X } from "lucide-react";
import { DASHBOARD, NAV_PILLARS, type NavItem } from "../nav/navigation";
import { applySavedStudioOverrides } from "@/lib/applyStudioOverrides";
import { useTheme } from "@/lib/theme";
import { SidebarIdentityBar } from "./SidebarIdentityBar";

const CssLiveStudio = lazy(() => import("@/views/CssLiveStudio").then((m) => ({ default: m.CssLiveStudio })));

const SystemSettingsModal = lazy(() =>
  import("@/views/settings/SystemSettingsModal").then((m) => ({
    default: m.SystemSettingsModal,
  })),
);

const COLLAPSE_KEY = "archon_sidebar_collapsed";
const HIDDEN_KEY = "archon_sidebar_hidden";
const WIRTSCHAFT_VISIBLE_KEY = "archon_sidebar_wirtschaft_visible_v3";
const MONO =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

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

const iconBtn: React.CSSProperties = {
  width: 23,
  height: 23,
  padding: 0,
  borderRadius: 4,
  background: "transparent",
  border: 0,
  cursor: "pointer",
  color: "var(--foreground)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

const footerLink: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  padding: "2px 0",
  fontSize: 10,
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
 *   Saeulen-Titel 9.5px JetBrains Mono / 700 / ls .475px / uppercase / .8 / #94a3b8
 *   Eintrag 30px · padding 1px 7px · gap 8.75px · radius 6px · mb 1px
 *   Titel 11.662px / 600 / 14px / #09090b · Untertitel 9.5px mono / 11.875px / #94a3b8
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
  const [disabledModules, setDisabledModules] = useState<Set<string>>(() => new Set());
  const [showSections, setShowSections] = useState(false);
  const [showActiveAgents, setShowActiveAgents] = useState(false);
  const [activeAgents, setActiveAgents] = useState<Array<{ id: string; status: string }>>([]);
  const [agentsBusy, setAgentsBusy] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showStudio, setShowStudio] = useState(false);
  const [health, setHealth] = useState<{ archon?: string; core?: string; local?: boolean; dsgvo?: boolean }>({});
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
      setAgentsError(null);
    } catch {
      /* optional */
    }
  }, []);

  useEffect(() => {
    void refreshActiveAgents();
    const iv = window.setInterval(() => {
      if (!document.hidden) void refreshActiveAgents();
    }, 60000);
    return () => window.clearInterval(iv);
  }, [refreshActiveAgents]);

  const stopAgentGateway = async (profileId: string) => {
    setAgentsBusy(true);
    setAgentsError(null);
    try {
      const r = await fetch("/api/v1/gateway/stop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: profileId }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.detail || `HTTP ${r.status}`);
      }
      await refreshActiveAgents();
    } catch (e) {
      setAgentsError(e instanceof Error ? e.message : "Stop fehlgeschlagen");
    } finally {
      setAgentsBusy(false);
    }
  };

  const stopAllAgentGateways = async () => {
    setAgentsBusy(true);
    setAgentsError(null);
    try {
      const r = await fetch("/api/v1/gateway/stop-all", { method: "POST" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.detail || `HTTP ${r.status}`);
      }
      await refreshActiveAgents();
    } catch (e) {
      setAgentsError(e instanceof Error ? e.message : "Stop-All fehlgeschlagen");
    } finally {
      setAgentsBusy(false);
    }
  };

  const toggleTheme = () => toggleProviderTheme();

  const refreshHealth = () => {
    setHealthStatus("idle");
    fetch("/api/system/health", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        setHealth({
          archon: typeof d.version === "string" ? d.version : undefined,
          core: typeof d.core_version === "string" ? d.core_version : undefined,
          local: d.local_llm === true || d.llm_local === true,
          dsgvo: d.dsgvo === true,
        });
        setKillswitch(typeof d.killswitch === "string" && d.killswitch ? d.killswitch : null);
        setHealthStatus("ok");
      })
      .catch(() => setHealthStatus("error"));
  };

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
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [studioOeffnen]);

  useEffect(() => {
    refreshHealth();
    void applySavedStudioOverrides();
    fetch("/api/v1/modules", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = Array.isArray(d?.modules) ? d.modules : [];
        const off = new Set<string>();
        for (const m of list) {
          if (m && typeof m.id === "string" && m.enabled === false) off.add(m.id);
        }
        setDisabledModules(off);
      })
      .catch(() => {
        /* optional */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => writeSet(COLLAPSE_KEY, collapsed), [collapsed]);
  useEffect(() => writeSet(HIDDEN_KEY, hidden), [hidden]);

  const pillars = useMemo(
    () =>
      NAV_PILLARS.filter(
        (p) => !hidden.has(p.id) && (!p.moduleId || !disabledModules.has(p.moduleId)),
      ),
    [hidden, disabledModules],
  );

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
      <button
        key={item.id}
        id={`nav-${item.id}`}
        type="button"
        onClick={() => onNavigate(item.path)}
        title={item.subtitle}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "2px 8px",
          marginBottom: 2,
          borderRadius: 6,
          border: active ? "2px solid #000000" : "1px solid transparent",
          background: active ? "rgba(255,255,255,0.65)" : "transparent",
          boxShadow: active
            ? "0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -2px rgba(0,0,0,0.1)"
            : "none",
          color: "#0f172a",
          textAlign: "left",
          cursor: "pointer",
          transition: "background-color 150ms, color 150ms",
        }}
        onMouseEnter={(e) => {
          if (!active) e.currentTarget.style.background = "#f4f4f5";
        }}
        onMouseLeave={(e) => {
          if (!active) e.currentTarget.style.background = "transparent";
        }}
      >
        <Icon size={16} strokeWidth={2} style={{ flexShrink: 0, color: "#000" }} />
        <span style={{ minWidth: 0, flex: 1 }}>
          <span
            style={{
              display: "block",
              fontSize: "11.662px",
              fontWeight: 600,
              lineHeight: "14px",
              color: "#09090b",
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
              fontSize: "9.5px",
              fontFamily:
                '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              lineHeight: "11.875px",
              color: "#94a3b8",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {item.subtitle}
          </span>
        </span>
      </button>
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
        background: "#ffffff",
        borderRight: "1px solid #e4e4e7",
        flexShrink: 0,
      }}
    >
      <div
        onClick={() => onNavigate(DASHBOARD.path)}
        title="Dashboard / Mission Control"
        style={{
          boxSizing: "border-box",
          height: "var(--ds-header-height, 80px)",
          minHeight: "var(--ds-header-height, 80px)",
          maxHeight: "var(--ds-header-height, 80px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderBottom: "1px solid var(--ds-border, #e4e4e7)",
          cursor: "pointer",
          overflow: "hidden",
        }}
      >
        <img
          id="sidebar-logo-img"
          src="/static/archon_os_logo.png?v=2026120401"
          alt="Archon OS"
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>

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
                  gap: 4,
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
                    fontSize: 8,
                    lineHeight: "9px",
                    color: "#94a3b8",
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
                    fontSize: "9.5px",
                    fontFamily: MONO,
                    fontWeight: 700,
                    letterSpacing: "0.475px",
                    textTransform: "uppercase",
                    color: "#94a3b8",
                    opacity: 0.8,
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
                      fontSize: "8px",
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

        <button
          type="button"
          onClick={() => setShowSections(true)}
          style={{
            marginTop: 8,
            marginLeft: 7,
            padding: 0,
            background: "transparent",
            border: 0,
            cursor: "pointer",
            fontSize: 9.5,
            fontFamily: MONO,
            color: "#94a3b8",
            textDecoration: "underline",
          }}
        >
          Sektionen ein-/ausblenden
        </button>
      </nav>

      {/* Footer 1:1 nach Original: Kill-Switch-Pill, Statuszeile, Update-LEDs,
          Icon-Leiste (Palette/Gateway/Settings/Hermes/Theme), Rechtliches */}
      <div
        id="archon-sidebar-footer"
        style={{ padding: "3.5px 8.75px", borderTop: "1px solid #d4d4d8", marginTop: "auto" }}
      >
        {/* Firma / Mandant & Benutzer / Rolle 1:1 wie im Original */}
        <SidebarIdentityBar onOpenSettings={() => setShowSettings(true)} />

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
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "#fb7185", minWidth: 0 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: "#f43f5e", flexShrink: 0 }} />
                <span style={{ fontFamily: MONO, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  KILL-SWITCH AKTIV
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowSettings(true)}
                style={{ padding: "2px 8px", borderRadius: 4, background: "#e11d48", color: "#fff", fontFamily: MONO, fontSize: 10, fontWeight: 700, border: 0, cursor: "pointer", flexShrink: 0 }}
              >
                Prüfen
              </button>
            </div>
            <div style={{ fontSize: 9.5, color: "rgba(253,164,175,0.8)", fontFamily: MONO, marginTop: 2 }}>
              {killswitch}
            </div>
          </div>
        ) : null}

        {/* Mini-Statusleiste: Sync, Lokal, DSGVO */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px", marginBottom: 3, fontSize: 10, fontFamily: MONO, color: "var(--muted-foreground)" }}>
          <button type="button" id="btn-sidebar-sync" onClick={refreshHealth} title="Live-Status synchronisieren & Telemetrie" style={footerLink}>
            <span id="health-status-dot" style={dotStyle(healthStatus === "ok" ? "#22c55e" : healthStatus === "error" ? "#ef4444" : "#a1a1aa")} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            id="status-badge-local-llm"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPrivacySettingsModal" } }))
            }
            title="Datenschutz & Lokales LLM (OmniRoute) öffnen"
            style={footerLink}
          >
            <span id="dot-local-llm" style={dotStyle(health.local ? "#22c55e" : "#a1a1aa")} />
            <span>Lokal</span>
          </button>
          <button
            type="button"
            id="status-badge-dsgvo"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPrivacySettingsModal" } }))
            }
            title="Datenschutz & Lokales LLM (OmniRoute) öffnen"
            style={footerLink}
          >
            <span id="dot-dsgvo" style={dotStyle(health.dsgvo ? "#22c55e" : "#a1a1aa")} />
            <span>DSGVO</span>
          </button>
        </div>

        {/* Update-LEDs: Archon & Core mit Versionsnummer */}
        <div id="sidebar-update-leds-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 4px", marginBottom: 3, fontSize: 10, fontFamily: MONO, color: "var(--muted-foreground)" }}>
          <button
            type="button"
            id="sidebar-archon-version-row"
            onClick={() => setShowSettings(true)}
            title="Archon OS Update-Status"
            style={{ ...footerLink, minWidth: 0 }}
          >
            <span id="dot-archon-update" style={dotStyle(versions.archonUpdate ? "#f43f5e" : versions.archon ? "#22c55e" : "#a1a1aa")} />
            <span>Archon</span>
            <span id="sidebar-archon-version-text" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#e11d48", fontWeight: 600 }}>
              {versions.archon ? (versions.archon.startsWith("v") ? versions.archon : `v${versions.archon}`) : "—"}
            </span>
          </button>
          <button
            type="button"
            id="status-badge-update"
            onClick={() => {
              // V6: Wie die Archon-Version — Settings direkt im UPDATE-Tab öffnen
              // (statt des toten Hermes-Dashboards auf Port 9119).
              try {
                window.sessionStorage.setItem("archon:settings-intent-tab", "update");
              } catch {
                /* sessionStorage optional */
              }
              setShowSettings(true);
            }}
            title="Hermes Core-Update einsehen"
            style={{ ...footerLink, minWidth: 0 }}
          >
            <span id="dot-update" style={dotStyle(versions.coreUpdate ? "#f43f5e" : versions.core ? "#22c55e" : "#a1a1aa")} />
            <span id="label-update-text">Core</span>
            <span id="label-update-version" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "#e11d48", fontWeight: 600 }}>
              {versions.core ? (versions.core.startsWith("v") ? versions.core : `v${versions.core}`) : "—"}
            </span>
          </button>
        </div>

        {/* Icon-Leiste: Palette, Gateway, Settings, Hermes [H], Theme */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, paddingTop: 2 }}>
          <button
            type="button"
            id="btn-sidebar-active-agents"
            onClick={() => {
              setShowActiveAgents(true);
              void refreshActiveAgents();
            }}
            title={`Aktive Agenten (${activeAgents.length}) anzeigen & schließen`}
            style={{ ...iconBtn, position: "relative" }}
          >
            <Activity size={14} />
            {activeAgents.length > 0 && (
              <span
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
                  fontSize: 8.5,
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
            style={iconBtn}
          >
            <Cpu size={14} />
          </button>
          <button type="button" id="btn-sidebar-settings" onClick={() => setShowSettings(true)} title="Systemsteuerung & Einstellungen" style={iconBtn}>
            <Settings size={14} />
          </button>
          <button
            type="button"
            id="btn-sidebar-css-studio"
            onClick={() => void studioOeffnen()}
            title="CSS-Live-Studio (Alt+S)"
            style={iconBtn}
          >
            <Palette size={14} />
          </button>
          <button
            type="button"
            id="btn-sidebar-brain-studio"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBrainThemeStudioModal" } }))
            }
            title="Visual Studio (Galaxy & Quartz)"
            style={iconBtn}
          >
            <SlidersHorizontal size={14} />
          </button>
          <button type="button" id="btn-sidebar-theme" onClick={toggleTheme} title="Theme wechseln" style={iconBtn}>
            {dark ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>

        {/* Rechtliches + Sektionen */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, height: 11, paddingTop: 0, fontSize: 9.5, lineHeight: 1, color: "var(--muted-foreground)" }}>
          <a href="/api/legal/impressum" target="_blank" rel="noopener" className="hover:text-[var(--foreground)] transition" style={{ color: "inherit" }}>
            Impressum
          </a>
          <span>·</span>
          <a href="/api/legal/datenschutz" target="_blank" rel="noopener" className="hover:text-[var(--foreground)] transition" style={{ color: "inherit" }}>
            Datenschutz
          </a>
          <span>·</span>
          <button type="button" id="btn-sidebar-sections" onClick={() => setShowSections(true)} style={{ ...footerLink, fontSize: 9.5, padding: 0, lineHeight: 1 }} title="Sektionen ein-/ausblenden">
            Sektionen
          </button>
        </div>
      </div>

      {showActiveAgents ? (
        <div
          onClick={() => setShowActiveAgents(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 420, maxWidth: "90vw", maxHeight: "80vh", overflow: "auto", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 40px rgba(0,0,0,0.2)", padding: 16 }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>Aktive Agenten ({activeAgents.length})</div>
              <button
                type="button"
                onClick={() => setShowActiveAgents(false)}
                style={{ ...iconBtn, width: 24, height: 24 }}
                title="Schließen"
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ fontSize: 11, fontFamily: MONO, color: "var(--muted-foreground)", marginBottom: 12 }}>
              Laufende Agenten-Gateways direkt einsehen und bei Bedarf schließen.
            </div>
            {agentsError && (
              <div style={{ fontSize: 11, color: "#ef4444", fontFamily: MONO, marginBottom: 8 }}>{agentsError}</div>
            )}
            {activeAgents.length === 0 ? (
              <div style={{ fontSize: 12, fontFamily: MONO, color: "var(--muted-foreground)", padding: "12px 0" }}>
                Aktuell sind keine Agenten-Gateways aktiv.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {activeAgents.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 10px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      background: "var(--background)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 999, background: "#10b981", flexShrink: 0 }} />
                      <span style={{ fontSize: 12, fontFamily: MONO, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                        {a.id}
                      </span>
                    </div>
                    {a.id === "default" ? (
                      <span style={{ fontSize: 10, fontFamily: MONO, color: "var(--muted-foreground)" }}>System</span>
                    ) : (
                      <button
                        type="button"
                        disabled={agentsBusy}
                        onClick={() => void stopAgentGateway(a.id)}
                        style={{
                          padding: "3px 8px",
                          borderRadius: 6,
                          border: "1px solid rgba(244,63,94,0.4)",
                          background: "rgba(244,63,94,0.1)",
                          color: "#e11d48",
                          fontSize: 11,
                          fontFamily: MONO,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Schließen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 14 }}>
              {activeAgents.some((a) => a.id !== "default") ? (
                <button
                  type="button"
                  disabled={agentsBusy}
                  onClick={() => void stopAllAgentGateways()}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 8,
                    border: "1px solid rgba(244,63,94,0.4)",
                    background: "rgba(244,63,94,0.1)",
                    color: "#e11d48",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Alle schließen
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setShowActiveAgents(false)}
                style={{ padding: "6px 14px", borderRadius: 8, background: "#09090b", color: "#fff", border: 0, fontSize: 12, fontWeight: 500, cursor: "pointer" }}
              >
                Fertig
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showSections ? (
        <div
          onClick={() => setShowSections(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", zIndex: 80, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: 420, maxWidth: "90vw", maxHeight: "80vh", overflow: "auto", background: "var(--card)", color: "var(--foreground)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 40px rgba(0,0,0,0.2)", padding: 16 }}
          >
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Sektionen ein-/ausblenden</div>
            <div style={{ fontSize: 11, fontFamily: MONO, color: "var(--muted-foreground)", marginBottom: 12 }}>
              Das Grundsystem bleibt vollständig. Ausgeblendete Sektionen verschwinden nur aus der Navigation.
            </div>
            {NAV_PILLARS.map((p) => (
              <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!hidden.has(p.id)}
                  onChange={() =>
                    setHidden((prev) => {
                      const next = new Set(prev);
                      if (next.has(p.id)) next.delete(p.id);
                      else next.add(p.id);
                      return next;
                    })
                  }
                />
                <span style={{ flex: 1 }}>{p.title}</span>
                <span style={{ fontSize: 9.5, fontFamily: MONO, color: "var(--muted-foreground)" }}>{p.items.length} Punkte</span>
              </label>
            ))}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" onClick={() => setShowSections(false)} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--secondary)", color: "inherit", fontSize: 12, cursor: "pointer" }}>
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

      {showSettings ? (
        <Suspense fallback={null}>
          <SystemSettingsModal onClose={() => setShowSettings(false)} />
        </Suspense>
      ) : null}
    </aside>
  );
}
