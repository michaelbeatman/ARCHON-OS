// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
// Echte Daten: WatchdogData holt /api/v1/watchdog/config + /free-tier und
// füllt die leeren Container (Feeds, Funde, Modelle, Korb, Quellen, Optionen).
export function WatchdogView() {
  return (
    <>
<div id="view-watchdog" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="watchdog-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="hidden" aria-hidden="true">
        <img id="watchdog-main-header-img" src="/static/img/cadre_icons/watchdog_radar.png" alt="Watchdog" className="hidden" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 data-i18n="view.watchdog.title" id="watchdog-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Internet-Watchdog — Radar</h2>
          <button data-i18n-title="view.watchdog.title_help" type="button" data-legacy-click="openContextHelp('watchdog')" title="Hilfe zum Internet-Watchdog" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <button data-i18n-title="view.watchdog.title_toggle" type="button" data-legacy-click="toggleWatchdogGlobalEnabled()" id="wd-status-pill" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 transition cursor-pointer bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 shrink-0" title="Global an-/ausschalten">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span id="wd-status-pill-text">Aktiv</span>
          </button>
          <span id="wd-findings-total-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">
            0 Funde
          </span>
          <button data-i18n-title="view.watchdog.title_basket_widget" type="button" data-legacy-click="switchWatchdogSubTab('basket')" id="wd-basket-widget" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 shrink-0 cursor-pointer flex items-center gap-1 hover:bg-amber-500/20 transition" title="Sammelkorb öffnen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shopping-bag w-3 h-3 text-amber-500" data-lucide-rendered="shopping-bag"><path d="M16 10a4 4 0 0 1-8 0" /><path d="M3.103 6.034h17.794" /><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" /></svg>
            <span data-i18n="view.watchdog.basket_label">Korb:</span>
            <span id="wd-basket-count">0</span>/<span id="wd-basket-max">3</span>
          </button>
          <span id="wd-last-scan-time-badge" className="text-[10px] font-mono text-[var(--muted-foreground)] shrink-0 hidden sm:inline">
            Letzter Scan: --:--
          </span>
        </div>
        <p data-i18n="view.watchdog.subtitle" id="watchdog-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Token-freie, autonome Dauerüberwachung für Markt, Bau, KI und Wettbewerbs-Quellen</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button data-i18n-title="view.watchdog.title_tab_radar" type="button" id="watchdog-subtab-btn-radar" data-legacy-click="switchWatchdogSubTab('radar')" className="watchdog-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Web-Radar &amp; Funde-Triage">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/watchdog_radar.png" alt="Radar" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.watchdog.tab_radar" className="watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Radar</span>
      </button>
      <button type="button" id="watchdog-subtab-btn-freetier" data-legacy-click="switchWatchdogSubTab('freetier')" className="watchdog-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.watchdog.ft_title_tab" title="Free-Tier-Radar (Stealth-Promos &amp; 0-$-Modelle)">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/live.png" alt="Free-Tier-Radar" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
          <span id="wd-freetier-tab-badge" className="hidden absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-emerald-500 text-white text-[9px] font-mono font-bold flex items-center justify-center shadow-xs">0</span>
        </div>
        <span data-i18n="view.watchdog.ft_tab_label" className="watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Free-Tier</span>
      </button>
      <button data-i18n-title="view.watchdog.title_tab_basket" type="button" id="watchdog-subtab-btn-basket" data-legacy-click="switchWatchdogSubTab('basket')" className="watchdog-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Sammelkorb &amp; Content-Synthese">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/watchdog_basket.png" alt="Sammelkorb" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.watchdog.tab_basket" className="watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Korb</span>
      </button>
      <button data-i18n-title="view.watchdog.title_tab_sources" type="button" id="watchdog-subtab-btn-sources" data-legacy-click="switchWatchdogSubTab('sources')" className="watchdog-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Radar-Quellen &amp; RSS-Feeds">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/watchdog_sources.png" alt="Quellen" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.watchdog.tab_sources" className="watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Quellen</span>
      </button>
      <button data-i18n-title="view.watchdog.title_tab_settings" type="button" id="watchdog-subtab-btn-settings" data-legacy-click="switchWatchdogSubTab('settings')" className="watchdog-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Taktung, Alarm-Keywords &amp; Kanäle">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/watchdog_settings.png" alt="Optionen" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.watchdog.tab_settings" className="watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Optionen</span>
      </button>
      <button data-i18n-title="view.watchdog.title_scan" type="button" id="wd-scan-now-btn" data-legacy-click="triggerWatchdogRunNow()" className="h-8 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-medium flex items-center gap-1.5 transition shadow-2xs cursor-pointer shrink-0 ml-1" title="Alle aktiven Quellen sofort abfragen">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="wd-scan-spin-icon" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
        <span id="wd-scan-btn-label" className="text-[11px]">Scan</span>
      </button>
      <button data-i18n-title="view.watchdog.title_help" type="button" data-legacy-click="openContextHelp('watchdog')" title="Hilfe zum Internet-Watchdog" className="w-8 h-8 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shadow-xs ml-0.5">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full p-2 overflow-hidden relative">
    <div id="watchdog-subtab-radar" className="h-full min-h-0 flex gap-2.5 w-full overflow-hidden">
      <div id="watchdog-sources-col" className="w-[240px] min-w-[240px] max-w-[240px] h-full min-h-0 flex flex-col justify-between prof-panel-card p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs shrink-0 transition-all duration-200">
        <div id="watchdog-sources-expanded-header" className="shrink-0">
          <div className="h-9 flex items-center justify-between pb-1.5 border-b border-[var(--border)]">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-radio w-4 h-4 text-sky-500 shrink-0" data-lucide-rendered="radio"><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /><path d="M19.075 4.933a10 10 0 0 1 0 14.134" /><path d="M4.925 19.067a10 10 0 0 1 0-14.134" /><path d="M7.753 16.239a6 6 0 0 1 0-8.478" /><circle cx="12" cy="12" r="2" /></svg>
              <h3 data-i18n="view.watchdog.feeds_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">Radar-Feeds</h3>
              <span id="wd-sources-count-badge" className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-[var(--secondary)] border border-[var(--border)] font-mono">0</span>
            </div>
            <div className="flex items-center gap-1">
              <button data-i18n-title="view.watchdog.title_add_source" type="button" data-legacy-click="toggleWatchdogAddForm()" className="w-6 h-6 rounded-md border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-[var(--foreground)] flex items-center justify-center transition shadow-2xs cursor-pointer shrink-0" title="Neue Quelle hinzufügen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3 h-3" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
              </button>
              <button data-i18n-title="view.watchdog.title_collapse" type="button" id="btn-watchdog-sources-collapse" data-legacy-click="toggleWatchdogSourcesCollapse()" className="h-6 px-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-[11px] font-mono font-bold cursor-pointer shadow-xs shrink-0" title="Spalte ein-/ausklappen">
                ◀
              </button>
            </div>
          </div>
        </div>
        <div id="watchdog-sources-collapsed-header" className="hidden flex flex-col items-center gap-2 pb-2 border-b border-[var(--border)] shrink-0 w-full">
          <button data-i18n-title="view.watchdog.title_expand" type="button" data-legacy-click="toggleWatchdogSourcesCollapse()" className="w-full py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-xs font-mono font-bold flex items-center justify-center cursor-pointer shadow-xs" title="Spalte ausklappen">
            ▶
          </button>
          <button data-i18n-title="view.watchdog.title_check_now" type="button" data-legacy-click="triggerWatchdogRunNow()" className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition flex items-center justify-center cursor-pointer shadow-xs" title="Jetzt prüfen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
          </button>
          <button data-i18n-title="view.watchdog.title_options_channels" type="button" data-legacy-click="switchWatchdogSubTab('settings')" className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition flex items-center justify-center cursor-pointer shadow-xs" title="Optionen &amp; Kanäle">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings w-3.5 h-3.5 text-[var(--foreground)]" data-lucide-rendered="settings"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></svg>
          </button>
        </div>
        <div id="watchdog-sources-body" className="flex-1 flex flex-col min-h-0 py-1.5 overflow-hidden gap-2">
          <div className="shrink-0 space-y-1">
            <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
              <span data-i18n="view.watchdog.categories" className="text-[10px] font-mono font-semibold uppercase text-[var(--muted-foreground)]">Kategorien</span>
              <span id="wd-cat-active-label" className="text-[9.5px] font-mono text-[var(--foreground)] font-bold">Alle</span>
            </div>
            <div className="flex flex-wrap gap-1" id="wd-categories-tags">
              <button data-i18n="view.watchdog.cat_all" type="button" data-legacy-click="filterWatchdogByCategory('all')" className="wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-bold cursor-pointer transition">Alle</button>
              <button data-i18n="view.watchdog.cat_market" type="button" data-legacy-click="filterWatchdogByCategory('Markt &amp; Bau')" className="wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Markt &amp; Bau</button>
              <button data-i18n="view.watchdog.cat_ai" type="button" data-legacy-click="filterWatchdogByCategory('KI &amp; Tech')" className="wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">KI &amp; Tech</button>
              <button data-i18n="view.watchdog.cat_competitors" type="button" data-legacy-click="filterWatchdogByCategory('Wettbewerb')" className="wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Wettbewerb</button>
            </div>
          </div>
          <div id="wd-inline-add-form" className="hidden p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/40 space-y-2 shrink-0">
            <div data-i18n="view.watchdog.new_source_title" className="font-mono text-[10.5px] font-bold text-[var(--foreground)]">Neue Quelle anlegen</div>
            <input data-i18n-placeholder="view.watchdog.ph_name" type="text" id="wd-input-name" placeholder="Name (z.B. KfW News)" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] outline-none font-sans" />
            <input data-i18n-placeholder="view.watchdog.ph_category" type="text" id="wd-input-category" placeholder="Kategorie (z.B. Markt &amp; Bau)" value="Markt &amp; Bau" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] outline-none font-sans" />
            <select id="wd-input-type" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] outline-none font-sans">
              <option data-i18n="view.watchdog.opt_google_news" value="search_feed">Google News / Suchbegriff</option>
              <option data-i18n="view.watchdog.opt_rss" value="rss">Direkter RSS-/Atom-Feed</option>
              <option data-i18n="view.watchdog.opt_web_diff" value="web_diff">Webseiten-Diff (URL)</option>
            </select>
            <input data-i18n-placeholder="view.watchdog.ph_query" type="text" id="wd-input-query" placeholder="Suchquery oder URL" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] outline-none font-mono" />
            <div className="flex justify-end gap-1.5 pt-1">
              <button data-i18n="view.watchdog.cancel" type="button" data-legacy-click="toggleWatchdogAddForm(false)" className="px-2 py-1 rounded text-[11px] font-mono text-[var(--muted-foreground)] hover:bg-[var(--secondary)] cursor-pointer">Abbrechen</button>
              <button data-i18n="view.watchdog.save" type="button" data-legacy-click="submitWatchdogNewTarget()" className="px-2.5 py-1 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[11px] font-semibold cursor-pointer shadow-xs">Speichern</button>
            </div>
          </div>
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between pb-1 mb-1 border-b border-[var(--border)] shrink-0">
              <span data-i18n="view.watchdog.active_feeds" className="text-[10px] font-mono font-semibold uppercase text-[var(--muted-foreground)]">Aktive Feeds</span>
              <span id="wd-sources-active-ratio" className="text-[9.5px] font-mono text-[var(--muted-foreground)]">0/0 aktiv</span>
            </div>
            <div id="wd-sources-list" className="space-y-1.5 overflow-y-auto pr-0.5 custom-scrollbar flex-1 min-h-0 text-[11px]"></div>
          </div>
        </div>
        <div id="watchdog-sources-footer" className="pt-2 shrink-0 border-t border-[var(--border)] space-y-1.5">
          <div className="p-1.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] flex items-center justify-between text-[9.5px] font-mono">
            <span data-i18n="view.watchdog.scan_interval" className="text-[var(--muted-foreground)]">Scan-Taktung</span>
            <span id="wd-sources-footer-interval" className="font-bold text-[var(--foreground)]">30 Min.</span>
          </div>
        </div>
      </div>
      <div id="watchdog-main-area" className="flex-1 h-full min-h-0 flex flex-col gap-2 min-w-0 overflow-hidden">
        <div className="p-2.5 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
            <input data-i18n-placeholder="view.watchdog.ph_search" type="text" id="wd-findings-search-input" data-legacy-input="filterWatchdogFindingsList(this.value)" placeholder="Funde nach Titel, Quelle oder Text durchsuchen..." className="w-full h-8 bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span id="wd-findings-counter-label" className="text-[11px] font-mono font-bold text-[var(--foreground)] px-2 py-1 rounded-lg bg-[var(--secondary)] border border-[var(--border)]">
              0 Treffer
            </span>
            <button data-i18n-title="view.watchdog.title_dispatch" type="button" id="btn-wd-dispatch-basket" data-legacy-click="dispatchWatchdogBasket()" className="h-8 px-3 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[11px] font-bold transition cursor-pointer shadow-xs disabled:opacity-40 flex items-center gap-1.5" disabled title="Gesammelte Funde als Bündel-Auftrag an Ghostwriter übergeben">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
              <span data-i18n="view.watchdog.act_synthesis">Synthese starten</span>
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 flex gap-2.5 overflow-hidden">
          <div className="flex-1 min-w-0 h-full flex flex-col prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-list w-4 h-4 text-sky-500" data-lucide-rendered="list"><path d="M3 5h.01" /><path d="M3 12h.01" /><path d="M3 19h.01" /><path d="M8 5h13" /><path d="M8 12h13" /><path d="M8 19h13" /></svg>
                <span data-i18n="view.watchdog.findings_title" className="text-xs font-bold font-mono uppercase tracking-wider text-[var(--foreground)]">Chronologische Trefferliste</span>
              </div>
            </div>
            <div id="wd-findings-stream-container" className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar min-h-0">
            </div>
          </div>
          <div id="wd-finding-preview-col" className="w-[360px] min-w-[360px] max-w-[400px] h-full flex flex-col prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden shrink-0 hidden lg:flex">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-4 h-4 text-amber-500" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
                <span data-i18n="view.watchdog.detail_title" className="text-xs font-bold font-mono uppercase tracking-wider text-[var(--foreground)] truncate">Fund-Details &amp; Aktionen</span>
              </div>
            </div>
            <div id="wd-finding-preview-body" className="flex-1 overflow-y-auto custom-scrollbar space-y-3 min-h-0 text-xs">
              <div className="py-16 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mouse-pointer-click w-6 h-6 mx-auto opacity-40" data-lucide-rendered="mouse-pointer-click"><path d="M14 4.1 12 6" /><path d="m5.1 8-2.9-.8" /><path d="m6 12-1.9 2" /><path d="M7.2 2.2 8 5.1" /><path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" /></svg>
                <p data-i18n="view.watchdog.detail_empty">Wähle links einen Fund aus, um Voransicht, Prompting &amp; Aktions-Trigger zu aktivieren.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div id="watchdog-subtab-freetier" className="hidden h-full min-h-0 flex gap-2.5 w-full overflow-hidden select-text">
      <div className="w-[260px] min-w-[260px] max-w-[260px] h-full min-h-0 flex flex-col justify-between prof-panel-card p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs shrink-0 overflow-hidden">
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5 custom-scrollbar">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
              <div className="flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg>
                <span data-i18n="view.watchdog.ft_live_gateways" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]">Live-Gateways</span>
              </div>
              <span id="wd-ft-last-scan" data-i18n="view.watchdog.ft_never" className="text-[9.5px] font-mono text-[var(--muted-foreground)]">Noch nie</span>
            </div>
            <div id="wd-ft-sources-status" className="space-y-1.5 text-[11px]">
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
              <span data-i18n="view.watchdog.ft_category_age" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Kategorie &amp; Alter</span>
            </div>
            <div className="flex flex-wrap gap-1" id="wd-ft-tier-filters">
              <button type="button" data-legacy-click="setFreeTierFilter('all')" data-ft-tier="all" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-bold cursor-pointer transition">Alle</button>
              <button type="button" data-i18n="view.watchdog.ft_tier_fresh" data-legacy-click="setFreeTierFilter('fresh_drop')" data-ft-tier="fresh_drop" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Frisch (≤14T)</button>
              <button type="button" data-i18n="view.watchdog.ft_tier_promo" data-legacy-click="setFreeTierFilter('curated_promo')" data-ft-tier="curated_promo" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Aktions-Deal</button>
              <button type="button" data-i18n="view.watchdog.ft_tier_codename" data-legacy-click="setFreeTierFilter('codename_test')" data-ft-tier="codename_test" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Codename</button>
              <button type="button" data-i18n="view.watchdog.ft_tier_exclusive" data-legacy-click="setFreeTierFilter('gateway_exclusive')" data-ft-tier="gateway_exclusive" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Gateway Exklusiv</button>
              <button type="button" data-i18n="view.watchdog.ft_tier_shared" data-legacy-click="setFreeTierFilter('shared_pool')" data-ft-tier="shared_pool" className="wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition">Shared Pool</button>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="pb-1 border-b border-[var(--border)]">
              <span data-i18n="view.watchdog.ft_coding_filters" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Coding-Filter</span>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-[var(--foreground)] cursor-pointer">
              <input type="checkbox" id="wd-ft-hide-shared" data-legacy-change="toggleFreeTierQuickFilter()" checked className="rounded border-[var(--border)] accent-emerald-600" />
              <span data-i18n="view.watchdog.ft_hide_shared">Shared-Pool ausblenden</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] text-[var(--foreground)] cursor-pointer">
              <input type="checkbox" id="wd-ft-only-200k" data-legacy-change="toggleFreeTierQuickFilter()" className="rounded border-[var(--border)] accent-emerald-600" />
              <span data-i18n="view.watchdog.ft_only_200k">Nur &gt;= 200k Kontext</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] text-[var(--foreground)] cursor-pointer">
              <input type="checkbox" id="wd-ft-only-tools" data-legacy-change="toggleFreeTierQuickFilter()" className="rounded border-[var(--border)] accent-emerald-600" />
              <span data-i18n="view.watchdog.ft_only_tools">Nur mit Tool-Calling</span>
            </label>
          </div>
          <div className="space-y-1.5 p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30">
            <div className="flex items-center justify-between">
              <span data-i18n="view.watchdog.ft_auto_radar" className="text-[10px] font-mono font-bold uppercase text-[var(--foreground)]">Auto-Radar</span>
              <select id="wd-ft-interval-select" data-legacy-change="saveFreeTierSettingsFromUI()" className="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] font-mono text-[var(--foreground)] outline-none cursor-pointer">
                <option value="30">30 Min.</option>
                <option value="60" data-i18n="view.watchdog.ft_interval_1h" selected>1 Std.</option>
                <option value="180" data-i18n="view.watchdog.ft_interval_3h">3 Std.</option>
                <option value="360" data-i18n="view.watchdog.ft_interval_6h">6 Std.</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-[10.5px] text-[var(--foreground)] cursor-pointer">
              <input type="checkbox" id="wd-ft-cfg-notify" data-legacy-change="saveFreeTierSettingsFromUI()" checked className="rounded border-[var(--border)] accent-emerald-600" />
              <span data-i18n="view.watchdog.ft_notify_drops">Alarm bei neuen Drops (CEO-Inbox)</span>
            </label>
            <label className="flex items-center gap-2 text-[10.5px] text-[var(--muted-foreground)] cursor-pointer">
              <input type="checkbox" id="wd-ft-cfg-excl-shared" data-legacy-change="saveFreeTierSettingsFromUI()" checked className="rounded border-[var(--border)] accent-emerald-600" />
              <span data-i18n="view.watchdog.ft_excl_shared">Shared-Pool nicht melden</span>
            </label>
          </div>
          <div className="space-y-1.5">
            <div className="pb-1 border-b border-[var(--border)]">
              <span data-i18n="view.watchdog.ft_ext_trackers" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Externe Promo-Tracker</span>
            </div>
            <div id="wd-ft-tracker-links" className="space-y-1 text-[10.5px]">
            </div>
          </div>
          <div id="wd-ft-dismissed-bar" className="hidden pt-1 border-t border-[var(--border)]">
            <button type="button" data-legacy-click="restoreFreeTierDismissed()" className="w-full px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/40 hover:bg-[var(--secondary)] text-[10px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer transition flex items-center justify-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3 h-3" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
              <span id="wd-ft-dismissed-label" data-i18n="view.watchdog.ft_restore_dismissed">Ausgeblendete (0) wiederherstellen</span>
            </button>
          </div>
        </div>
      </div>
      <div className="flex-1 h-full min-h-0 flex flex-col gap-2 min-w-0 overflow-hidden">
        <div className="p-2.5 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span id="wd-ft-kpi-fresh" data-i18n="view.watchdog.ft_kpi_fresh" className="px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">0 Frisch (≤14T)</span>
            <span id="wd-ft-kpi-promo" data-i18n="view.watchdog.ft_kpi_promo" className="px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">0 Aktions-Deals</span>
            <span id="wd-ft-kpi-codename" data-i18n="view.watchdog.ft_kpi_codename" className="px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">0 Codename</span>
            <span id="wd-ft-kpi-exclusive" data-i18n="view.watchdog.ft_kpi_exclusive" className="px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25">0 Gateway-Exklusiv</span>
            <span id="wd-ft-kpi-shared" data-i18n="view.watchdog.ft_kpi_shared" className="px-2 py-1 rounded-lg text-[10.5px] font-mono font-medium bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)]">0 Shared Pool</span>
            <span id="wd-ft-kpi-new" data-i18n="view.watchdog.ft_kpi_new" className="hidden px-2 py-1 rounded-lg text-[10.5px] font-mono font-bold bg-emerald-500 text-white">0 Neu</span>
          </div>
          <div className="flex items-center gap-2 flex-1 justify-end min-w-[220px]">
            <div className="relative flex-1 max-w-xs min-w-[140px]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
              <input type="text" id="wd-ft-search-input" data-legacy-input="filterFreeTierSearch(this.value)" data-i18n-placeholder="view.watchdog.ft_search_placeholder" placeholder="Modell, Provider, Hy4, Seaglass..." className="w-full h-8 bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-3 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
            </div>
            <button type="button" id="wd-ft-scan-btn" data-legacy-click="triggerFreeTierScanNow()" className="h-8 px-3 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[11px] font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5 shrink-0" data-i18n-title="view.watchdog.ft_scan_title" title="OpenCode Zen, Kilo Gateway &amp; OpenRouter jetzt live abfragen">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="wd-ft-scan-icon" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              <span id="wd-ft-scan-label" data-i18n="view.watchdog.ft_live_scan">Live-Scan</span>
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 flex gap-2.5 overflow-hidden">
          <div className="flex-1 min-w-0 h-full flex flex-col prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4 text-emerald-500" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                <span data-i18n="view.watchdog.ft_models_heading" className="text-xs font-bold font-mono uppercase tracking-wider text-[var(--foreground)]">Aktive 0-$-Modelle, Codenamen &amp; Aktions-Deals</span>
              </div>
              <span id="wd-ft-visible-count" data-i18n="view.watchdog.ft_visible_zero" className="text-[10.5px] font-mono text-[var(--muted-foreground)]">0 angezeigt</span>
            </div>
            <div id="wd-ft-models-list" className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar min-h-0">
            </div>
          </div>
          <div className="w-[360px] min-w-[360px] max-w-[400px] h-full flex flex-col gap-2.5 shrink-0 hidden lg:flex overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-terminal w-4 h-4 text-sky-500" data-lucide-rendered="terminal"><path d="M12 19h8" /><path d="m4 17 6-6-6-6" /></svg>
                  <span data-i18n="view.watchdog.ft_details_heading" className="text-xs font-bold font-mono uppercase tracking-wider text-[var(--foreground)] truncate">Modell-Details &amp; OpenCode-Config</span>
                </div>
              </div>
              <div id="wd-ft-detail-body" className="flex-1 overflow-y-auto custom-scrollbar space-y-3 min-h-0 text-xs">
                <div className="py-12 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mouse-pointer-click w-6 h-6 mx-auto opacity-40" data-lucide-rendered="mouse-pointer-click"><path d="M14 4.1 12 6" /><path d="m5.1 8-2.9-.8" /><path d="m6 12-1.9 2" /><path d="M7.2 2.2 8 5.1" /><path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" /></svg>
                  <p data-i18n="view.watchdog.ft_details_empty">Wähle links ein Modell aus, um Kontext-Limits, Rate-Limit-Einschätzung und OpenCode-/OmniRoute-Snippets mit 1 Klick zu kopieren.</p>
                </div>
              </div>
            </div>
            <div className="h-[155px] shrink-0 flex flex-col prof-panel-card p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[var(--border)] shrink-0">
                <div className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-history w-3.5 h-3.5 text-amber-500" data-lucide-rendered="history"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>
                  <span data-i18n="view.watchdog.ft_expired_heading" className="text-[10.5px] font-bold font-mono uppercase tracking-wider text-[var(--foreground)]">Ausgelaufene Promos</span>
                </div>
                <span id="wd-ft-removed-count" className="text-[10px] font-mono text-[var(--muted-foreground)]">0</span>
              </div>
              <div id="wd-ft-removed-list" className="flex-1 overflow-y-auto custom-scrollbar space-y-1 text-[10.5px] min-h-0">
                <div data-i18n="view.watchdog.ft_expired_empty" className="text-[10px] font-mono text-[var(--muted-foreground)] py-4 text-center">Noch keine ausgelaufenen Promos protokolliert.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div id="watchdog-subtab-basket" className="hidden h-full min-h-0 flex flex-col gap-2.5 w-full overflow-hidden">
      <div className="p-3 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shopping-bag w-5 h-5" data-lucide-rendered="shopping-bag"><path d="M16 10a4 4 0 0 1-8 0" /><path d="M3.103 6.034h17.794" /><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" /></svg>
          </div>
          <div>
            <h3 data-i18n="view.watchdog.basket_title" className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">CONTENT-SAMMELKORB (SYNTHESE)</h3>
            <p data-i18n="view.watchdog.basket_sub" className="text-xs text-[var(--muted-foreground)] font-mono">Bündelung von Einzelfunden für zusammenhängende Dossiers &amp; LinkedIn-Posts</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-legacy-click="dispatchWatchdogBasket()" className="h-9 px-4 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
            <span data-i18n="view.watchdog.basket_action">Bündel-Synthese starten</span>
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs overflow-y-auto custom-scrollbar">
        <div id="wd-basket-full-grid" className="space-y-3">
        </div>
      </div>
    </div>
    <div id="watchdog-subtab-sources" className="hidden h-full min-h-0 flex flex-col gap-2.5 w-full overflow-hidden">
      <div className="p-3 shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-radio w-5 h-5" data-lucide-rendered="radio"><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /><path d="M19.075 4.933a10 10 0 0 1 0 14.134" /><path d="M4.925 19.067a10 10 0 0 1 0-14.134" /><path d="M7.753 16.239a6 6 0 0 1 0-8.478" /><circle cx="12" cy="12" r="2" /></svg>
          </div>
          <div>
            <h3 data-i18n="view.watchdog.sources_title" className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">RADAR-QUELLEN &amp; FEEDS</h3>
            <p data-i18n="view.watchdog.sources_sub" className="text-xs text-[var(--muted-foreground)] font-mono">Konfiguration aller Google News Queries, RSS-Feeds und Webseiten-Diffs</p>
          </div>
        </div>
        <button type="button" data-legacy-click="toggleWatchdogAddForm(true); switchWatchdogSubTab('radar');" className="h-9 px-4 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-4 h-4" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
          <span data-i18n="view.watchdog.new_source">Neue Quelle</span>
        </button>
      </div>
      <div className="flex-1 min-h-0 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs overflow-y-auto custom-scrollbar">
        <div id="wd-sources-full-list" className="space-y-2">
        </div>
      </div>
    </div>
    <div id="watchdog-subtab-settings" className="hidden h-full min-h-0 flex flex-col gap-3 w-full overflow-y-auto pr-1 custom-scrollbar">
      <div className="p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--foreground)]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-4 h-4" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
            </div>
            <div>
              <h3 data-i18n="view.watchdog.options_title" className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">WATCHDOG-OPTIONEN &amp; ALARM</h3>
              <p data-i18n="view.watchdog.options_sub" className="text-xs text-[var(--muted-foreground)] font-mono">Taktung, Prioritäts-Keywords &amp; Benachrichtigungen</p>
            </div>
          </div>
          <button data-i18n="view.watchdog.options_save" data-legacy-click="saveAndCloseWatchdogSettingsModal()" className="px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-bold cursor-pointer shadow-xs">Einstellungen Speichern</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bell-ring w-4 h-4 text-rose-500" data-lucide-rendered="bell-ring"><path d="M10.268 21a2 2 0 0 0 3.464 0" /><path d="M22 8c0-2.3-.8-4.3-2-6" /><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /><path d="M4 2C2.8 3.7 2 5.7 2 8" /></svg>
                <span data-i18n="view.watchdog.keywords_title">🚨 Prioritäts-Keywords (Sofort-Alarm via Telegram)</span>
              </div>
              <span data-i18n="view.watchdog.keywords_badge" className="text-[9.5px] font-mono text-[var(--muted-foreground)]">Kommagetrennt</span>
            </div>
            <p data-i18n="view.watchdog.keywords_hint" className="text-xs text-[var(--muted-foreground)]">Sobald ein Fund eines dieser Suchworte enthält, wird sofort eine gesonderte Telegram-Warnung auf dein Handy geschickt.</p>
            <input data-i18n-placeholder="view.watchdog.ph_keywords" type="text" id="wd-cfg-priority-keywords" placeholder="z.B. KfW 458, Förderstopp, BauGB § 246e, Groq" className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] font-mono outline-none shadow-2xs" />
          </div>
          <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--foreground)]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shopping-bag w-4 h-4 text-amber-500" data-lucide-rendered="shopping-bag"><path d="M16 10a4 4 0 0 1-8 0" /><path d="M3.103 6.034h17.794" /><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" /></svg>
              <span data-i18n="view.watchdog.threshold_title">🧺 Sammelkorb-Schwelle für Content-Synthese</span>
            </div>
            <p data-i18n="view.watchdog.threshold_hint" className="text-xs text-[var(--muted-foreground)]">Wie viele Funde sollen gesammelt werden, bevor ein Bündel-Paket an den LinkedIn Ghostwriter geht?</p>
            <div className="flex items-center gap-3 pt-1">
              <input type="number" id="wd-cfg-basket-threshold" min="1" max="15" value="3" className="w-20 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs font-mono text-[var(--foreground)] text-center font-bold shadow-2xs" />
              <span data-i18n="view.watchdog.threshold_unit" className="text-xs text-[var(--muted-foreground)]">Funde im Paket für zusammenfassenden Post / Dossier</span>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--foreground)]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-4 h-4 text-sky-500" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
              <span data-i18n="view.watchdog.interval_title">Abfrage-Rhythmus (Watchdog Intervall)</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1" id="wd-modal-interval-buttons">
              <button data-i18n="view.watchdog.interval_15" type="button" data-legacy-click="setWatchdogInterval(15)" data-interval="15" className="wd-interval-btn px-3 py-1.5 rounded-xl border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer">15 Min.</button>
              <button data-i18n="view.watchdog.interval_30" type="button" data-legacy-click="setWatchdogInterval(30)" data-interval="30" className="wd-interval-btn px-3 py-1.5 rounded-xl border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer">30 Min.</button>
              <button data-i18n="view.watchdog.interval_60" type="button" data-legacy-click="setWatchdogInterval(60)" data-interval="60" className="wd-interval-btn px-3 py-1.5 rounded-xl border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer">1 Std.</button>
              <button data-i18n="view.watchdog.interval_120" type="button" data-legacy-click="setWatchdogInterval(120)" data-interval="120" className="wd-interval-btn px-3 py-1.5 rounded-xl border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer">2 Std.</button>
              <button data-i18n="view.watchdog.interval_360" type="button" data-legacy-click="setWatchdogInterval(360)" data-interval="360" className="wd-interval-btn px-3 py-1.5 rounded-xl border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer">6 Std.</button>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-2">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--foreground)]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-4 h-4 text-indigo-500" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
              <span data-i18n="view.watchdog.notifications_title">Standard-Benachrichtigungen</span>
            </div>
            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 text-xs text-[var(--foreground)] cursor-pointer">
                <input type="checkbox" id="wd-modal-chan-telegram" data-legacy-change="toggleWatchdogChannel('telegram', this.checked)" className="rounded border-[var(--border)] accent-[var(--foreground)]" />
                <span data-i18n="view.watchdog.notif_telegram">Telegram Status-Meldungen bei neuen Funden</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
