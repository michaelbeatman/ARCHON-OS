// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function InboxFreigabenSubView() {
  return (
    <>
<div id="view-inbox" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <div id="inbox-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 data-i18n="view.inbox.title" id="inbox-main-title" className="text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>E-Mail Freigabe-Queue &amp; Revisionsprüfung</h2>
          <button type="button" data-legacy-click="openContextHelp('inbox')" data-i18n-title="view.inbox.title_help" title="Hilfe zum Posteingang &amp; Triage" className="w-4 h-4 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 self-start" style={{ marginTop: '-2px' }} data-archon-styled="1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="inbox-total-badge" className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
            0 Items
          </span>
        </div>
        <div data-i18n="view.inbox.subtitle" id="inbox-main-subtitle" className="text-xs text-[var(--muted-foreground)] font-medium truncate">Human-in-the-Loop Freigabe für KI-generierte E-Mails mit GoBD SHA-256 Prüfpfad</div>
      </div>
    </div>
    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 h-full py-0.5 overflow-x-auto overflow-y-hidden custom-scrollbar">
      <button type="button" id="inbox-filter-all" data-legacy-click="setInboxCategoryFilter('all')" className="inbox-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_overview_title" title="Übersicht aller 4 Kanäle">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/overview.png" alt="Übersicht" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.inbox.tab_overview" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Übersicht</span>
      </button>
      <button type="button" id="inbox-filter-webhook" data-legacy-click="setInboxCategoryFilter('webhook')" className="inbox-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_webhooks_title" title="Webhooks &amp; APIs">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/inbox_webhooks.png" alt="Webhooks" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.inbox.tab_webhooks" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Webhooks</span>
      </button>
      <button type="button" id="inbox-filter-intern" data-legacy-click="setInboxCategoryFilter('intern')" className="inbox-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_intern_title" title="Interne Aufgaben &amp; Freigaben">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/inbox_intern.png" alt="Intern" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.inbox.tab_intern" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Intern</span>
      </button>
      <button type="button" id="inbox-filter-email" data-legacy-click="setInboxCategoryFilter('email')" className="inbox-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_email_title" title="E-Mail Postfach">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/inbox_email.png" alt="E-Mail" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.inbox.tab_email" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">E-Mail</span>
      </button>
      <button type="button" id="inbox-filter-messenger" data-legacy-click="setInboxCategoryFilter('messenger')" className="inbox-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_messenger_title" title="Messenger Stream (Telegram &amp; Bots)">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/inbox_messenger.png" alt="Messenger" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.inbox.tab_messenger" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Messenger</span>
      </button>
      <button type="button" id="inbox-filter-approvals" data-legacy-click="setInboxCategoryFilter('approvals')" className="inbox-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 relative" data-i18n-title="view.inbox.tab_approvals_title" title="Freigabe-Queue (KI-E-Mail-Entwürfe mit GoBD-Prüfpfad)">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/approvals.png?v=2026112045" alt="Freigaben" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
          <span id="inbox-approvals-counter-badge" className="hidden absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-amber-500 text-black shadow-xs">0</span>
        </div>
        <span data-i18n="view.inbox.tab_approvals" className="inbox-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Freigaben</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
    <div className="hidden" aria-hidden="true">
      <img id="inbox-main-header-img" src="/static/img/cadre_icons/telemetry_audit.png" alt="" />
      <div id="inbox-main-header-avatar"></div>
    </div>
  </div>
  <div id="inbox-sub-toolbar" className="h-11 min-h-[44px] max-h-[44px] w-full px-4 bg-[var(--card)]/90 border-b border-[var(--border)] shrink-0 flex items-center justify-between gap-3 text-xs font-mono z-10 shadow-2xs">
    <div className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-x-auto py-1 custom-scrollbar">
      <div className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/60 text-[10.5px] shrink-0">
        <button data-i18n="view.inbox.quick_filter_all" type="button" id="inbox-quick-filter-all" data-legacy-click="setInboxQuickFilter('all')" className="px-2.5 py-1 rounded font-bold bg-[var(--card)] text-red-600 dark:text-red-400 shadow-2xs transition cursor-pointer">Alle</button>
        <button type="button" id="inbox-quick-filter-pinned" data-legacy-click="setInboxQuickFilter('pinned')" className="px-2.5 py-1 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1" data-i18n-title="view.inbox.quick_pinned_title" title="Nur angepinnte / markierte Nachrichten">
          <span>📌</span> <span data-i18n="view.inbox.quick_filter_pinned">Schwarzes Brett</span>
          <span id="inbox-pinned-count-pill" className="ml-0.5 px-1 rounded-full text-[9px] bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">0</span>
        </button>
      </div>
      <div className="h-4 w-px bg-[var(--border)] shrink-0"></div>
      <div className="flex items-center gap-1.5 shrink-0" data-i18n-title="view.inbox.marker_title" title="Nach Farbmarkierung filtern">
        <span data-i18n="view.inbox.marker_label" className="text-[10px] text-[var(--muted-foreground)] uppercase tracking-wider hidden md:inline">Marker:</span>
        <button type="button" id="inbox-color-filter-red" data-legacy-click="toggleInboxColorFilter('red')" className="w-5 h-5 rounded-full bg-transparent hover:scale-110 transition-all cursor-pointer border-2 border-red-500 shadow-xs relative" data-i18n-title="view.inbox.color_red_title" title="Rot: Hohe Priorität / Sofort">
          <span data-i18n="view.inbox.color_red" className="sr-only">Rot</span>
        </button>
        <button type="button" id="inbox-color-filter-orange" data-legacy-click="toggleInboxColorFilter('orange')" className="w-5 h-5 rounded-full bg-transparent hover:scale-110 transition-all cursor-pointer border-2 border-amber-500 shadow-xs relative" data-i18n-title="view.inbox.color_orange_title" title="Orange: In Bearbeitung">
          <span data-i18n="view.inbox.color_orange" className="sr-only">Orange</span>
        </button>
        <button type="button" id="inbox-color-filter-yellow" data-legacy-click="toggleInboxColorFilter('yellow')" className="w-5 h-5 rounded-full bg-transparent hover:scale-110 transition-all cursor-pointer border-2 border-yellow-500 shadow-xs relative" data-i18n-title="view.inbox.color_yellow_title" title="Gelb: Review nötig">
          <span data-i18n="view.inbox.color_yellow" className="sr-only">Gelb</span>
        </button>
        <button type="button" id="inbox-color-filter-green" data-legacy-click="toggleInboxColorFilter('green')" className="w-5 h-5 rounded-full bg-transparent hover:scale-110 transition-all cursor-pointer border-2 border-emerald-500 shadow-xs relative" data-i18n-title="view.inbox.color_green_title" title="Grün: Erledigt / Freigegeben">
          <span data-i18n="view.inbox.color_green" className="sr-only">Grün</span>
        </button>
        <button type="button" id="inbox-color-filter-blue" data-legacy-click="toggleInboxColorFilter('blue')" className="w-5 h-5 rounded-full bg-transparent hover:scale-110 transition-all cursor-pointer border-2 border-sky-500 shadow-xs relative" data-i18n-title="view.inbox.color_blue_title" title="Blau: Information / Referenz">
          <span data-i18n="view.inbox.color_blue" className="sr-only">Blau</span>
        </button>
        <select id="inbox-color-filter-select" data-legacy-change="toggleInboxColorFilter(this.value || null)" title="Marker-Filter im Pull-Down wählen" data-i18n-title="view.inbox.marker_select_title" className="ml-1 h-6 px-1 rounded-md bg-[var(--background)] border border-[var(--border)] text-[10px] font-mono text-[var(--foreground)] cursor-pointer focus:outline-none focus:border-zinc-500">
          <option value="" data-i18n="view.inbox.marker_all">Marker: alle</option>
          <option value="red">Rot</option>
          <option value="orange">Orange</option>
          <option value="yellow">Gelb</option>
          <option value="green">Grün</option>
          <option value="blue">Blau</option>
        </select>
        <button data-i18n="view.inbox.reset_filter" type="button" id="inbox-color-filter-clear" data-legacy-click="toggleInboxColorFilter(null)" className="hidden ml-1 px-1.5 py-0.5 rounded text-[10px] border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" data-i18n-title="view.inbox.reset_filter_title" title="Farbfilter aufheben">✕ Reset</button>
      </div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <div className="relative w-44 sm:w-56 lg:w-64 h-7">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
        <input type="text" id="inbox-search-input" data-legacy-input="toggleClearBtn('inbox-search-input'); filterInboxItems(this.value)" data-i18n-placeholder="view.inbox.ph_filter" placeholder="Nachrichten filtern..." className="w-full h-7 bg-[var(--background)] border border-[var(--border)] rounded-lg pl-8 pr-6 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
        <button id="inbox-search-input-clear" data-legacy-click="clearSearchInput('inbox-search-input', () =&gt; filterInboxItems(''))" className="hidden absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs font-bold cursor-pointer" data-i18n-title="view.inbox.search_clear_title" title="Suche zurücksetzen">✕</button>
      </div>
      <button type="button" data-legacy-click="triggerManualEmailSync()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-medium flex items-center gap-1.5 transition shadow-2xs cursor-pointer shrink-0" data-i18n-title="view.inbox.sync_title" title="Streams &amp; Postfächer synchronisieren">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="inbox-imap-spin-icon" className="lucide lucide-refresh-cw w-3 h-3 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
        <span data-i18n="view.inbox.sync" className="text-[11px] hidden sm:inline">Sync</span>
      </button>
    </div>
  </div>
  <div className="flex-1 min-h-0 w-full flex p-2 gap-2 overflow-hidden">
    <div id="inbox-catalog-col" className="w-[260px] min-w-[260px] max-w-[260px] h-full min-h-0 flex flex-col prof-panel-card p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs shrink-0 transition-all duration-200 overflow-hidden">
      <div id="inbox-catalog-collapsed-header" className="hidden flex flex-col items-center gap-2 pb-2 border-b border-[var(--border)] shrink-0 w-full">
        <button type="button" data-legacy-click="toggleInboxCatalogCollapse()" className="w-full py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-xs font-mono font-bold flex items-center justify-center cursor-pointer shadow-2xs" data-i18n-title="view.inbox.expand_title" title="Spalte ausklappen">
          ▶
        </button>
        <button type="button" data-legacy-click="triggerManualEmailSync()" className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition flex items-center justify-center cursor-pointer shadow-2xs" data-i18n-title="view.inbox.sync_short_title" title="Sync">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
        </button>
      </div>
      <div id="inbox-catalog-drafts-half" className="h-1/2 flex flex-col min-h-0 pb-1.5 overflow-hidden">
        <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs">✉️</span>
            <h4 data-i18n="view.inbox.drafts_title" className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)] truncate">E-Mail Freigaben</h4>
          </div>
          <div className="flex items-center gap-1">
            <span id="inbox-left-drafts-badge" className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
              0
            </span>
            <button type="button" data-legacy-click="loadEmailDrafts()" className="p-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" data-i18n-title="view.inbox.reload_drafts_title" title="Entwürfe neu laden">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
            </button>
          </div>
        </div>
        <div id="inbox-drafts-overview-list" className="flex-1 overflow-y-auto space-y-1.5 my-1.5 pr-0.5 min-h-0 custom-scrollbar w-full text-xs">
        </div>
      </div>
      <div id="inbox-catalog-pinned-half" className="h-1/2 flex flex-col min-h-0 pt-1.5 border-t border-[var(--border)] overflow-hidden">
        <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs">📌</span>
            <h4 data-i18n="view.inbox.pinned_title" className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)] truncate">Angepinnt</h4>
          </div>
          <div className="flex items-center gap-1">
            <span id="inbox-stream-count-badge" className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">
              0
            </span>
            <button type="button" id="btn-inbox-catalog-collapse" data-legacy-click="toggleInboxCatalogCollapse()" className="h-5 w-5 rounded border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-[9px] font-mono font-bold flex items-center justify-center cursor-pointer shadow-2xs" data-i18n-title="view.inbox.collapse_title" title="Spalte minimieren">
              ◀
            </button>
          </div>
        </div>
        <div id="inbox-stream-list" className="flex-1 overflow-y-auto space-y-1.5 my-1.5 pr-0.5 min-h-0 custom-scrollbar w-full text-xs">
        </div>
      </div>
    </div>
    <div className="flex-1 h-full min-h-0 flex flex-col min-w-0 overflow-hidden">
      <div className="flex-1 min-h-0 overflow-hidden relative">
        <div id="inbox-overview-container" className="grid grid-cols-4 gap-2.5 h-full min-h-0 overflow-hidden w-full hidden">
          <div id="inbox-col-webhook" className="min-w-0 border border-[var(--border)] bg-[var(--card)] rounded-2xl p-3 flex flex-col h-full min-h-0 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img src="/static/img/cadre_icons/inbox_webhooks.png" alt="Webhooks" className="w-5 h-5 object-contain shrink-0" />
                <h3 data-i18n="view.inbox.col_webhooks" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">WEBHOOKS</h3>
              </div>
              <span id="inbox-badge-webhook" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">0</span>
            </div>
            <div id="inbox-list-webhook" className="space-y-2 overflow-y-auto flex-1 pr-1 custom-scrollbar min-w-0">
              <div data-i18n="view.inbox.empty_webhooks" className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 text-center font-mono text-xs text-[var(--muted-foreground)]">Keine Webhooks</div>
            </div>
          </div>
          <div id="inbox-col-intern" className="min-w-0 border border-[var(--border)] bg-[var(--card)] rounded-2xl p-3 flex flex-col h-full min-h-0 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img src="/static/img/cadre_icons/inbox_intern.png" alt="Intern" className="w-5 h-5 object-contain shrink-0" />
                <h3 data-i18n="view.inbox.col_intern" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">INTERN</h3>
              </div>
              <span id="inbox-badge-intern" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">0</span>
            </div>
            <div id="inbox-list-intern" className="space-y-2 overflow-y-auto flex-1 pr-1 custom-scrollbar min-w-0">
              <div data-i18n="view.inbox.empty_intern" className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 text-center font-mono text-xs text-[var(--muted-foreground)]">Keine internen Meldungen</div>
            </div>
          </div>
          <div id="inbox-col-email" className="min-w-0 border border-[var(--border)] bg-[var(--card)] rounded-2xl p-3 flex flex-col h-full min-h-0 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img src="/static/img/cadre_icons/inbox_email.png" alt="E-Mail" className="w-5 h-5 object-contain shrink-0" />
                <h3 data-i18n="view.inbox.col_email" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">E-MAIL</h3>
              </div>
              <span id="inbox-badge-email" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">0</span>
            </div>
            <div id="inbox-list-email" className="space-y-2 overflow-y-auto flex-1 pr-1 custom-scrollbar min-w-0">
              <div data-i18n="view.inbox.empty_email" className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 text-center font-mono text-xs text-[var(--muted-foreground)]">Keine neuen E-Mails</div>
            </div>
          </div>
          <div id="inbox-col-messenger" className="min-w-0 border border-[var(--border)] bg-[var(--card)] rounded-2xl p-3 flex flex-col h-full min-h-0 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img src="/static/img/cadre_icons/inbox_messenger.png" alt="Messenger" className="w-5 h-5 object-contain shrink-0" />
                <h3 data-i18n="view.inbox.col_messenger" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">MESSENGER</h3>
              </div>
              <span id="inbox-badge-messenger" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">0</span>
            </div>
            <div id="inbox-list-messenger" className="space-y-2 overflow-y-auto flex-1 pr-1 custom-scrollbar min-w-0">
              <div data-i18n="view.inbox.empty_messenger" className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 text-center font-mono text-xs text-[var(--muted-foreground)]">Keine Messenger-Nachrichten</div>
            </div>
          </div>
        </div>
        <div id="inbox-split-container" className="flex gap-2.5 h-full min-h-0 overflow-hidden w-full hidden">
          <div className="w-[340px] min-w-[340px] max-w-[340px] h-full min-h-0 flex flex-col border border-[var(--border)] bg-[var(--card)] rounded-2xl p-3 shadow-xs shrink-0 overflow-hidden">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <img id="inbox-split-icon-img" src="/static/img/cadre_icons/inbox_webhooks.png" alt="" className="w-5 h-5 object-contain shrink-0" />
                <h3 data-i18n="view.inbox.col_postbox" id="inbox-split-title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">POSTFACH</h3>
              </div>
              <span id="inbox-split-badge" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">0</span>
            </div>
            <div id="inbox-split-list" className="space-y-2 overflow-y-auto flex-1 pr-1 custom-scrollbar min-w-0">
            </div>
          </div>
          <div className="flex-1 h-full min-h-0 flex flex-col border border-[var(--border)] bg-[var(--card)] rounded-2xl p-4 shadow-xs min-w-0 overflow-hidden">
            <div id="inbox-detail-empty" className="h-full flex flex-col items-center justify-center text-center p-8 text-[var(--muted-foreground)] font-mono text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-inbox w-12 h-12 mb-3 stroke-1 opacity-50" data-lucide-rendered="inbox"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>
              <p data-i18n="view.inbox.no_selection" className="font-bold text-sm text-[var(--foreground)] mb-1">Kein Eintrag ausgewählt</p>
              <p data-i18n="view.inbox.no_selection_hint" className="text-xs max-w-sm">Wähle eine Nachricht aus der Liste links, um den vollständigen Inhalt, JSON-Payloads oder E-Mails einzusehen.</p>
            </div>
            <div id="inbox-detail-content" className="hidden h-full flex flex-col min-h-0 overflow-hidden">
              <div className="pb-3 mb-3 border-b border-[var(--border)] shrink-0 space-y-2">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span data-i18n="view.inbox.kind_event" id="inbox-detail-badge" className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]">EVENT</span>
                      <span id="inbox-detail-date" className="text-xs font-mono text-[var(--muted-foreground)]"></span>
                      <div id="inbox-detail-color-picker" className="flex items-center gap-1 ml-2 px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)]"></div>
                    </div>
                    <h2 id="inbox-detail-title" className="text-base font-bold font-mono text-[var(--foreground)] break-words"></h2>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button id="inbox-detail-pin-btn" data-legacy-click="toggleCurrentInboxDetailPin()" data-i18n-title="view.inbox.pin_title" title="An Schwarzes Brett heften" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs flex items-center justify-center transition cursor-pointer">
                      <span className="text-sm">📌</span>
                    </button>
                    <button id="inbox-detail-task-btn" data-legacy-click="convertCurrentInboxDetailToTask()" data-i18n-title="view.inbox.delegate_title" title="Als Aufgabe an Agenten delegieren" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-medium flex items-center gap-1 transition cursor-pointer">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
                      <span data-i18n="view.inbox.create_task" className="hidden sm:inline">Task erstellen</span>
                    </button>
                    <button id="inbox-detail-copy-btn" data-legacy-click="copyInboxDetailText()" data-i18n-title="view.inbox.copy_title" title="Text in Zwischenablage kopieren" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs flex items-center justify-center transition cursor-pointer">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                    </button>
                    <button id="inbox-detail-analyze-btn" data-legacy-click="analyzeInboxDetailInChat()" data-i18n-title="view.inbox.analyze_console" title="In Master Console analysieren" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold text-white dark:text-zinc-950 flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 transition shadow-xs cursor-pointer">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                      <span data-i18n="view.inbox.open_console" className="hidden sm:inline">In Konsole</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-[var(--muted-foreground)] bg-[var(--secondary)]/40 p-2.5 rounded-xl border border-[var(--border)]">
                  <div className="flex items-center gap-1.5">
                    <strong data-i18n="view.inbox.from_label" className="text-[var(--foreground)]">Von:</strong> 
                    <span id="inbox-detail-sender"></span>
                    <button type="button" id="inbox-sender-trust-btn" data-legacy-click="toggleCurrentSenderTrust(event)" className="px-1.5 py-0.5 rounded text-[10px] font-bold font-mono transition cursor-pointer flex items-center gap-1 bg-zinc-500/10 text-zinc-400 border border-zinc-500/20 hover:border-zinc-400 select-none shadow-2xs" data-i18n-title="view.inbox.trust_title" title="Klicken, um diesen Absender als vertrauenswürdig [T] einzustufen (Dual-LLM Quarantäne Bypass)">
                      <span className="font-bold">T</span>
                      <span data-i18n="view.inbox.quarantine_badge" id="inbox-sender-trust-label" className="text-[9px] uppercase">Quarantäne</span>
                    </button>
                  </div>
                  <div id="inbox-detail-path-wrap" className="truncate max-w-sm"><strong data-i18n="view.inbox.source_label" className="text-[var(--foreground)]">Quelle:</strong> <span id="inbox-detail-path" className="truncate"></span></div>
                </div>
              </div>
              <div id="inbox-detail-html-toggle-wrap" className="hidden flex items-center justify-end mb-2 shrink-0">
                <div className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[10px] font-mono">
                  <button data-i18n="view.inbox.tab_html" id="inbox-btn-view-html" data-legacy-click="setInboxDetailBodyMode('html')" className="px-2.5 py-0.5 rounded font-bold bg-[var(--card)] text-blue-600 dark:text-blue-400 shadow-2xs">HTML</button>
                  <button data-i18n="view.inbox.tab_text" id="inbox-btn-view-text" data-legacy-click="setInboxDetailBodyMode('text')" className="px-2.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Text</button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5 custom-scrollbar">
                <div id="inbox-detail-body-html" className="hidden w-full h-full min-h-[350px]">
                  <iframe id="inbox-detail-iframe" sandbox="" className="w-full h-full min-h-[400px] border-none rounded bg-white text-black"></iframe>
                </div>
                <pre id="inbox-detail-body-text" className="select-text font-mono text-xs whitespace-pre-wrap leading-relaxed m-0 text-[var(--foreground)]"></pre>
              </div>
            </div>
          </div>
        </div>
        <div id="inbox-approvals-container" className="flex-1 h-full min-h-0 flex flex-col border border-[var(--border)] bg-[var(--card)] rounded-2xl p-4 shadow-xs min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-3 border-b border-[var(--border)] gap-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-5 h-5 text-amber-500" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold font-mono uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2 flex-wrap">
                  <span data-i18n="view.inbox.approvals_title">E-Mail Freigabe-Queue</span>
                  <span data-i18n="view.inbox.hitl_badge" id="inbox-approvals-badge-status" className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">HITL-Gate aktiv</span>
                </h3>
                <p data-i18n="view.inbox.approvals_desc" className="text-[11px] font-mono text-[var(--muted-foreground)] truncate">Menschliche Freigabe für KI-generierte E-Mails · GoBD-konforme SHA-256 Hash-Kette</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[10px] font-mono">
                <button data-i18n="view.inbox.filter_all" type="button" data-legacy-click="filterDraftsTable('all')" id="btn-draft-filter-all" className="px-2.5 py-1 rounded font-bold bg-[var(--card)] text-[var(--foreground)] shadow-2xs cursor-pointer">Alle</button>
                <button data-i18n="view.inbox.filter_pending" type="button" data-legacy-click="filterDraftsTable('pending')" id="btn-draft-filter-pending" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer">Ausstehend</button>
                <button data-i18n="view.inbox.filter_approved" type="button" data-legacy-click="filterDraftsTable('approved')" id="btn-draft-filter-approved" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer">Freigegeben</button>
                <button data-i18n="view.inbox.filter_snoozed" type="button" data-legacy-click="filterDraftsTable('snoozed')" id="btn-draft-filter-snoozed" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer">Zurückgestellt</button>
                <button data-i18n="view.inbox.filter_discarded" type="button" data-legacy-click="filterDraftsTable('rejected')" id="btn-draft-filter-rejected" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer">Verworfen</button>
              </div>
              <button type="button" data-legacy-click="loadEmailDrafts()" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="view.inbox.reload_drafts_title" title="Entwürfe neu laden">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto pr-1 custom-scrollbar min-h-0">
            <div id="inbox-approvals-table" className="space-y-2.5">
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div id="inbox-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="inbox-modal-title">
    <div className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-2 truncate">
          <span data-i18n="view.inbox.kind_event" id="inbox-modal-badge" className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]">EVENT</span>
          <h3 data-i18n="view.inbox.message_title" id="inbox-modal-title" className="text-xs font-bold font-mono uppercase text-[var(--foreground)] truncate">Nachricht</h3>
        </div>
        <button data-legacy-click="closeInboxModal()" className="p-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--card)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4 text-[var(--foreground)]" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-[var(--border)] bg-[var(--secondary)]/40 text-xs font-mono">
        <div id="inbox-modal-meta" className="text-[11px] text-[var(--muted-foreground)] truncate max-w-xs sm:max-w-md"></div>
        <div className="flex items-center gap-2">
          <div id="inbox-modal-color-picker" className="flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)]"></div>
          <button id="inbox-modal-pin-btn" data-legacy-click="toggleModalInboxPin()" data-i18n-title="view.inbox.pin_title" title="An Schwarzes Brett heften" className="p-1 rounded border border-[var(--border)] hover:bg-[var(--card)] text-xs cursor-pointer">📌</button>
          <div id="inbox-modal-view-toggle" className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[10px] shrink-0">
            <button data-i18n="view.inbox.view_formatted" id="inbox-modal-btn-formatted" data-legacy-click="setInboxModalViewMode('formatted')" className="px-2.5 py-1 rounded font-semibold bg-[var(--card)] text-[var(--foreground)] shadow-2xs transition cursor-pointer">Formatierte Ansicht</button>
            <button data-i18n="view.inbox.view_raw" id="inbox-modal-btn-raw" data-legacy-click="setInboxModalViewMode('raw')" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer">Rohdaten</button>
          </div>
        </div>
      </div>
      <div className="px-5 py-4 overflow-y-auto flex-1 text-xs space-y-3 custom-scrollbar bg-[var(--card)] min-h-[300px]">
        <div id="inbox-modal-formatted" className="space-y-3"></div>
        <pre id="inbox-modal-raw" className="hidden p-3.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/50 text-[var(--foreground)] font-mono text-xs whitespace-pre-wrap leading-relaxed m-0 select-text overflow-x-auto"></pre>
      </div>
      <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border)] bg-[var(--secondary)]/50">
        <div className="flex items-center gap-2">
          <button data-i18n="view.inbox.close" data-legacy-click="closeInboxModal()" className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium text-[var(--foreground)] transition cursor-pointer">Schliessen</button>
          <button data-legacy-click="convertModalInboxToTask()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium text-[var(--foreground)] transition cursor-pointer flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            <span data-i18n="view.inbox.create_task">Task erstellen</span>
          </button>
        </div>
        <button id="inbox-modal-analyze-btn" className="px-4 py-1.5 rounded-lg text-xs font-mono font-bold text-white dark:text-zinc-950 flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 transition shadow-xs cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
          <span data-i18n="view.inbox.analyze_console">In Master Console analysieren</span>
        </button>
      </div>
    </div>
  </div>
  <div id="modal-email-draft-review" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-3 sm:p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-email-draft-review-heading-6eurx">
    <div className="w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-2.5 truncate">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
          <span data-i18n="view.inbox.draft_badge" id="modal-draft-badge" className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-[var(--background)] border border-[var(--border)] text-amber-500">DRAFT</span>
          <h3 data-i18n="view.inbox.draft_title" className="text-xs sm:text-sm font-bold font-mono uppercase text-[var(--foreground)] truncate" id="modal-email-draft-review-heading-6eurx">E-Mail Entwurf prüfen &amp; freigeben</h3>
        </div>
        <button data-legacy-click="closeDraftReviewModal()" className="p-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--card)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="px-5 py-2.5 border-b border-[var(--border)] bg-[var(--secondary)]/40 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span><strong data-i18n="view.inbox.agent_label">Agent:</strong> <span id="modal-draft-agent" className="text-[var(--foreground)]"></span></span>
          <span><strong data-i18n="view.inbox.created_label">Erstellt:</strong> <span id="modal-draft-created" className="text-[var(--muted-foreground)]"></span></span>
          <span id="modal-draft-task-wrap" className="hidden"><strong data-i18n="view.inbox.task_label">Task:</strong> <span id="modal-draft-task" className="text-sky-500"></span></span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px]">
          <span data-i18n="view.inbox.gobd_hash_label" className="text-[var(--muted-foreground)]">GoBD-Hash:</span>
          <code id="modal-draft-hash" className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] font-mono text-[9.5px] text-emerald-600 dark:text-emerald-400 select-all" data-i18n-title="view.inbox.hash_title" title="Kryptografischer Hash-Prüfpfad"></code>
        </div>
      </div>
      <div className="px-5 py-4 overflow-y-auto flex-1 space-y-3.5 custom-scrollbar bg-[var(--card)] text-xs">
        <input type="hidden" id="modal-draft-id-hidden" value="" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label data-i18n="view.inbox.field_recipient" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Empfänger (An:)</label>
            <input type="email" id="modal-draft-recipient" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none" />
          </div>
          <div>
            <label data-i18n="view.inbox.field_sender" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Absender</label>
            <input type="text" id="modal-draft-sender" readOnly className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 text-[var(--muted-foreground)] font-mono text-xs cursor-not-allowed" />
          </div>
        </div>
        <div>
          <label data-i18n="view.inbox.field_subject" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Betreff</label>
          <input type="text" id="modal-draft-subject" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs font-semibold focus:ring-1 focus:ring-amber-500 focus:outline-none" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label data-i18n="view.inbox.field_body" className="text-[11px] font-mono font-bold text-[var(--muted-foreground)]">E-Mail Text (Direkt editierbar)</label>
            <span data-i18n="view.inbox.edit_notice" className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">✓ Manuelle Bearbeitung wird GoBD-protokolliert</span>
          </div>
          <textarea id="modal-draft-body" rows={10} className="w-full p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs leading-relaxed focus:ring-1 focus:ring-amber-500 focus:outline-none custom-scrollbar select-text"></textarea>
        </div>
        <div id="modal-draft-regen-box" className="hidden p-3 rounded-xl border border-purple-500/30 bg-purple-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-purple-600 dark:text-purple-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
              <span data-i18n="view.inbox.regen_label">Instruktionen an Agenten zur Neu-Generierung</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftRegenBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <p data-i18n="view.inbox.regen_hint" className="text-[11px] font-mono text-[var(--muted-foreground)]">Beschreibe, was geändert oder ergänzt werden soll (z.B. "Tonalität sachlicher fassen, Frist auf 14 Tage verkürzen"):</p>
          <div className="flex gap-2">
            <input type="text" id="modal-draft-regen-prompt" data-i18n-placeholder="view.inbox.ph_regen" placeholder="Feedback an den Agenten..." className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:outline-none" />
            <button data-i18n="view.inbox.regenerate" type="button" data-legacy-click="submitDraftRegenerate()" className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-mono font-bold text-xs shadow-xs cursor-pointer">Neu generieren</button>
          </div>
        </div>
        <div id="modal-draft-reject-box" className="hidden p-3 rounded-xl border border-red-500/30 bg-red-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-red-600 dark:text-red-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-triangle w-3.5 h-3.5" data-lucide-rendered="alert-triangle"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
              <span data-i18n="view.inbox.discard_section">Entwurf verwerfen (Audit-Grund angeben)</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftRejectBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <div className="flex gap-2">
            <input type="text" id="modal-draft-reject-reason" data-i18n-placeholder="view.inbox.ph_discard_reason" placeholder="Grund für die Ablehnung (z.B. Veraltet, Falscher Empfänger)..." className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:outline-none" />
            <button data-i18n="view.inbox.discard_confirm" type="button" data-legacy-click="submitDraftReject()" className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-mono font-bold text-xs shadow-xs cursor-pointer">Unwiderruflich verwerfen</button>
          </div>
        </div>
        <div id="modal-draft-snooze-box" className="hidden p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-3.5 h-3.5" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
              <span data-i18n="view.inbox.snooze_section">Zurückstellen (Snooze)</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftSnoozeBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
            <button data-i18n="view.inbox.snooze_1h" type="button" data-legacy-click="submitDraftSnooze(1)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+1 Stunde</button>
            <button data-i18n="view.inbox.snooze_4h" type="button" data-legacy-click="submitDraftSnooze(4)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+4 Stunden</button>
            <button data-i18n="view.inbox.snooze_24h" type="button" data-legacy-click="submitDraftSnooze(24)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+24 Stunden (Morgen)</button>
            <button data-i18n="view.inbox.snooze_3d" type="button" data-legacy-click="submitDraftSnooze(72)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+3 Tage</button>
          </div>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between px-5 py-3 border-t border-[var(--border)] bg-[var(--secondary)]/50 gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button type="button" data-legacy-click="toggleDraftRejectBox()" className="px-2.5 py-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.discard_title" title="5. Entwurf abbrechen oder löschen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            <span data-i18n="view.inbox.discard">Verwerfen</span>
          </button>
          <button type="button" data-legacy-click="toggleDraftSnoozeBox()" className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.snooze_title" title="3. Später erinnern">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-3.5 h-3.5" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
            <span data-i18n="view.inbox.snooze">Später erinnern</span>
          </button>
          <button type="button" data-legacy-click="toggleDraftRegenBox()" className="px-2.5 py-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.regenerate_title" title="4. Durch KI überarbeiten lassen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
            <span data-i18n="view.inbox.regenerate">Neu generieren</span>
          </button>
        </div>
        <div className="flex items-center gap-2 justify-end">
          <button type="button" data-legacy-click="submitDraftSaveEdits()" className="px-3 py-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.save_title" title="2. Text &amp; Empfänger speichern">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
            <span data-i18n="view.inbox.save">Speichern</span>
          </button>
          <button type="button" data-legacy-click="submitDraftApproveAndSend()" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition shadow-md" data-i18n-title="view.inbox.approve_title" title="1. Freigeben &amp; E-Mail absenden">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
            <span data-i18n="view.inbox.approve_send">Freigeben &amp; Senden</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
