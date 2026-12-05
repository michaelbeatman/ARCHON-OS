// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function PluginsView() {
  return (
    <>
<div id="view-plugins" className="flex-1 w-full h-full flex flex-col bg-[var(--background)] text-[var(--foreground)] overflow-hidden" style={{ height: '100%', width: '100%', display: 'flex', flex: '1 1 0%', minHeight: '0px', overflow: 'hidden' }}>
  <div className="px-6 py-3.5 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-2xs" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3">
      <div className="w-9 h-9 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-black dark:text-white">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-puzzle w-5 h-5" data-lucide-rendered="puzzle"><path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z" /></svg>
      </div>
      <div>
        <div className="flex items-start gap-0.5">
          <h1 data-i18n="view.plugins.title" className="text-[22px] tracking-tight leading-none text-[var(--foreground)]" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Erweiterungen &amp; Modul-Zentrale</h1>
          <button type="button" data-legacy-click="openContextHelp('plugins')" data-i18n-title="view.plugins.title_help" title="Hilfe zu Erweiterungen &amp; Plugins" className="-mt-1 w-4 h-4 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3 h-3" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="plugins-active-badge" className="ml-2 px-2 py-0.5 rounded text-[10px] font-mono bg-[var(--secondary)] text-[var(--foreground)] font-bold border border-[var(--border)]">
            --
          </span>
        </div>
        <p data-i18n="view.plugins.subtitle" className="text-[11px] text-[var(--muted-foreground)] font-medium mt-0.5">Hermes Spezial-Plugins nach Fachgebieten strukturiert und einzeln steuerbar</p>
      </div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button type="button" data-legacy-click="loadPluginSettingsRegistry()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.plugins.aktualisieren">Aktualisieren</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </div>
  <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
    <div id="plugins-unified-container" className="max-w-7xl mx-auto space-y-4 text-xs">
      <div id="plugin-view-pane-registry" className="space-y-4">
          <div id="plugin-subtab-registry" className="space-y-4">
            <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.plugins.plugin_oekosystem_mcp_werkzeuge">Plugin-Ökosystem &amp; MCP-Werkzeuge</h4>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.plugins.zentrale_uebersicht_aller_kernel_module_sc">Zentrale Übersicht aller Kernel-Module, Schutzmechanismen, Daten-Brücken und MCP-Tools. Alle Module können individuell konfiguriert und gesteuert werden.</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span id="settings-plugins-stats-badge" className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-semibold border border-[var(--border)]">
                    Lade Status...
                  </span>
                  <button type="button" data-legacy-click="loadPluginSettingsRegistry()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.plugins.aktualisieren">Aktualisieren</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-[var(--border)]">
                <div className="relative flex-1">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input type="text" id="settings-plugins-search" data-legacy-input="filterPluginSettingsRegistry()" placeholder="Plugins, Tools oder Beschreibungen durchsuchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-zinc-500" data-i18n-placeholder="settings.plugins.placeholder_plugins_tools_oder_beschreibun" />
                </div>
              </div>
            </div>
            <div id="settings-plugins-cat-pills" className="flex flex-wrap items-center gap-1.5"></div>
            <div id="settings-plugins-registry-list" className="space-y-6"><div className="p-6 text-center text-xs font-mono text-rose-500 border border-rose-500/20 rounded-xl">Fehler beim Laden der Plugins: HTTP 401</div></div>
          </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
