// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function LibraryAnythingllmSubView() {
  return (
    <>
<div id="view-library" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="library-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="hidden" aria-hidden="true">
        <img id="library-main-header-img" src="/static/img/cadre_icons/library_rag.png" alt="Bibliothek" className="hidden" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 data-i18n="view.library.title" id="library-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Zentralbibliothek · AnythingLLM (RAG)</h2>
          <button data-i18n-title="view.library.title_help" type="button" data-legacy-click="openContextHelp('library')" title="Hilfe zur Zentralbibliothek" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span data-i18n="view.library.badge_vault_active" id="library-total-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">Vault Aktiv</span>
        </div>
        <div data-i18n="view.library.subtitle" id="library-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">AnythingLLM Neural Search, Vector Embeddings &amp; Wissensabfragen</div>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button data-i18n-title="view.library.title_tab_rag" type="button" id="library-tab-btn-rag" data-legacy-click="switchLibrarySubTab('rag')" className="library-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="AnythingLLM RAG Vektor-Wissensbasis">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/library_rag.png" alt="AnythingLLM RAG" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.library.tab_rag" className="library-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">AnythingLLM</span>
      </button>
      <button data-i18n-title="view.library.title_tab_erfasser" type="button" id="library-tab-btn-erfasser" data-legacy-click="switchLibrarySubTab('erfasser')" className="library-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Dokumenten-Erfassungsmodul &amp; OCR">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/library_erfasser.png" alt="Erfassungsmodul" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.library.tab_erfasser" className="library-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Erfasser</span>
      </button>
      <button data-i18n-title="view.library.title_tab_vault" type="button" id="library-tab-btn-vault" data-legacy-click="switchLibrarySubTab('vault')" className="library-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Obsidian Vault Dateibaum &amp; Notizen">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/library_vault.png" alt="Obsidian Vault" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.library.tab_vault" className="library-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Obsidian</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div id="library-main-area" className="flex-1 h-full min-h-0 flex flex-col p-2 gap-2 min-w-0 overflow-hidden w-full">
      <main id="library-subtab-rag" className="flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
        <div className="h-10 px-3.5 border-b border-[var(--border)] bg-[var(--card)]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
            <span data-i18n="view.library.rag_engine" className="text-xs font-mono font-bold text-[var(--foreground)] truncate">AnythingLLM Vektor-Engine</span>
            <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 font-semibold">
              Port 3001
            </span>
            <span className="hidden md:inline-flex px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
              Workspace: ARCHON (6.478 Docs)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button data-i18n-title="view.library.title_reload" type="button" data-legacy-click="reloadLibraryIframe()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-medium flex items-center gap-1.5 transition cursor-pointer shadow-xs" title="AnythingLLM Iframe neu laden">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              <span data-i18n="view.library.action_reload" className="hidden sm:inline">Neu laden</span>
            </button>
            <a data-i18n-title="view.library.title_external" id="library-rag-external-link" href="http://127.0.0.1:3001/workspace/mein-workspace" target="_blank" rel="noopener noreferrer" className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-medium flex items-center gap-1.5 transition cursor-pointer shadow-xs" title="AnythingLLM direkt in neuem Tab öffnen">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3.5 h-3.5 text-sky-500" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
              <span data-i18n="view.library.action_open_tab" className="hidden sm:inline">In neuem Tab öffnen</span>
            </a>
          </div>
        </div>
        <div className="relative flex-1 w-full h-full min-h-0 bg-[var(--background)]">
          <iframe data-i18n-title="view.library.title_iframe" id="anythingllm-iframe" src="http://127.0.0.1:3001/workspace/mein-workspace" className="w-full h-full flex-1 border-none" title="AnythingLLM Knowledge Base" allow="clipboard-read; clipboard-write"></iframe>
        </div>
      </main>
      <main id="library-subtab-erfasser" className="hidden flex-1 flex flex-col min-h-0 space-y-3 overflow-y-auto pr-1 custom-scrollbar">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] text-xs font-mono">
              <span data-i18n="view.library.hub_hr">HR &amp; AGENTEN</span>
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-users w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="users"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></svg>
            </div>
            <div className="text-sm font-bold font-mono my-0.5 text-[var(--foreground)]">00_HR_Agenten</div>
            <div data-i18n="view.library.hub_hr_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">48 Personalakten &amp; SOUL-Direktiven</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] text-xs font-mono">
              <span data-i18n="view.library.hub_lib">WISSENSBIBLIOTHEK</span>
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-book w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="book"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" /></svg>
            </div>
            <div className="text-sm font-bold font-mono my-0.5 text-[var(--foreground)]" id="lib-hub-books-count-sub">02_Wissensbibliothek</div>
            <div data-i18n="view.library.hub_lib_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">DIN-Normen, B-Pläne &amp; OCR-Bücher</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] text-xs font-mono">
              <span data-i18n="view.library.hub_logs">PROTOKOLLE</span>
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clipboard-list w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="clipboard-list"><rect width={8} height={4} x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" /></svg>
            </div>
            <div className="text-sm font-bold font-mono my-0.5 text-[var(--foreground)]">Protokolle/</div>
            <div data-i18n="view.library.hub_logs_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">Sitzungen, Aufgaben &amp; Change-Logs</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
            <div className="flex items-center justify-between text-[var(--muted-foreground)] text-xs font-mono">
              <span data-i18n="view.library.hub_synth">SYNTHESEN</span>
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
            </div>
            <div className="text-sm font-bold font-mono my-0.5 text-[var(--foreground)]">00_Notebook_Synthesen</div>
            <div data-i18n="view.library.hub_synth_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">Grounded Retrieval Erkenntnisse</div>
          </div>
        </div>
        <div className="p-4 rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--card)] space-y-3 shadow-xs relative transition-all shrink-0" id="library-dropzone-sub" data-legacy-dragover="onLibraryDragOver(event)" data-legacy-dragleave="onLibraryDragLeave(event)" data-legacy-drop="onLibraryDrop(event)">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center border border-[var(--border)] bg-[var(--secondary)] text-black dark:text-white shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-up w-4 h-4" data-lucide-rendered="file-up"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M12 12v6" /><path d="m15 15-3-3-3 3" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs flex items-center gap-2 text-[var(--foreground)]">
                  <span data-i18n="view.library.upload_title">📄 PDF-Dokumente &amp; Fachbücher erfassen</span>
                  <span data-i18n="view.library.upload_badge" className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">Auto-OCR &amp; Markdown</span>
                </h4>
                <p data-i18n="view.library.upload_hint" className="text-[11px] text-[var(--muted-foreground)]">Dateien hier ablegen oder durchsuchen.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span data-i18n="view.library.upload_category" className="text-[var(--muted-foreground)] text-[11px]">Kategorie:</span>
              <select id="library-upload-category-sub" data-legacy-change="onLibraryCategorySelectChange(this.value)" className="border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs focus:outline-none font-sans bg-[var(--background)] text-[var(--foreground)]">
                <option data-i18n="view.library.opt_auto_category" value="auto">🤖 Automatisch erkennen (KI-Themenklassifikation)</option>
                <option value="06_Cannabis_Wirtschaft_Medizin">🌿 06_Cannabis_Wirtschaft_Medizin</option>
                <option value="07_Betriebswirtschaft_Finanzen">💼 07_Betriebswirtschaft_Finanzen</option>
                <option value="08_Projektmanagement_Organisation">📋 08_Projektmanagement_Organisation</option>
                <option value="01_Immobilien_Modulbau">🏗️ 01_Immobilien_Modulbau</option>
                <option value="02_Recht_Steuern">⚖️ 02_Recht_Steuern</option>
                <option value="03_Strategie_Markt">📈 03_Strategie_Markt</option>
                <option value="09_Tech_Software_KI">💻 09_Tech_Software_KI</option>
                <option value="10_Medizin_Gesundheit">🩺 10_Medizin_Gesundheit</option>
                <option value="04_Allgemein">📚 04_Allgemein</option>
                <option data-i18n="view.library.opt_new_category" value="custom">➕ Neues Thema anlegen...</option>
              </select>
              <input data-i18n-placeholder="view.library.ph_custom_category" type="text" id="library-custom-category-input-sub" placeholder="z.B. 11_Vertrieb" className="hidden border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs font-mono focus:outline-none w-40 bg-[var(--background)] text-[var(--foreground)]" />
            </div>
          </div>
          <input type="file" id="library-file-input-sub" multiple accept=".pdf,.docx,.doc,.txt,.md,.epub" className="hidden" data-legacy-change="onLibraryFileInputChange(event)" />
          <div className="py-5 border border-dashed border-[var(--border)] bg-[var(--background)] rounded-xl text-center flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-zinc-500 transition" data-legacy-click="const inp = document.getElementById('library-file-input-sub') || document.getElementById('library-file-input'); if (inp) inp.click();">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload-cloud w-6 h-6 text-black dark:text-white" data-lucide-rendered="upload-cloud"><path d="M12 13v8" /><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m8 17 4-4 4 4" /></svg>
            <div data-i18n="view.library.dropzone_text" className="text-xs font-semibold text-[var(--foreground)]">Klicke hier zum Auswählen oder ziehe Dateien direkt in diesen Bereich</div>
            <div data-i18n="view.library.dropzone_formats" className="text-[10px] text-[var(--muted-foreground)] font-mono">Unterstützt: PDF (mit Auto-OCR), EPUB, DOCX, TXT, MD</div>
          </div>
          <div id="library-selected-files-container-sub" className="hidden space-y-2">
            <div className="flex items-center justify-between text-xs font-mono border-b border-[var(--border)] pb-1 text-[var(--muted-foreground)]">
              <span id="library-files-count-label-sub">0 Dateien ausgewählt:</span>
              <button data-i18n="view.library.action_clear_selection" type="button" data-legacy-click="clearLibrarySelectedFiles()" className="text-black dark:text-white underline text-[11px]">Auswahl leeren</button>
            </div>
            <div id="library-selected-files-list-sub" className="space-y-1.5 max-h-36 overflow-y-auto"></div>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button type="button" data-legacy-click="startLibraryUploadAndIngest()" className="px-4 py-2 rounded text-white dark:text-zinc-900 bg-zinc-900 dark:bg-zinc-100 hover:opacity-90 font-bold text-xs transition flex items-center gap-2 shadow-xs cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-play w-4 h-4" data-lucide-rendered="play"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></svg>
                <span data-i18n="view.library.action_ingest">Jetzt erfassen &amp; in Vault einlesen</span>
              </button>
            </div>
          </div>
          <div id="library-ingest-status-box" className="hidden p-3.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)] space-y-2 font-mono text-xs">
            <div className="flex items-center justify-between text-[var(--foreground)]">
              <span id="library-ingest-status-title" className="flex items-center gap-2 font-semibold">
                <span className="w-2 h-2 rounded-full bg-zinc-400 animate-ping"></span>
                <span>Verarbeite Dokumente...</span>
              </span>
              <span id="library-ingest-status-percent" className="font-bold">0%</span>
            </div>
            <div className="w-full h-2 bg-[var(--background)] rounded-full overflow-hidden border border-[var(--border)]">
              <div id="library-ingest-progress-bar" className="h-full bg-zinc-900 dark:bg-zinc-100 transition-all duration-300 w-0"></div>
            </div>
            <div id="library-ingest-log" className="text-[11px] text-[var(--muted-foreground)] max-h-32 overflow-y-auto space-y-1 custom-scrollbar"></div>
          </div>
        </div>
        <div className="p-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h4 className="font-bold text-xs flex items-center gap-2 text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-search w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="file-search"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><circle cx="11.5" cy="14.5" r="2.5" /><path d="M13.3 16.3 15 18" /></svg>
                <span data-i18n="view.library.works_title">Erfasste Werke in 02_Wissensbibliothek</span>
              </h4>
              <span data-i18n="view.library.works_sub" className="text-[10px] text-[var(--muted-foreground)] font-mono">Thematisch sortiert und voll indiziert</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <input data-i18n-placeholder="view.library.ph_search" type="text" id="library-search-input-sub" placeholder="Nach Titel suchen..." data-legacy-input="filterLibraryTable()" className="pl-2.5 pr-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] text-xs font-mono w-44 sm:w-56 focus:outline-none" />
              </div>
              <button data-legacy-click="loadLibraryBooksList()" className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] text-xs flex items-center gap-1 transition shadow-xs cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                <span data-i18n="view.library.action_sync">Sync</span>
              </button>
            </div>
          </div>
          <div id="library-category-filter-container-sub" className="flex flex-wrap items-center gap-1 text-xs font-mono border-b border-[var(--border)] pb-2.5">
            <button type="button" data-legacy-click="setLibraryCategoryFilter('ALL')" className="lib-filter-btn px-2.5 py-0.5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold transition">
              Alle
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] font-mono text-[9.5px] uppercase text-[var(--muted-foreground)]">
                  <th data-i18n="view.library.th_title" className="py-2 px-2.5">Titel &amp; Werk</th>
                  <th data-i18n="view.library.th_category" className="py-2 px-2.5">Kategorie / Pfad</th>
                  <th data-i18n="view.library.th_extent" className="py-2 px-2.5">Umfang</th>
                  <th data-i18n="view.library.th_format" className="py-2 px-2.5">Format / OCR</th>
                  <th data-i18n="view.library.th_actions" className="py-2 px-2.5 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody id="library-books-table-body-sub" className="divide-y divide-[var(--border)] font-mono text-[var(--foreground)]">
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-[var(--muted-foreground)]">Lade Werke...</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </main>
      <main id="library-subtab-vault" className="hidden flex-1 grid grid-cols-1 md:grid-cols-12 gap-2.5 overflow-hidden min-h-0 h-full">
        <div className="md:col-span-4 h-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-col shadow-xs overflow-hidden min-h-0">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] mb-2 shrink-0">
            <div className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-git-2 w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="folder-git-2"><path d="M18 19a5 5 0 0 1-5-5v8" /><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v5" /><circle cx="13" cy="12" r="2" /><circle cx="20" cy="19" r="2" /></svg>
              <h3 data-i18n="view.library.tree_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">Dateien &amp; Notizen</h3>
            </div>
            <div className="flex items-center gap-1">
              <button data-i18n-title="view.library.title_expand_all" type="button" data-legacy-click="expandAllVaultNodes()" className="p-1 rounded hover:bg-[var(--secondary)] text-black dark:text-white transition-colors" title="Alle aufklappen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevrons-down w-3 h-3" data-lucide-rendered="chevrons-down"><path d="m7 6 5 5 5-5" /><path d="m7 13 5 5 5-5" /></svg>
              </button>
              <button data-i18n-title="view.library.title_collapse_all" type="button" data-legacy-click="collapseAllVaultNodes()" className="p-1 rounded hover:bg-[var(--secondary)] text-black dark:text-white transition-colors" title="Alle zuklappen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevrons-up w-3 h-3" data-lucide-rendered="chevrons-up"><path d="m17 11-5-5-5 5" /><path d="m17 18-5-5-5 5" /></svg>
              </button>
              <button data-i18n-title="view.library.title_rescan" type="button" data-legacy-click="loadVaultTree(true)" className="p-1 rounded hover:bg-[var(--secondary)] text-black dark:text-white transition-colors cursor-pointer" title="Vault frisch vom Dateisystem scannen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              </button>
            </div>
          </div>
          <div className="relative mb-2 shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-black dark:text-white" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
            <input data-i18n-placeholder="view.library.ph_tree_search" type="text" id="vault-tree-search" data-legacy-input="filterVaultTree(this.value)" placeholder="Notiz filtern..." className="w-full pl-7 pr-6 py-1 rounded-lg border border-[var(--border)] text-xs font-mono bg-[var(--background)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 transition-all" />
            <button type="button" id="vault-search-clear-btn" data-legacy-click="clearVaultSearch()" className="hidden absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-3 h-3" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            </button>
          </div>
          <div id="vault-tree-container" className="flex-1 overflow-y-auto overflow-x-auto font-mono text-xs pr-1 custom-scrollbar text-[var(--foreground)] min-h-0"><div className="text-red-500 p-2 text-xs font-mono">Fehler beim Laden des Vaults</div></div>
          <div className="pt-1.5 border-t border-[var(--border)] mt-1.5 flex items-center justify-between text-[10px] font-mono text-[var(--muted-foreground)] shrink-0">
            <span id="vault-tree-count-label">Fehler</span>
            <span data-i18n="view.library.tree_footer">Obsidian Vault</span>
          </div>
        </div>
        <div className="md:col-span-8 h-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 flex flex-col shadow-xs overflow-hidden min-h-0">
          <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5 text-black dark:text-white shrink-0" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
              <span id="vault-viewer-filename" className="text-xs font-bold font-mono truncate text-[var(--foreground)]">Keine Datei ausgewählt</span>
            </div>
            <span id="vault-viewer-path" className="text-[10px] font-mono truncate max-w-[280px] ml-2 text-[var(--muted-foreground)]"></span>
          </div>
          <div id="vault-viewer-content" className="flex-1 overflow-y-auto p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs whitespace-pre-wrap break-words leading-relaxed select-text custom-scrollbar min-h-0">
Wähle eine Notiz aus dem Vault auf der linken Seite aus.
          </div>
        </div>
      </main>
  </div>
</div>
    </>
  );
}
