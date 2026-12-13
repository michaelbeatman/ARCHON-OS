// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { searchSettings } from "@/views/settings/settingsSearchIndex";
import { SettingsSearchResultsTab } from "@/views/settings/SettingsSearchResults";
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
const SettingsDesignTab = lazy(() => import("./tabs/SettingsDesignTab"));
const SettingsCommTab = lazy(() =>
  import("@/views/settings/SettingsCommTab").then((m) => ({ default: m.SettingsCommTab })),
);
const SettingsCorporateTab = lazy(() =>
  import("@/views/settings/SettingsCorporateTab").then((m) => ({ default: m.SettingsCorporateTab })),
);

const SETTINGS_TABS = {
  "users": SettingsUsersTab,
  "keys": SettingsKeysTab,
  "update": SettingsUpdateTab,
  "routing": SettingsRoutingTab,
  "kernel": SettingsKernelTab,
  "jev": SettingsJevTab,
  "memory": SettingsMemoryTab,
  "email-guard": SettingsEmailGuardTab,
  "validate": SettingsValidateTab,
  "cost": SettingsCostTab,
  "services": SettingsServicesTab,
  "credentials": SettingsCredentialsTab,
  "frameworks": SettingsFrameworksTab,
  "design": SettingsDesignTab,
  "comm": SettingsCommTab,
  "corporate": SettingsCorporateTab,
} as const;
type SettingsTabId = keyof typeof SETTINGS_TABS | "search-results";


export function SystemSettingsModalView() {
  const [zu, setZu] = useState(false);
  const [aktiv, setAktiv] = useState<SettingsTabId>(() => {
    // ERP-Brücke (P1g): Beleg-Editor setzt einen Tab-Intent, den das Modal
    // beim Öffnen (DialogHost remountet) einmalig konsumiert.
    try {
      const intent = sessionStorage.getItem("archon:settings-intent-tab");
      if (intent) {
        sessionStorage.removeItem("archon:settings-intent-tab");
        return intent as SettingsTabId;
      }
    } catch {
      /* sessionStorage nicht verfügbar */
    }
    return "kernel";
  });
  // Globale Suche nativ (P1f): Query-State liegt im Modal, der Ergebnis-Tab
  // wird per Debounce (120ms wie Classic) ab 2 Zeichen aktiviert; Enter
  // springt zum ersten Treffer, '/' fokussiert das Suchfeld.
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
  const ActiveTab = SETTINGS_TABS[aktiv as Exclude<SettingsTabId, "search-results">];
  // Schließen: der Knopf ruft im Original closeSystemSettingsModal() auf.
  useEffect(() => {
    // Ohne eigenen Listener blieb das Fenster einfach stehen.
    const zu_ = (ev: MouseEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t?.closest('[data-legacy-click*="closeSystemSettingsModal"]')) setZu(true);
    };
    document.addEventListener("click", zu_, true);
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") setZu(true); };
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", zu_, true);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  if (zu) return null;
  return (
    <>
<div id="system-settings-modal" role="dialog" aria-modal="true" className="fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="false" aria-labelledby="system-settings-modal-heading-n3im8">
    <div id="system-settings-modal-card" className="os-modal bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] flex flex-col overflow-hidden transition-all duration-200 archon-modal-surface archon-modal-size-xl">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 gap-3 archon-modal-header">
        <div className="flex items-center gap-2 shrink-0">
          <h3 className="text-sm font-bold uppercase text-[var(--foreground)] tracking-wider flex items-center gap-2 archon-modal-title" id="system-settings-modal-heading-n3im8">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings w-4 h-4 text-black dark:text-white" data-lucide-rendered="settings"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></svg> <span data-i18n="settings.general.modal_title">System Control Center</span>
          </h3>
        </div>
        <div className="flex-1 max-w-lg mx-2 relative">
          <div className="relative flex items-center">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-3 pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
            <input type="text" id="settings-global-search-input" placeholder="Einstellungen durchsuchen... (z. B. Sprache, Auth, Port, Backup, API, Model)" data-i18n-placeholder="settings.general.search_input" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-16 py-1.5 text-xs text-[var(--foreground)] font-mono placeholder:text-[var(--muted-foreground)]/70 focus:outline-none focus:ring-1 focus:ring-sky-500 focus:border-sky-500 transition shadow-2xs" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && matches[0]) { e.preventDefault(); jumpToSetting(matches[0].entry.tab, matches[0].entry.elementId); } }} />
            <div className="absolute right-2.5 flex items-center gap-1.5">
              <button id="settings-global-search-clear-btn" onClick={clearSearch} type="button" className={`${query ? "" : "hidden"} text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer text-xs p-0.5 rounded hover:bg-[var(--secondary)]"`} title="Suche zurücksetzen (Esc)" data-i18n-title="settings.general.search_clear_title">
                ✕
              </button>
              <span id="settings-global-search-kbd" className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)] select-none" title="Drücke '/' zum Suchen" data-i18n-title="settings.general.search_kbd_title">/</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" id="modal-header-onboarding-btn" data-legacy-click="window.openArchonSetupWizard ? window.openArchonSetupWizard({ force: true }) : (window.openOnboardingWizard &amp;&amp; window.openOnboardingWizard(true))" title="Setup-Wizard erneut starten" data-i18n-title="settings.general.onboarding_title" className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-[var(--foreground)] transition flex items-center gap-1.5 cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-compass w-3.5 h-3.5" data-lucide-rendered="compass"><circle cx="12" cy="12" r="10" /><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" /></svg> <span data-i18n="settings.general.onboarding_btn">Setup-Wizard</span>
          </button>
          <button type="button" data-legacy-click="openContextHelp('system_settings')" title="Hilfe zu Systemeinstellungen" data-i18n-title="settings.general.help_title" className="text-[var(--muted-foreground)] hover:text-sky-500 p-1 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Hilfe zu Systemeinstellungen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <button type="button" data-legacy-click="toggleSettingsFullscreen()" title="Vollbild an/aus" id="btn-settings-fullscreen" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-1 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer archon-modal-close mr-1" aria-label="Vollbild an/aus"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-maximize-2 w-4 h-4" data-lucide-rendered="maximize-2"><path d="M15 3h6v6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /><path d="M9 21H3v-6" /></svg></button>
          <button data-legacy-click="closeSystemSettingsModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-1 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer archon-modal-close" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4 text-black dark:text-white" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center border-b border-[var(--border)] mt-2.5 pb-2 relative bg-[var(--secondary)]/25 px-1.5 pt-1.5 rounded-t-xl" style={{ zIndex: '1', gap: '1px' }}>
        <button onClick={() => setAktiv("kernel")} id="btn-tab-kernel" className="py-1 px-1.5 text-[10.5px] font-bold border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)', color: 'var(--foreground)', zIndex: '2', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_kernel">HERMES CORE</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("jev")} id="btn-tab-jev" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_jev">PREDECISION</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("memory")} id="btn-tab-memory" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_memory">2ND BRAIN</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("email-guard")} id="btn-tab-email-guard" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_email_guard">INJECTION GUARD</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("validate")} id="btn-tab-validate" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_validate">QUALITY GATE</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("cost")} id="btn-tab-cost" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_cost">BUDGET</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("services")} id="btn-tab-services" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_services_short">CONTAINER</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("routing")} id="btn-tab-routing" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_routing_short">PROVIDER</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("keys")} id="btn-tab-keys" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_keys_short">API-KEYS</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("credentials")} id="btn-tab-credentials" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }}>CREDENTIALS</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("frameworks")} id="btn-tab-frameworks" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_frameworks">METHODIKEN</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("comm")} id="btn-tab-comm" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_comm">KOMMUNIKATION</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("design")} id="btn-tab-design" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_design">DESIGN</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("corporate")} id="btn-tab-corporate" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_corporate_short">CORPORATE</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("users")} id="btn-tab-users" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_users_short">BENUTZER</button>
        <span className="text-[var(--border)] text-[10px] select-none" aria-hidden="true">|</span>
        <button onClick={() => setAktiv("update")} id="btn-tab-update" className="py-1 px-1.5 text-[10.5px] font-normal border rounded-md transition-all cursor-pointer relative whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]" style={{ borderColor: 'transparent', backgroundColor: 'transparent', paddingLeft: '6px', paddingRight: '6px', fontSize: '10.5px' }} data-i18n="settings.general.tab_update_short">UPDATE</button>
      </div>
      <div id="system-settings-modal-content-area" className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden py-5 px-1 pr-2 space-y-5 custom-scrollbar">
        <Suspense fallback={<div className="p-4 text-xs text-[var(--muted-foreground)]">Tab wird geladen …</div>}>
          {aktiv === "search-results" ? (
            <SettingsSearchResultsTab query={query} matches={matches} onJump={jumpToSetting} onClear={clearSearch} />
          ) : (
            <ActiveTab />
          )}
        </Suspense>
      </div>
      <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3 mt-2">
        <button data-legacy-click="closeSystemSettingsModal()" className="bg-[var(--background)] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[var(--foreground)] border border-[var(--border)] py-1.5 px-4 rounded text-xs transition font-semibold" data-i18n="common.cancel">Abbrechen</button>
        {aktiv !== "users" && aktiv !== "update" && aktiv !== "keys" && aktiv !== "routing" && aktiv !== "kernel" && aktiv !== "jev" && aktiv !== "memory" && aktiv !== "email-guard" && aktiv !== "validate" && aktiv !== "cost" && aktiv !== "services" && aktiv !== "frameworks" && aktiv !== "credentials" && aktiv !== "comm" && aktiv !== "corporate" && (
          <button data-legacy-click="saveSystemSettings()" className="bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 py-1.5 px-4 rounded text-xs hover:opacity-90 transition font-semibold shadow-sm" data-i18n="settings.general.save_btn">Einstellungen Speichern</button>
        )}
      </div>
    </div>
  </div>
    </>
  );
}
