// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ShowroomWebAppsSubView() {
  return (
    <>
<div id="view-showroom" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <div id="showroom-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1 pr-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 data-i18n="view.showroom.title" id="showroom-main-title" className="text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Showroom · Explorer</h2>
          <button data-i18n-title="view.showroom.title_help" type="button" data-legacy-click="openContextHelp('showroom')" title="Hilfe zum Showroom" className="w-4 h-4 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 self-start" style={{ marginTop: '-2px' }} data-archon-styled="1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="showroom-total-badge" className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
            <span id="showroom-projects-count-badge">0 Projekte</span>
          </span>
        </div>
        <div data-i18n="view.showroom.subtitle" id="showroom-main-subtitle" className="text-xs text-[var(--muted-foreground)] font-medium truncate">Dateibaumstruktur nach Windows Explorer: Zwischenberichte, Medien &amp; Endprodukte</div>
      </div>
    </div>
    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 h-full py-0.5 overflow-x-auto overflow-y-hidden custom-scrollbar">
      <button data-i18n-title="view.showroom.title_tab_all" type="button" id="showroom-tab-btn-all" data-legacy-click="filterShowroomCategory('all')" className="showroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Gesamten Dateibaum anzeigen">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/explorer.png?v=3" alt="Explorer" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.showroom.tab_all" className="showroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Explorer</span>
      </button>
      <button data-i18n-title="view.showroom.title_tab_reports" type="button" id="showroom-tab-btn-berichte" data-legacy-click="filterShowroomCategory('zwischenberichte')" className="showroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="01_Zwischenberichte fokussieren">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/berichte.png?v=3" alt="Berichte" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.showroom.tab_reports" className="showroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Berichte</span>
      </button>
      <button data-i18n-title="view.showroom.title_tab_media" type="button" id="showroom-tab-btn-medien" data-legacy-click="filterShowroomCategory('medien')" className="showroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="02_Medien fokussieren">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/medien.png?v=3" alt="Medien" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.showroom.tab_media" className="showroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Medien</span>
      </button>
      <button data-i18n-title="view.showroom.title_tab_products" type="button" id="showroom-tab-btn-endprodukte" data-legacy-click="filterShowroomCategory('endprodukte')" className="showroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="03_Endprodukte fokussieren">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/endprodukte.png?v=3" alt="Endprodukte" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.showroom.tab_products" className="showroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Endprodukte</span>
      </button>
      <button data-i18n-title="view.showroom.title_tab_apps" type="button" id="showroom-tab-btn-apps" data-legacy-click="filterShowroomCategory('apps')" className="showroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Lokale Web-Apps &amp; Webshops testen">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 bg-sky-500/10 rounded-xl border border-sky-500/20">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layout-grid w-6 h-6 text-sky-500" data-lucide-rendered="layout-grid"><rect width={7} height={7} x="3" y="3" rx="1" /><rect width={7} height={7} x="14" y="3" rx="1" /><rect width={7} height={7} x="14" y="14" rx="1" /><rect width={7} height={7} x="3" y="14" rx="1" /></svg>
        </div>
        <span data-i18n="view.showroom.tab_apps" className="showroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Web-Apps</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
    <div className="hidden" aria-hidden="true">
      <img id="showroom-main-header-img" src="/static/img/cadre_icons/explorer.png?v=2026111113" alt="" />
      <div id="showroom-main-header-avatar"></div>
    </div>
  </div>
  <div className="flex-1 min-h-0 w-full flex p-2 gap-2 overflow-hidden">
    <div id="showroom-catalog-col" className="w-[260px] min-w-[260px] max-w-[260px] h-full min-h-0 flex flex-col justify-between prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs shrink-0 transition-all duration-200">
      <div className="shrink-0 pb-2 border-b border-[var(--border)] space-y-2">
        <div className="h-9 flex items-center justify-between">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-tree w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" data-lucide-rendered="folder-tree"><path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" /><path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" /><path d="M3 5a2 2 0 0 0 2 2h3" /><path d="M3 3v13a2 2 0 0 0 2 2h3" /></svg>
            <h3 data-i18n="view.showroom.tree_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">Projekt-Explorer</h3>
          </div>
          <button data-i18n-title="view.showroom.title_help" type="button" data-legacy-click="openContextHelp('showroom')" title="Hilfe zum Showroom" className="w-5 h-5 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
        </div>
        <div className="relative w-full">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input data-i18n-placeholder="view.showroom.ph_tree_search" type="text" id="showroom-tree-filter" data-legacy-input="filterShowroomTree(this.value)" placeholder="Dateien oder Projekte suchen..." className="w-full text-xs font-mono rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] pl-8 pr-2.5 py-1.5 outline-none focus:border-zinc-500 shadow-2xs" />
        </div>
      </div>
      <div id="showroom-tree-container" className="flex-1 overflow-y-auto pr-1 py-1.5 space-y-1 font-mono text-xs select-none custom-scrollbar min-h-0"><div className="p-4 text-center text-xs text-[var(--muted-foreground)] italic">Keine Projekte in Obsidian /Projects gefunden.</div></div>
      <div className="pt-2 shrink-0 border-t border-[var(--border)] flex items-center justify-between">
        <button data-i18n-title="view.showroom.title_refresh" type="button" data-legacy-click="loadShowroomView(true)" title="Projekt-Explorer aktualisieren" className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-mono font-medium flex items-center gap-1.5 transition shadow-2xs cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
          <span data-i18n="view.showroom.action_sync">Sync</span>
        </button>
        <span className="text-[10px] font-mono text-[var(--muted-foreground)] truncate">
          01_PROJEKTE
        </span>
      </div>
    </div>
    <div id="showroom-main-area" className="flex-1 h-full min-h-0 flex flex-col min-w-0 overflow-hidden">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 sm:p-4 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between pb-3 border-b border-[var(--border)] gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="showroom-file-icon" className="lucide lucide-file-text w-4 h-4 text-zinc-500 shrink-0" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
            <div className="truncate">
              <div id="showroom-file-name" className="text-xs font-bold font-mono text-[var(--foreground)] truncate">Keine Datei ausgewählt</div>
              <div id="showroom-file-breadcrumb" className="text-[10px] font-mono text-[var(--muted-foreground)] truncate">Wähle links im Explorer einen Zwischenbericht, Medien oder ein Endprodukt</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <div id="showroom-md-toggle-group" className="hidden inline-flex rounded-md border border-[var(--border)] bg-[var(--background)] p-0.5">
              <button data-i18n="view.showroom.md_mode_render" data-i18n-title="view.showroom.title_md_mode_render" id="btn-md-mode-render" data-legacy-click="setShowroomMarkdownMode('render')" title="Formatierte Markdown-Ansicht" className="px-2 py-1 text-[10px] font-mono font-medium rounded bg-[var(--card)] text-[var(--foreground)] shadow-xs">Formatiert</button>
              <button data-i18n="view.showroom.md_mode_raw" data-i18n-title="view.showroom.title_md_mode_raw" id="btn-md-mode-raw" data-legacy-click="setShowroomMarkdownMode('raw')" title="Roher Quelltext" className="px-2 py-1 text-[10px] font-mono font-medium rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Quelltext</button>
              <button data-i18n="view.showroom.md_mode_html" data-i18n-title="view.showroom.title_md_mode_html" id="btn-md-mode-html" data-legacy-click="setShowroomMarkdownMode('html')" title="Formatiertes HTML (Word-kompatibel)" className="px-2 py-1 text-[10px] font-mono font-bold rounded text-blue-600 dark:text-blue-400 hover:text-[var(--foreground)]">HTML</button>
            </div>
            <button data-i18n-title="view.showroom.title_sandbox_run" id="btn-showroom-run" data-legacy-click="runShowroomCodeSandbox()" title="Code in isolierter Sandbox ausführen" className="hidden px-2 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-play w-3.5 h-3.5 text-emerald-500 fill-emerald-500" data-lucide-rendered="play"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></svg>
              <span data-i18n="view.showroom.action_sandbox_run">Sandbox Run</span>
            </button>
            <button data-i18n-title="view.showroom.title_copy" id="btn-showroom-copy" data-legacy-click="copyCurrentFileContent()" title="Inhalt in Zwischenablage kopieren" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center justify-center transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
            </button>
            <button data-i18n-title="view.showroom.title_download" id="btn-showroom-download" data-legacy-click="downloadCurrentShowroomFile()" title="Datei herunterladen" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center justify-center transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
            </button>
            <button data-i18n-title="view.showroom.title_delete" id="btn-showroom-delete" data-legacy-click="deleteCurrentShowroomFile()" title="In den Papierkorb verschieben" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5 text-red-500" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            </button>
            <button data-i18n-title="view.showroom.title_restore" id="btn-showroom-restore" data-legacy-click="restoreCurrentShowroomFile()" title="Aus Papierkorb wiederherstellen" className="hidden p-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 flex items-center justify-center transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-undo-2 w-3.5 h-3.5 text-emerald-600" data-lucide-rendered="undo-2"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></svg>
            </button>
            <button data-i18n-title="view.showroom.title_purge" id="btn-showroom-purge" data-legacy-click="purgeCurrentShowroomFile()" title="Endgültig vernichten" className="hidden p-1.5 rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 flex items-center justify-center transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x-circle w-3.5 h-3.5 text-red-600" data-lucide-rendered="x-circle"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
            </button>
          </div>
        </div>
        <div id="showroom-viewer-container" className="flex-1 min-h-0 overflow-y-auto mt-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 relative custom-scrollbar">
          <div id="showroom-viewer-placeholder" className="h-full flex flex-col items-center justify-center text-center p-8 text-[var(--muted-foreground)]">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-search w-12 h-12 mb-3 stroke-[1.25] text-zinc-400" data-lucide-rendered="folder-search"><path d="M10.7 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v4.1" /><path d="m21 21-1.9-1.9" /><circle cx="17" cy="17" r="3" /></svg>
            <div data-i18n="view.showroom.placeholder_no_file" className="text-sm font-semibold font-mono text-[var(--foreground)] mb-1">Keine Datei ausgewählt</div>
            <div data-i18n="view.showroom.placeholder_hint" className="text-xs font-mono max-w-md">Klicke links auf ein Projekt und öffne Zwischenberichte, Medien oder Endprodukte, um die Vorschau zu laden.</div>
          </div>
          <div id="showroom-viewer-markdown" className="hidden select-text text-xs leading-relaxed max-w-none prose dark:prose-invert showroom-markdown-view">
          </div>
          <pre id="showroom-viewer-raw" className="hidden select-text font-mono text-xs whitespace-pre-wrap leading-relaxed m-0 text-[var(--foreground)]"></pre>
          <div id="showroom-viewer-html-panel" className="hidden select-text text-xs leading-relaxed max-w-none">
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-[var(--border)] bg-[var(--card)] p-2 rounded">
              <span data-i18n="view.showroom.html_panel_title" className="text-[10px] font-mono text-[var(--muted-foreground)]">Formatiertes HTML (Word-kompatibel)</span>
              <button data-legacy-click="copyCurrentHtmlContent()" className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-mono flex items-center gap-1 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3 h-3 text-blue-500" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                <span data-i18n="view.showroom.action_copy_html">HTML Kopieren</span>
              </button>
            </div>
            <div id="showroom-viewer-html-content" className="p-3 bg-white text-zinc-900 rounded border border-zinc-200"></div>
          </div>
          <div id="showroom-viewer-image" className="hidden h-full flex flex-col items-center justify-center p-4">
            <img data-i18n-title="view.showroom.title_image_zoom" id="showroom-img-elem" src="" alt="Vorschau" className="max-h-[70vh] max-w-full rounded shadow-md border border-[var(--border)] object-contain cursor-zoom-in" data-legacy-dblclick="openShowroomImageModal(this.src)" title="Doppelklick für Vollansicht" />
            <div data-i18n="view.showroom.image_hint" className="text-[11px] font-mono text-[var(--muted-foreground)] mt-2">Tipp: Doppelklick für Großansicht</div>
          </div>
          <div id="showroom-viewer-iframe-wrap" className="hidden h-full flex flex-col">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border)]">
              <span data-i18n="view.showroom.iframe_title" className="text-xs font-mono text-[var(--muted-foreground)]">Interaktive HTML / Web-App Vorschau</span>
              <button data-legacy-click="openCurrentIframeNewTab()" className="text-xs font-mono underline hover:text-[var(--foreground)] flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg> Im neuen Tab öffnen
              </button>
            </div>
            <iframe id="showroom-viewer-iframe" src="about:blank" sandbox="allow-scripts allow-forms" className="flex-1 w-full h-[65vh] border-none rounded bg-white"></iframe>
          </div>
        </div>
        <div id="showroom-sandbox-console" className="hidden mt-3 rounded-xl border border-[var(--border)] bg-slate-950 text-slate-100 p-3.5 font-mono text-xs shadow-lg space-y-2 shrink-0">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <span id="showroom-sandbox-dot" className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span data-i18n="view.showroom.sandbox_output_title" className="text-[11px] font-bold tracking-tight text-slate-300">Sandbox Terminal Output</span>
              <span id="showroom-sandbox-duration" className="px-1.5 py-0.2 rounded text-[9px] bg-slate-800 text-slate-400">0 ms</span>
            </div>
            <button type="button" data-legacy-click="document.getElementById('showroom-sandbox-console').classList.add('hidden')" className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-3.5 h-3.5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            </button>
          </div>
          <pre id="showroom-sandbox-output" className="max-h-48 overflow-y-auto whitespace-pre-wrap text-slate-200 text-[11.5px] leading-relaxed custom-scrollbar select-text"></pre>
        </div>
        <div id="showroom-toast" className="hidden mt-2 p-2 rounded text-xs font-mono border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] text-center transition-all"></div>
      </div>
    </div>
  </div>
  <div id="showroom-html-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="showroom-html-modal-heading-yoqym">
    <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-xl p-5 w-[92vw] max-w-4xl h-[88vh] flex flex-col shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-code w-4 h-4 text-blue-500" data-lucide-rendered="file-code"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 12.5 8 15l2 2.5" /><path d="m14 12.5 2 2.5-2 2.5" /></svg>
          <h3 data-i18n="view.showroom.modal_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]" id="showroom-html-modal-heading-yoqym">HTML VORSCHAU &amp; WORD-EXPORT</h3>
        </div>
        <button data-legacy-click="closeShowroomHtmlModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex items-center justify-between py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 my-2 rounded">
        <span data-i18n="view.showroom.modal_sub" className="text-[11px] font-mono text-[var(--muted-foreground)]">Formatiertes HTML für Microsoft Word &amp; Outlook</span>
        <div className="flex items-center gap-2">
          <button data-legacy-click="copyHtmlForWord()" className="px-3 py-1.5 rounded text-xs font-mono font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 flex items-center gap-1.5 transition cursor-pointer shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clipboard-copy w-3.5 h-3.5" data-lucide-rendered="clipboard-copy"><rect width={8} height={4} x="8" y="2" rx="1" ry="1" /><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /><path d="M16 4h2a2 2 0 0 1 2 2v4" /><path d="M21 14H11" /><path d="m15 10-4 4 4 4" /></svg>
            <span data-i18n="view.showroom.action_copy_word">In Zwischenablage (Word-kompatibel) kopieren</span>
          </button>
          <button data-legacy-click="downloadHtmlFile()" className="px-2.5 py-1.5 rounded text-xs font-mono font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] flex items-center gap-1 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg>
            <span data-i18n="view.showroom.action_save_html">HTML speichern</span>
          </button>
        </div>
      </div>
      <div id="showroom-html-preview-body" className="flex-1 overflow-y-auto p-4 rounded border border-[var(--border)] bg-white text-zinc-900 font-sans text-sm leading-normal select-text custom-scrollbar">
      </div>
      <div id="showroom-html-toast" className="hidden mt-2 p-1.5 rounded text-xs font-mono bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-center"></div>
    </div>
  </div>
  <div id="showroom-image-modal" role="dialog" aria-modal="true" data-legacy-click="closeShowroomImageModal()" className="hidden fixed inset-0 flex items-center justify-center p-4 cursor-zoom-out archon-modal-layer archon-modal-shade" aria-hidden="true" aria-label="showroom-image-modal">
    <img id="showroom-modal-img" src="" alt="Vollbild" className="max-h-[90vh] max-w-[90vw] object-contain rounded-lg shadow-2xl" />
  </div>
</div>
    </>
  );
}
