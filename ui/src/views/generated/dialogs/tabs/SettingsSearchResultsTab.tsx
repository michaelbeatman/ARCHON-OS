export function SettingsSearchResultsTab() {
  return (
    <>
        <div id="settings-tab-search-results" className="hidden space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--card)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <span id="settings-search-count-badge" className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30">
                0 Treffer
              </span>
              <span className="text-xs text-[var(--muted-foreground)]">
                <span data-i18n="settings.search.results_for">Ergebnisse für „</span><strong className="text-[var(--foreground)] font-mono" id="settings-search-query-text"></strong>“
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-[var(--muted-foreground)] hidden md:inline" data-i18n="settings.search.hint_jump">Klick auf Treffer springt direkt zur Einstellung</span>
              <button type="button" data-legacy-click="window.clearSettingsGlobalSearch &amp;&amp; window.clearSettingsGlobalSearch()" className="px-3 py-1 rounded-lg text-xs font-mono font-semibold border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5">
                <span>✕</span> <span data-i18n="settings.search.close">Suche schließen</span>
              </button>
            </div>
          </div>
          <div id="settings-search-results-list" className="space-y-2.5">
          </div>
        </div>
    </>
  );
}

export default SettingsSearchResultsTab;
