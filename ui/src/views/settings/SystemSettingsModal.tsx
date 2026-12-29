/**
 * SystemSettingsModal — native Hülle des System Control Centers (Pakete 6a/6b).
 *
 * Alle Tabs sind seit 6b nativ (inkl. Design); die Hülle enthält keine
 * Legacy-Referenzen mehr. Gleiche Tab-Struktur wie zuvor, gleiche globale
 * Suche (debounced Ergebnis-Tab, Enter-Sprung, `/`-Fokus) und der
 * ERP-Intent (`archon:settings-intent-tab`) beim Öffnen. Schließen läuft
 * nativ über `onClose` (Sidebar) bzw. `archon:close-dialog` (DialogHost).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Compass, HelpCircle, Maximize2, Search, Settings, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { searchSettings } from "@/views/settings/settingsSearchIndex";
import { SettingsSearchResultsTab } from "@/views/settings/SettingsSearchResults";
import { openContextHelp } from "@/shell/ContextHelpDialog";

const SettingsUsersTab = lazy(() =>
  import("@/views/settings/AuthPasskeyTab").then((m) => ({ default: m.AuthPasskeyTab })),
);
const SettingsKeysTab = lazy(() =>
  import("@/views/settings/ApiKeysTab").then((m) => ({ default: m.ApiKeysTab })),
);
const SettingsUpdateTab = lazy(() =>
  import("@/views/settings/BackupUpdateTab").then((m) => ({ default: m.BackupUpdateTab })),
);
const SettingsRoutingTab = lazy(() =>
  import("@/views/settings/SettingsRoutingTab").then((m) => ({ default: m.SettingsRoutingTab })),
);
const SettingsKernelTab = lazy(() =>
  import("@/views/settings/HermesConfigTab").then((m) => ({ default: m.HermesConfigTab })),
);
const SettingsJevTab = lazy(() =>
  import("@/views/settings/SettingsPluginTabs").then((m) => ({ default: m.SettingsJevTab })),
);
const SettingsMemoryTab = lazy(() =>
  import("@/views/settings/SettingsPluginTabs").then((m) => ({ default: m.SettingsMemoryTab })),
);
const SettingsEmailGuardTab = lazy(() =>
  import("@/views/settings/SettingsPluginTabs").then((m) => ({ default: m.SettingsEmailGuardTab })),
);
const SettingsValidateTab = lazy(() =>
  import("@/views/settings/SettingsPluginTabs").then((m) => ({ default: m.SettingsValidateTab })),
);
const SettingsCostTab = lazy(() =>
  import("@/views/settings/SettingsPluginTabs").then((m) => ({ default: m.SettingsCostTab })),
);
const SettingsServicesTab = lazy(() =>
  import("@/views/settings/SettingsOpsTabs").then((m) => ({ default: m.SettingsServicesTab })),
);
const SettingsCredentialsTab = lazy(() =>
  import("@/views/settings/SettingsOpsTabs").then((m) => ({ default: m.SettingsCredentialsTab })),
);
const SettingsFrameworksTab = lazy(() =>
  import("@/views/settings/SettingsOpsTabs").then((m) => ({ default: m.SettingsFrameworksTab })),
);
// Design-Tab: seither nativ (Paket 6b) statt des 1.371-Zeilen-Captures.
const SettingsDesignTab = lazy(() =>
  import("@/views/settings/SettingsDesignTab").then((m) => ({ default: m.SettingsDesignTab })),
);
const SettingsReportDesignerTab = lazy(() =>
  import("@/views/settings/ReportTemplateDesigner").then((m) => ({ default: m.ReportTemplateDesigner })),
);
const SettingsCommTab = lazy(() =>
  import("@/views/settings/SettingsCommTab").then((m) => ({ default: m.SettingsCommTab })),
);
const SettingsCorporateTab = lazy(() =>
  import("@/views/settings/SettingsCorporateTab").then((m) => ({ default: m.SettingsCorporateTab })),
);

const SETTINGS_TABS = {
  kernel: SettingsKernelTab,
  jev: SettingsJevTab,
  memory: SettingsMemoryTab,
  "email-guard": SettingsEmailGuardTab,
  validate: SettingsValidateTab,
  cost: SettingsCostTab,
  services: SettingsServicesTab,
  routing: SettingsRoutingTab,
  keys: SettingsKeysTab,
  credentials: SettingsCredentialsTab,
  frameworks: SettingsFrameworksTab,
  comm: SettingsCommTab,
  design: SettingsDesignTab,
  "report-designer": SettingsReportDesignerTab,
  corporate: SettingsCorporateTab,
  users: SettingsUsersTab,
  update: SettingsUpdateTab,
} as const;
type SettingsTabId = keyof typeof SETTINGS_TABS | "search-results";

const TAB_DEFS: Array<{ id: Exclude<SettingsTabId, "search-results">; labelKey: string; fallback: string }> = [
  { id: "kernel", labelKey: "settings.general.tab_kernel", fallback: "HERMES CORE" },
  { id: "jev", labelKey: "settings.general.tab_jev", fallback: "PREDECISION" },
  { id: "memory", labelKey: "settings.general.tab_memory", fallback: "2ND BRAIN" },
  { id: "email-guard", labelKey: "settings.general.tab_email_guard", fallback: "INJECTION GUARD" },
  { id: "validate", labelKey: "settings.general.tab_validate", fallback: "QUALITY GATE" },
  { id: "cost", labelKey: "settings.general.tab_cost", fallback: "BUDGET" },
  { id: "services", labelKey: "settings.general.tab_services_short", fallback: "CONTAINER" },
  { id: "routing", labelKey: "settings.general.tab_routing_short", fallback: "PROVIDER" },
  { id: "keys", labelKey: "settings.general.tab_keys_short", fallback: "API-KEYS" },
  { id: "credentials", labelKey: "settings.general.tab_credentials", fallback: "CREDENTIALS" },
  { id: "frameworks", labelKey: "settings.general.tab_frameworks", fallback: "METHODIKEN" },
  { id: "comm", labelKey: "settings.general.tab_comm", fallback: "KOMMUNIKATION" },
  { id: "design", labelKey: "settings.general.tab_design", fallback: "DESIGN" },
  { id: "report-designer", labelKey: "settings.general.tab_report_designer", fallback: "REPORT-DESIGNER" },
  { id: "corporate", labelKey: "settings.general.tab_corporate_short", fallback: "CORPORATE" },
  { id: "users", labelKey: "settings.general.tab_users_short", fallback: "BENUTZER" },
  { id: "update", labelKey: "settings.general.tab_update_short", fallback: "UPDATE" },
];

export function SystemSettingsModal({ onClose }: { onClose?: () => void }) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [aktiv, setAktiv] = useState<SettingsTabId>(() => {
    // ERP-Brücke (P1g): Beleg-Editor setzt einen Tab-Intent, den das Modal
    // beim Öffnen (DialogHost remountet) einmalig konsumiert.
    try {
      const intent = window.sessionStorage.getItem("archon:settings-intent-tab");
      if (intent) {
        window.sessionStorage.removeItem("archon:settings-intent-tab");
        return intent as SettingsTabId;
      }
    } catch {
      /* sessionStorage nicht verfügbar */
    }
    return "kernel";
  });
  const [query, setQuery] = useState("");
  const prevTabRef = useRef<SettingsTabId>("kernel");
  const aktivRef = useRef<SettingsTabId>("kernel");
  useEffect(() => {
    aktivRef.current = aktiv;
  }, [aktiv]);

  const matches = useMemo(() => (query.trim().length >= 2 ? searchSettings(query) : []), [query]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = query.trim();
      if (q.length >= 2 && aktivRef.current !== "search-results") {
        prevTabRef.current = aktivRef.current;
        setAktiv("search-results");
      } else if (q.length === 0 && aktivRef.current === "search-results") {
        setAktiv(prevTabRef.current);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        return;
      }
      if (e.key !== "/") return;
      const el = document.activeElement;
      if (el && ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) return;
      const input = document.getElementById("settings-global-search-input");
      if (input) {
        e.preventDefault();
        input.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    if (onClose) onClose();
    else window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  };

  // Tab-Sprung von innen (z. B. Comm-Tab → Hermes-Kernel, Paket 6b).
  useEffect(() => {
    const onGoto = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tab?: string }>).detail;
      const tab = detail?.tab || "";
      if (tab && tab in SETTINGS_TABS) setAktiv(tab as SettingsTabId);
    };
    const onNavigate = (ev: Event) => {
      const path = (ev as CustomEvent<{ path?: string }>).detail?.path || "";
      if (!path) return;
      close();
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    window.addEventListener("archon:settings-goto", onGoto as EventListener);
    window.addEventListener("archon:settings-navigate", onNavigate as EventListener);
    return () => {
      window.removeEventListener("archon:settings-goto", onGoto as EventListener);
      window.removeEventListener("archon:settings-navigate", onNavigate as EventListener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearSearch = () => {
    setQuery("");
    if (aktivRef.current === "search-results") setAktiv(prevTabRef.current);
  };

  const jumpToSetting = (tab: string, elementId: string) => {
    setQuery("");
    prevTabRef.current = tab as SettingsTabId;
    setAktiv(tab as SettingsTabId);
    let tries = 0;
    const attempt = () => {
      const el = elementId ? document.getElementById(elementId) : null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-2", "ring-sky-500", "ring-offset-4", "ring-offset-[var(--card)]", "duration-300");
        window.setTimeout(() => {
          el.classList.remove("ring-2", "ring-sky-500", "ring-offset-4", "ring-offset-[var(--card)]");
        }, 2500);
        if (["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) {
          try {
            el.focus();
          } catch {
            /* ignore */
          }
        }
        return;
      }
      if (++tries < 12) window.setTimeout(attempt, 150);
    };
    window.setTimeout(attempt, 120);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await cardRef.current?.requestFullscreen();
    } catch {
      /* Fullscreen ist Komfort */
    }
  };

  const openOnboarding = () => {
    // Nativer Setup-Wizard (V4) statt Legacy-window.openArchonSetupWizard.
    window.dispatchEvent(
      new CustomEvent("archon:open-dialog", { detail: { name: "openArchonSetupWizard" } }),
    );
  };

  const ActiveTab = SETTINGS_TABS[aktiv as Exclude<SettingsTabId, "search-results">];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-settings-modal-heading"
      data-testid="settings.modal.backdrop"
      data-state="open"
      className="fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade"
      onClick={close}
    >
      <div
        ref={cardRef}
        onClick={(e) => e.stopPropagation()}
        className="os-modal archon-modal-surface archon-modal-size-xl m-[11px] flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl"
      >
        <div className="archon-modal-header flex items-center justify-between gap-3 border-b border-[var(--border)] px-3! pt-4! pb-2!">
          <div className="flex shrink-0 items-center gap-2">
            <h3 id="system-settings-modal-heading" className="archon-modal-title flex items-center gap-2 text-sm font-bold uppercase tracking-wider">
              <Settings className="h-4 w-4" aria-hidden />
              {t("settings.general.modal_title", "System Control Center")}
            </h3>
          </div>
          <div className="relative mx-2 max-w-lg flex-1">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--muted-foreground)]" aria-hidden />
              <input
                type="text"
                id="settings-global-search-input"
                placeholder={t("settings.general.search_input", "Einstellungen durchsuchen... (z. B. Sprache, Auth, Port, Backup, API, Model)")}
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches[0]) {
                    e.preventDefault();
                    jumpToSetting(matches[0].entry.tab, matches[0].entry.elementId);
                  }
                }}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] py-1.5 pl-8 pr-16 text-xs shadow-2xs transition focus:border-[var(--ds-border)] focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
              <div className="absolute right-2.5 flex items-center gap-1.5">
                <button
                  id="settings-global-search-clear-btn"
                  onClick={clearSearch}
                  type="button"
                  className={cn("cursor-pointer rounded p-0.5 text-xs text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]", !query && "hidden")}
                  title={t("settings.general.search_clear_title", "Suche zurücksetzen (Esc)")}
                >
                  ✕
                </button>
                <span className="select-none rounded bg-[var(--secondary)] px-1.5 py-0.2 font-mono font-sans! text-xs" title={t("settings.general.search_kbd_title", "Drücke '/' zum Suchen")}>
                  /
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              id="modal-header-onboarding-btn"
              onClick={openOnboarding}
              title={t("settings.general.onboarding_title", "Setup-Wizard erneut starten")}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1 font-mono font-sans! text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--card)]"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden />
              {t("settings.general.onboarding_btn", "Setup-Wizard")}
            </button>
            <button
              type="button"
              onClick={() => openContextHelp("system_settings")}
              title={t("settings.general.help_title", "Hilfe zu Systemeinstellungen")}
              className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition hover:bg-[var(--secondary)] hover:text-[var(--ds-text-secondary)]"
              aria-label={t("settings.general.help_title", "Hilfe zu Systemeinstellungen")}
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={t("settings.general.fullscreen_title", "Vollbild an/aus")}
              id="btn-settings-fullscreen"
              className="archon-modal-close mr-1 cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              aria-label={t("settings.general.fullscreen_title", "Vollbild an/aus")}
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              onClick={close}
              className="archon-modal-close cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] transition hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-[1px] rounded-t-xl border-b border-[var(--border)] bg-[var(--secondary)]/25 px-1.5 pb-2 pt-1.5" style={{ zIndex: 1 }}>
          {TAB_DEFS.map((tabDef, i) => (
            <span key={tabDef.id} className="contents">
              {i > 0 && (
                <span className="select-none text-xs text-[var(--border)]" aria-hidden="true">
                  |
                </span>
              )}
              <button
                onClick={() => setAktiv(tabDef.id)}
                id={`btn-tab-${tabDef.id}`}
                aria-pressed={aktiv === tabDef.id}
                className={cn(
                  "relative shrink-0 cursor-pointer whitespace-nowrap rounded-md border px-1.5 py-1 text-xs transition-all",
                  aktiv === tabDef.id
                    ? "border-[var(--border)] bg-[var(--card)] font-bold text-[var(--foreground)]"
                    : "border-transparent font-normal text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
                )}
              >
                {t(tabDef.labelKey, tabDef.fallback)}
              </button>
            </span>
          ))}
        </div>

        <div id="system-settings-modal-content-area" className="min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto p-1 [&>:first-child]:m-1! [&>:first-child]:h-[calc(100%-8px)]! [&>:first-child]:p-2!">
          <Suspense fallback={<div className="p-4 text-xs text-[var(--muted-foreground)]">Tab wird geladen …</div>}>
            {aktiv === "search-results" ? (
              <SettingsSearchResultsTab query={query} matches={matches} onJump={jumpToSetting} onClear={clearSearch} />
            ) : (
              <ActiveTab />
            )}
          </Suspense>
        </div>

        <div className="mt-2 flex justify-end gap-2 border-t border-[var(--border)] pt-3">
          <button
            onClick={close}
            className="cursor-pointer rounded border border-[var(--border)] bg-[var(--background)] px-4 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--ds-bg-subtle)]"
          >
            {t("common.cancel", "Abbrechen")}
          </button>
        </div>
      </div>
    </div>
  );
}

export default SystemSettingsModal;
