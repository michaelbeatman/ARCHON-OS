export function SettingsServicesTab() {
  return (
    <>
        <div id="settings-tab-services" className="hidden space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 border border-blue-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-box w-5 h-5" data-lucide-rendered="box"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.services.title">Container-Runtime &amp; Docker-Dienste</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.services.desc">Überwache und verwalte die Hintergrund-Container (Archon OS, Hermes Daemon, OmniRoute, n8n, Pocketbase).</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="renderSettingsServices()" className="shadcn-btn-outline px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.services.refresh_btn">Dienste aktualisieren</span>
              </button>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3 shadow-xs">
            <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-server w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="server"><rect width={20} height={8} x="2" y="2" rx="2" ry="2" /><rect width={20} height={8} x="2" y="14" rx="2" ry="2" /><line x1="6" x2="6.01" y1="6" y2="6" /><line x1="6" x2="6.01" y1="18" y2="18" /></svg> <span data-i18n="settings.services.active_services_title">Aktive System-Services &amp; Port-Kopplungen</span>
            </h5>
            <div id="coupled-services-list" className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3 shadow-xs">
            <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg> <span data-i18n="settings.services.paths_cache_title">System-Pfade &amp; Cache-Verwaltung</span>
            </h5>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.services.workspace_dir">Workspace Hauptverzeichnis</label>
                <input type="text" id="setting-workspace-dir" readOnly className="w-full bg-[var(--card)] border border-[var(--border)] rounded-md py-1.5 px-3 text-xs text-[var(--muted-foreground)] cursor-not-allowed font-mono" />
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.services.active_hermes_cfg">Aktive Hermes-Konfiguration</label>
                <input type="text" id="hermes-active-cfg-path-display" readOnly className="w-full bg-[var(--card)] border border-[var(--border)] rounded-md py-1.5 px-3 text-xs text-[var(--muted-foreground)] cursor-not-allowed font-mono" />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
              <button type="button" data-legacy-click="clearGuardianCache()" className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg> <span data-i18n="settings.services.clear_prompt_cache">Prompt- &amp; Delegations-Cache leeren</span>
              </button>
              <button type="button" data-legacy-click="resetSystemData()" className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-500/30 hover:bg-rose-500/10 text-rose-500 transition flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-triangle w-3.5 h-3.5" data-lucide-rendered="alert-triangle"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg> <span data-i18n="settings.services.clear_system_cache">System-Cache &amp; Session-Daten bereinigen</span>
              </button>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsServicesTab;
