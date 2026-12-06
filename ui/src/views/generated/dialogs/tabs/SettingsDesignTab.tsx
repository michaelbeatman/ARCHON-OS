export function SettingsDesignTab() {
  return (
    <>
        <div id="settings-tab-design" className="hidden space-y-4 text-xs">
          <div id="archon-15-component-studio" className="space-y-3">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2.5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-mono font-bold text-[10px] uppercase" data-i18n="settings.design.16_bausteine_engine">16-Bausteine Engine</span>
                  <span className="text-xs font-bold text-[var(--foreground)]" data-i18n="settings.design.zentrales_komponenten_design_dual_themes_h">Zentrales Komponenten-Design &amp; Dual-Themes (Hell + Dunkel)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" id="cds-inspector-btn" data-legacy-click="cdsToggleInspectorMode()" className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-mono font-bold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-xs" title="Klicke ein beliebiges Element im Workspace an, um seinen Baustein sofort im Studio zu bearbeiten" data-i18n-title="settings.design.title_klicke_ein_beliebiges_element_im_wor">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-crosshair w-3.5 h-3.5" data-lucide-rendered="crosshair"><circle cx="12" cy="12" r="10" /><line x1="22" x2="18" y1="12" y2="12" /><line x1="6" x2="2" y1="12" y2="12" /><line x1="12" x2="12" y1="6" y2="2" /><line x1="12" x2="12" y1="22" y2="18" /></svg> <span id="cds-inspector-btn-text">🎯 Element anklicken</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                <div className="lg:col-span-5 flex items-center gap-1.5">
                  <label className="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)] shrink-0" data-i18n="settings.design.theme">Theme:</label>
                  <select id="cds-theme-select" data-legacy-change="cdsSelectTheme(this.value)" className="flex-1 bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[var(--foreground)] cursor-pointer"><option value="archon_current" selected>Archon Aktuell (Stand Heute)</option></select>
                  <button type="button" data-legacy-click="cdsExportThemeJson()" title="Theme exportieren" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer" data-i18n-title="settings.design.title_theme_exportieren" aria-label="Theme exportieren">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg>
                  </button>
                  <label title="Theme importieren" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer" data-i18n-title="settings.design.title_theme_importieren">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload w-3.5 h-3.5" data-lucide-rendered="upload"><path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /></svg>
                    <input type="file" accept=".json" className="hidden" data-legacy-change="cdsImportThemeJson(this)" />
                  </label>
                  <button type="button" data-legacy-click="cdsDeleteActiveTheme()" title="Theme löschen" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-red-500/10 text-red-500 cursor-pointer" data-i18n-title="settings.design.title_theme_loeschen" aria-label="Theme löschen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                  </button>
                </div>
                <div className="lg:col-span-4 flex items-center gap-1.5">
                  <input type="text" id="cds-new-theme-name" placeholder="Neuer Theme-Name..." className="flex-1 bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--foreground)]" data-i18n-placeholder="settings.design.placeholder_neuer_theme_name" />
                  <button type="button" data-legacy-click="cdsSaveAsNewTheme()" className="px-3 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs transition cursor-pointer shrink-0 shadow-xs" data-i18n="settings.design.speichern">+ Speichern</button>
                </div>
                <div className="lg:col-span-3 flex items-center gap-1.5">
                  <button type="button" id="cds-mode-light" data-legacy-click="cdsSetMode('light')" className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border text-xs font-bold transition cursor-pointer bg-zinc-900 text-white border-zinc-900 shadow-sm">
                    <span>☀️</span> <span data-i18n="settings.design.hell">Hell</span>
                  </button>
                  <button type="button" id="cds-mode-dark" data-legacy-click="cdsSetMode('dark')" className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border text-xs font-bold transition cursor-pointer bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)]">
                    <span>🌙</span> <span data-i18n="settings.design.dunkel">Dunkel</span>
                  </button>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-4 border border-[var(--border)] rounded-xl p-2.5 bg-[var(--background)] space-y-1.5 max-h-[68vh] overflow-y-auto custom-scrollbar">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-[var(--border)]">
                  <span className="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)]" data-i18n="settings.design.15_system_bausteine">15 System-Bausteine</span>
                  <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.design.overrides">Overrides</span>
                </div>
                <div id="cds-component-list" className="space-y-1">
        <button type="button" data-legacy-click="cdsSelectComponent('os-workspace')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--secondary)] border-2 border-zinc-900 dark:border-zinc-100 font-bold shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">01</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Workspace &amp; Insel-Raster</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-workspace</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-sidebar')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">02</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Sidebar &amp; Hauptmenü</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-sidebar</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-nav-btn')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">03</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Navigations- &amp; Tab-Buttons</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-nav-btn</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-island')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">04</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Haupt-Insel / Container-Panel</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-island</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-island-header')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">05</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Insel-Header &amp; Topbars</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-island-header</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-card')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">06</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Innere Karte / Listen-Element</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-card</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-kanban-col')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">07</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Kanban-Spalten (+ 5 Spaltenfarben)</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-kanban-col</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-kanban-card')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">08</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Kanban-Ticket</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-kanban-card</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-btn-primary')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">09</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Primär- &amp; Aktions-Buttons</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-btn-primary</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-btn-secondary')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">10</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Sekundär- &amp; Icon-Buttons</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-btn-secondary</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-input')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">11</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Eingabefelder &amp; Dropdowns</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-input</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-badge')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">12</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Tags &amp; Status-Badges</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-badge</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-pill')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">13</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Filter-Pills &amp; Domänen-Filter</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-pill</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-console')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">14</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Chat- &amp; Stream-Konsole</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-console</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-modal')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">15</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Modals &amp; Personalakte</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-modal</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
        <button type="button" data-legacy-click="cdsSelectComponent('os-logo')" className="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer bg-[var(--card)] border-[var(--border)] hover:bg-[var(--secondary)]/60">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">16</span>
            <div className="truncate">
              <div className="text-xs text-[var(--foreground)] truncate">Firmenlogo (Oben Links)</div>
              <div className="text-[10px] text-[var(--muted-foreground)] font-mono truncate">.os-logo</div>
            </div>
          </div>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full text-[var(--muted-foreground)] shrink-0">0</span>
        </button>
      </div>
              </div>
              <div className="lg:col-span-8 border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-3 max-h-[68vh] overflow-y-auto custom-scrollbar relative">
                <div className="sticky -top-3 z-20 bg-[var(--background)] pt-1 pb-2 border-b border-[var(--border)] space-y-2.5 shadow-sm backdrop-blur-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h5 id="cds-active-comp-title" className="text-sm font-bold text-[var(--foreground)]">01. Workspace &amp; Insel-Raster</h5>
                        <code id="cds-active-comp-selector" className="px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--muted-foreground)]">body, #main-viewport-scroll, .os-workspace</code>
                      </div>
                      <p id="cds-active-comp-desc" className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Seitenhintergrund, äußerer Abstand, Insel-Abstand (gap) &amp; Grundschrift</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="text-[9.5px] font-mono uppercase font-bold text-indigo-500 dark:text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-1.5 py-0.2 rounded shrink-0" data-i18n="settings.design.wird_angewendet_in">Wird angewendet in:</span>
                        <span id="cds-active-comp-usage" className="text-[10px] font-medium text-[var(--foreground)] truncate">Gesamte Arbeitsfläche, Viewport-Hintergrund (#main-viewport-scroll) &amp; Spalten-Abstände</span>
                      </div><div id="cds-m2-info-panel" className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2 space-y-1.5"><div className="text-[10px] text-[var(--muted-foreground)] truncate">Verwendung: <b>3</b> Element(e) — global: 3</div><div className="text-[10px] text-amber-600 dark:text-amber-400">Noch kein Element gewählt — oben „🎯 Element anklicken", dann wird die Kopie direkt auf das getroffene Element angewendet.</div><div className="flex items-center gap-1.5 flex-wrap"><button type="button" data-legacy-click="cdsUIEditText()" className="px-2 py-1 rounded-md border text-[10px] font-bold transition cursor-pointer border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10" title="Text des gepickten Elements direkt im Code bearbeiten (View-HTML bzw. Locale-JSON)">✏️ Text</button><button type="button" data-legacy-click="cdsUICopyVariant()" className="px-2 py-1 rounded-md border text-[10px] font-bold transition cursor-pointer border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20">📋 Kopieren → Variante</button></div></div>
                    </div>
                    <button type="button" data-legacy-click="cdsResetCurrentComponent()" className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-red-500/10 hover:border-red-500/40 text-xs font-mono text-[var(--muted-foreground)] hover:text-red-500 transition flex items-center gap-1 cursor-pointer shrink-0">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3 h-3" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="settings.design.zuruecksetzen">Zurücksetzen</span>
                    </button>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)] flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span data-i18n="settings.design.interaktive_baustein_vorschau_echtzeit">Interaktive Baustein-Vorschau (Echtzeit)</span>
                      </span>
                      <span className="text-[9.5px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.design.maus_drueberfahren_hover_oder_klicken">Maus drüberfahren (:hover) oder klicken</span>
                    </div>
                    <div id="cds-live-preview-stage" className="p-5 rounded-xl border-2 border-indigo-500/35 transition-all flex items-center justify-center min-h-[210px] max-h-[290px] overflow-auto bg-[var(--card)] shadow-md" style={{ backgroundColor: 'rgb(248, 250, 252)', color: 'rgb(15, 23, 42)' }}>
      <div className="os-workspace p-3 rounded-lg border w-full flex flex-col gap-2 select-none">
        <div className="flex items-center justify-between text-xs font-mono font-bold">
          <span>🖥️ Workspace-Hintergrund &amp; Grundraster</span>
          <span className="text-[10px] opacity-75">Layout-Vorschau</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="os-island p-2 rounded border text-[11px] text-center font-medium">Insel 1 (Raster)</div>
          <div className="os-island p-2 rounded border text-[11px] text-center font-medium">Insel 2 (Raster)</div>
          <div className="os-island p-2 rounded border text-[11px] text-center font-medium">Insel 3 (Raster)</div>
        </div>
      </div>
    </div>
                  </div>
                  <div className="p-1.5 rounded-xl bg-[var(--secondary)]/60 border border-[var(--border)] space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[9.5px] font-mono font-bold uppercase text-[var(--foreground)]" data-i18n="settings.design.zustands_editor">Zustands-Editor</span>
                      <span className="text-[9.5px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.design.waehle_zustand_fuer_die_regler_unten">Wähle Zustand für die Regler unten:</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" id="cds-state-btn-normal" data-legacy-click="cdsSelectState('normal')" className="flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-xs" data-i18n="settings.design.normal">Normal</button>
                      <button type="button" id="cds-state-btn-hover" data-legacy-click="cdsSelectState('hover')" className="flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]" data-i18n="settings.design.hover_hover">Hover (:hover)</button>
                      <button type="button" id="cds-state-btn-active" data-legacy-click="cdsSelectState('active')" className="flex-1 py-1.5 px-2.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer bg-[var(--card)] text-[var(--muted-foreground)] border-[var(--border)] hover:text-[var(--foreground)]" data-i18n="settings.design.aktiv_is_active">Aktiv (.is-active)</button>
                    </div>
                  </div>
                </div>
                <div id="cds-kanban-columns-special" className="hidden p-3 rounded-xl border-2 border-zinc-900 dark:border-zinc-200 bg-[var(--secondary)]/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h6 className="text-xs font-bold uppercase font-mono text-[var(--foreground)]" data-i18n="settings.design.manuelle_farbsteuerung_aller_5_kanban_spal">🎨 Manuelle Farbsteuerung aller 5 Kanban-Spalten (Mission Control &amp; Operations)</h6>
                      <p className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.design.jede_der_5_spalten_ist_hier_einzeln_in_hin">Jede der 5 Spalten ist hier einzeln in Hintergrundfarbe, Deckkraft (z.B. 10%), Rahmenfarbe und Header-Farbe steuerbar.</p>
                    </div>
                  </div>
                  <div id="cds-kanban-cols-grid" className="grid grid-cols-1 md:grid-cols-2 gap-2.5"></div>
                </div>
                <div id="cds-logo-special" className="hidden p-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                    <div>
                      <h6 className="text-xs font-bold uppercase font-mono text-[var(--foreground)]" data-i18n="settings.design.firmenlogo_bilddatei_reset">🖼️ Firmenlogo Bilddatei &amp; Reset</h6>
                      <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.design.lade_hier_ein_eigenes_logo_fuer_sidebar_ob">Lade hier ein eigenes Logo für Sidebar oben links hoch oder setze es auf das Archon OS Standardlogo zurück.</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="cursor-pointer bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-bold px-3.5 py-1.5 rounded-lg text-xs transition shadow-sm text-center flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-image w-3.5 h-3.5" data-lucide-rendered="image"><rect width={18} height={18} x="3" y="3" rx="2" ry="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg> <span data-i18n="settings.design.bild_auswaehlen">Bild auswählen...</span>
                      <input type="file" id="crm-logo-file-input" accept="image/*" className="hidden" data-legacy-change="handleCrmLogoUpload(event)" />
                    </label>
                    <button type="button" data-legacy-click="resetCrmLogo()" className="bg-[var(--secondary)] hover:bg-red-500/10 hover:border-red-500/40 text-[var(--foreground)] hover:text-red-500 border border-[var(--border)] font-bold px-3.5 py-1.5 rounded-lg text-xs transition text-center cursor-pointer flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3.5 h-3.5" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="settings.design.auf_standard_logo_zuruecksetzen">Auf Standard-Logo zurücksetzen</span>
                    </button>
                    <button type="button" data-legacy-click="window.openArchonSetupWizard &amp;&amp; window.openArchonSetupWizard({ force: true })" className="bg-sky-600/15 hover:bg-sky-600/25 text-sky-600 dark:text-sky-400 border border-sky-500/40 font-bold px-3.5 py-1.5 rounded-lg text-xs transition text-center cursor-pointer flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-wand-2 w-3.5 h-3.5" data-lucide-rendered="wand-2"><path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72" /><path d="m14 7 3 3" /><path d="M5 6v4" /><path d="M19 14v4" /><path d="M10 2v2" /><path d="M7 8H3" /><path d="M21 16h-4" /><path d="M11 3H9" /></svg> <span data-i18n="settings.design.setup_wizard_oeffnen">Setup- &amp; CI-Brand-Assistent öffnen</span>
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  <details open className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.1_typografie_schriftart_textfarbe">1. Typografie, Schriftart &amp; Textfarbe</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono">
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.schriftart_font_family">Schriftart (Font-Family)</label>
                        <select id="cds-font-family" data-legacy-change="cdsSetProp('font-family', this.value === 'inherit' ? '' : this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="inherit" data-i18n="settings.design.standard">-- Standard --</option>
                          <option value="'Inter', sans-serif" data-i18n="settings.design.inter_sans">Inter (Sans)</option>
                          <option value="'Plus Jakarta Sans', sans-serif" data-i18n="settings.design.plus_jakarta_sans">Plus Jakarta Sans</option>
                          <option value="'DM Sans', sans-serif" data-i18n="settings.design.dm_sans">DM Sans</option>
                          <option value="'Space Grotesk', sans-serif" data-i18n="settings.design.space_grotesk">Space Grotesk</option>
                          <option value="\'Outfit\', sans-serif" selected data-i18n="settings.design.outfit_rund_hochwertig">Outfit (Rund &amp; Hochwertig)</option>
                          <option value="'JetBrains Mono', monospace" data-i18n="settings.design.jetbrains_mono">JetBrains Mono</option>
                          <option value="'Fira Code', monospace" data-i18n="settings.design.fira_code">Fira Code</option>
                          <option value="system-ui, sans-serif" data-i18n="settings.design.system_ui">System UI</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.textfarbe_color">Textfarbe (color)</label>
                        <div className="flex items-center gap-1">
                          <input type="color" id="cds-color-picker" data-legacy-input="cdsSetProp('color', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0 shrink-0" />
                          <input type="text" id="cds-color-hex" placeholder="z.B. #0f172a" data-legacy-change="cdsSetProp('color', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_z_b_0f172a" />
                        </div>
                      </div>
                      <div>
                        <label className="flex justify-between text-[10px] text-[var(--muted-foreground)] mb-1">
                          <span data-i18n="settings.design.schriftgroesse">Schriftgröße</span><span id="cds-font-size-val" data-i18n="settings.design.standard_2">Standard</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input type="range" id="cds-font-size-range" min="9" max="36" step="0.5" data-legacy-input="cdsSetProp('font-size', this.value + 'px')" className="flex-1 cursor-pointer" />
                          <input type="text" id="cds-font-size-input" placeholder="13px" data-legacy-change="cdsSetProp('font-size', this.value)" className="w-14 bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-0.5 text-xs text-center" data-i18n-placeholder="settings.design.placeholder_13px" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.schriftstaerke_weight">Schriftstärke (Weight)</label>
                        <select id="cds-font-weight" data-legacy-change="cdsSetProp('font-weight', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="" data-i18n="settings.design.standard">-- Standard --</option>
                          <option value="300" data-i18n="settings.design.300_light">300 (Light)</option>
                          <option value="400" data-i18n="settings.design.400_normal">400 (Normal)</option>
                          <option value="500" data-i18n="settings.design.500_medium">500 (Medium)</option>
                          <option value="600" data-i18n="settings.design.600_semi_bold">600 (Semi-Bold)</option>
                          <option value="700" data-i18n="settings.design.700_bold">700 (Bold)</option>
                          <option value="800" data-i18n="settings.design.800_extra_bold">800 (Extra-Bold)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.zeilenhoehe_abstand">Zeilenhöhe &amp; Abstand</label>
                        <div className="grid grid-cols-2 gap-1">
                          <input type="text" id="cds-line-height" placeholder="Line: 1.4" data-legacy-change="cdsSetProp('line-height', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_line_1_4" />
                          <input type="text" id="cds-letter-spacing" placeholder="Track: 0.5px" data-legacy-change="cdsSetProp('letter-spacing', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_track_0_5px" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.ausrichtung_stil">Ausrichtung &amp; Stil</label>
                        <div className="grid grid-cols-3 gap-1">
                          <select id="cds-text-align" data-legacy-change="cdsSetProp('text-align', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded px-1 py-1 text-[10px]">
                            <option value="" data-i18n="settings.design.align">Align</option>
                            <option value="left" data-i18n="settings.design.links">Links</option>
                            <option value="center" data-i18n="settings.design.mitte">Mitte</option>
                            <option value="right" data-i18n="settings.design.rechts">Rechts</option>
                          </select>
                          <select id="cds-text-transform" data-legacy-change="cdsSetProp('text-transform', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded px-1 py-1 text-[10px]">
                            <option value="" data-i18n="settings.design.case">Case</option>
                            <option value="uppercase" data-i18n="settings.design.upper">UPPER</option>
                            <option value="capitalize" data-i18n="settings.design.title">Title</option>
                            <option value="none" data-i18n="settings.design.normal">Normal</option>
                          </select>
                          <select id="cds-text-decoration" data-legacy-change="cdsSetProp('text-decoration', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded px-1 py-1 text-[10px]">
                            <option value="" data-i18n="settings.design.dekor">Dekor</option>
                            <option value="none" data-i18n="settings.design.keine">Keine</option>
                            <option value="underline" data-i18n="settings.design.unterstr">Unterstr.</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </details>
                  <details open className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.2_hintergrundfarbe_verlauf_bild_deckkraft">2. Hintergrundfarbe, Verlauf, Bild &amp; Deckkraft</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono">
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.hintergrundfarbe_background_color">Hintergrundfarbe (background-color)</label>
                        <div className="flex items-center gap-1">
                          <input type="color" id="cds-bg-picker" data-legacy-input="cdsSetProp('background-color', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0 shrink-0" />
                          <input type="text" id="cds-bg-hex" placeholder="#ffffff oder rgba(...)" data-legacy-change="cdsSetProp('background-color', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_ffffff_oder_rgba" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.bild_verlauf_background_image">Bild / Verlauf (background-image)</label>
                        <div className="flex items-center gap-1">
                          <input type="text" id="cds-bg-image" placeholder="url(...) oder linear-gradient(...)" data-legacy-change="cdsSetProp('background-image', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_url_oder_linear_gradient" />
                          <label title="Eigenes Hintergrundbild hochladen" className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--background)] cursor-pointer shrink-0" data-i18n-title="settings.design.title_eigenes_hintergrundbild_hochladen">
                            📁
                            <input type="file" accept="image/*" className="hidden" data-legacy-change="cdsUploadBgImage(this)" />
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.bg_groesse_repeat">Bg-Größe &amp; Repeat</label>
                        <div className="grid grid-cols-2 gap-1">
                          <select id="cds-bg-size" data-legacy-change="cdsSetProp('background-size', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="auto" data-i18n="settings.design.auto">auto</option>
                            <option value="cover" data-i18n="settings.design.cover">cover</option>
                            <option value="contain" data-i18n="settings.design.contain">contain</option>
                          </select>
                          <select id="cds-bg-repeat" data-legacy-change="cdsSetProp('background-repeat', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="no-repeat" data-i18n="settings.design.no_repeat">no-repeat</option>
                            <option value="repeat" data-i18n="settings.design.repeat">repeat</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.deckkraft_opacity_0_0_1_0">Deckkraft (opacity 0.0 - 1.0)</label>
                        <input type="number" id="cds-opacity" min="0" max="1" step="0.05" data-legacy-change="cdsSetProp('opacity', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.glas_effekt_blur_backdrop_filter">Glas-Effekt / Blur (backdrop-filter)</label>
                        <div className="flex items-center gap-1.5">
                          <input type="text" id="cds-backdrop-filter" placeholder="z.B. blur(12px)" data-legacy-change="cdsSetProp('backdrop-filter', this.value)" className="flex-1 bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_z_b_blur_12px" />
                          <button type="button" data-legacy-click="cdsSetProp('backdrop-filter', 'blur(12px)')" className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--secondary)] text-[10px] cursor-pointer" data-i18n="settings.design.blur_12px">Blur 12px</button>
                          <button type="button" data-legacy-click="cdsSetProp('backdrop-filter', '')" className="px-2 py-1 rounded border border-[var(--border)] bg-[var(--secondary)] text-[10px] cursor-pointer" data-i18n="settings.design.aus">Aus</button>
                        </div>
                      </div>
                    </div>
                  </details>
                  <details open className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.3_rahmenbreite_rahmenfarbe_eckenradius">3. Rahmenbreite, Rahmenfarbe &amp; Eckenradius</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono">
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.rahmenfarbe_border_color">Rahmenfarbe (border-color)</label>
                        <div className="flex items-center gap-1">
                          <input type="color" id="cds-border-color-picker" data-legacy-input="cdsSetProp('border-color', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0 shrink-0" />
                          <input type="text" id="cds-border-color-hex" placeholder="#cbd5e1" data-legacy-change="cdsSetProp('border-color', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_cbd5e1" />
                        </div>
                      </div>
                      <div>
                        <label className="flex justify-between text-[10px] text-[var(--muted-foreground)] mb-1">
                          <span data-i18n="settings.design.rahmenbreite_border_width">Rahmenbreite (border-width)</span><span id="cds-border-width-val" data-i18n="settings.design.1px">1px</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input type="range" id="cds-border-width-range" min="0" max="12" step="0.5" data-legacy-input="cdsSetProp('border-width', this.value + 'px')" className="flex-1 cursor-pointer" />
                          <select id="cds-border-style" data-legacy-change="cdsSetProp('border-style', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-0.5 text-xs">
                            <option value="solid" data-i18n="settings.design.solid">solid</option>
                            <option value="dashed" data-i18n="settings.design.dashed">dashed</option>
                            <option value="dotted" data-i18n="settings.design.dotted">dotted</option>
                            <option value="double" data-i18n="settings.design.double">double</option>
                            <option value="none" data-i18n="settings.design.none">none</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="flex justify-between text-[10px] text-[var(--muted-foreground)] mb-1">
                          <span data-i18n="settings.design.eckenradius_border_radius">Eckenradius (border-radius)</span><span id="cds-border-radius-val" data-i18n="settings.design.standard_2">Standard</span>
                        </label>
                        <input type="range" id="cds-border-radius-range" min="0" max="36" step="1" data-legacy-input="cdsSetProp('border-radius', this.value + 'px')" className="w-full cursor-pointer" />
                      </div>
                      <div className="md:col-span-3">
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.einzelne_ecken_oben_links_oben_rechts_unte">Einzelne Ecken (Oben-Links, Oben-Rechts, Unten-Rechts, Unten-Links)</label>
                        <div className="grid grid-cols-4 gap-2">
                          <input type="text" id="cds-radius-tl" placeholder="TL z.B. 12px" data-legacy-change="cdsSetProp('border-top-left-radius', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_tl_z_b_12px" />
                          <input type="text" id="cds-radius-tr" placeholder="TR z.B. 12px" data-legacy-change="cdsSetProp('border-top-right-radius', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_tr_z_b_12px" />
                          <input type="text" id="cds-radius-br" placeholder="BR z.B. 12px" data-legacy-change="cdsSetProp('border-bottom-right-radius', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_br_z_b_12px" />
                          <input type="text" id="cds-radius-bl" placeholder="BL z.B. 12px" data-legacy-change="cdsSetProp('border-bottom-left-radius', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_bl_z_b_12px" />
                        </div>
                      </div>
                    </div>
                  </details>
                  <details className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.4_abstaende_box_modell_padding_margin_brei">4. Abstände &amp; Box-Modell (Padding, Margin, Breite/Höhe)</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 space-y-2.5 text-[11px] font-mono">
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.innenabstand_padding_oben_rechts_unten_lin">Innenabstand (Padding: Oben, Rechts, Unten, Links)</label>
                        <div className="grid grid-cols-4 gap-2">
                          <input type="text" id="cds-pt" placeholder="Oben (z.B. 12px)" data-legacy-change="cdsSetProp('padding-top', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_oben_z_b_12px" />
                          <input type="text" id="cds-pr" placeholder="Rechts (z.B. 16px)" data-legacy-change="cdsSetProp('padding-right', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_rechts_z_b_16px" />
                          <input type="text" id="cds-pb" placeholder="Unten (z.B. 12px)" data-legacy-change="cdsSetProp('padding-bottom', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_unten_z_b_12px" />
                          <input type="text" id="cds-pl" placeholder="Links (z.B. 16px)" data-legacy-change="cdsSetProp('padding-left', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_links_z_b_16px" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.aussenabstand_margin_oben_rechts_unten_lin">Außenabstand (Margin: Oben, Rechts, Unten, Links)</label>
                        <div className="grid grid-cols-4 gap-2">
                          <input type="text" id="cds-mt" placeholder="Oben (z.B. 0px)" data-legacy-change="cdsSetProp('margin-top', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_oben_z_b_0px" />
                          <input type="text" id="cds-mr" placeholder="Rechts" data-legacy-change="cdsSetProp('margin-right', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_rechts" />
                          <input type="text" id="cds-mb" placeholder="Unten (z.B. 12px)" data-legacy-change="cdsSetProp('margin-bottom', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_unten_z_b_12px" />
                          <input type="text" id="cds-ml" placeholder="Links" data-legacy-change="cdsSetProp('margin-left', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_links" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.dimensionen_breite_hoehe_min_width_max_wid">Dimensionen (Breite, Höhe, Min-Width, Max-Width)</label>
                        <div className="grid grid-cols-4 gap-2">
                          <input type="text" id="cds-width" placeholder="Width (z.B. auto)" data-legacy-change="cdsSetProp('width', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_width_z_b_auto" />
                          <input type="text" id="cds-height" placeholder="Height (z.B. auto)" data-legacy-change="cdsSetProp('height', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_height_z_b_auto" />
                          <input type="text" id="cds-min-width" placeholder="Min-W" data-legacy-change="cdsSetProp('min-width', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_min_w" />
                          <input type="text" id="cds-max-width" placeholder="Max-W" data-legacy-change="cdsSetProp('max-width', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_max_w" />
                        </div>
                      </div>
                    </div>
                  </details>
                  <details className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.5_layout_flexbox_abstand_zwischen_inseln_e">5. Layout, Flexbox &amp; Abstand zwischen Inseln/Elementen (Gap)</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono">
                      <div>
                        <label className="flex justify-between text-[10px] text-[var(--muted-foreground)] mb-1">
                          <span data-i18n="settings.design.element_insel_abstand_gap">Element-/Insel-Abstand (gap)</span><span id="cds-gap-val" data-i18n="settings.design.standard_2">Standard</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input type="range" id="cds-gap-range" min="0" max="48" step="2" data-legacy-input="cdsSetProp('gap', this.value + 'px')" className="flex-1 cursor-pointer" />
                          <input type="text" id="cds-gap-input" placeholder="16px" data-legacy-change="cdsSetProp('gap', this.value)" className="w-14 bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-0.5 text-xs text-center" data-i18n-placeholder="settings.design.placeholder_16px" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.display_flex_direction">Display &amp; Flex-Direction</label>
                        <div className="grid grid-cols-2 gap-1">
                          <select id="cds-display" data-legacy-change="cdsSetProp('display', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="" data-i18n="settings.design.display">Display</option>
                            <option value="flex" data-i18n="settings.design.flex">flex</option>
                            <option value="inline-flex" data-i18n="settings.design.inline_flex">inline-flex</option>
                            <option value="grid" data-i18n="settings.design.grid">grid</option>
                            <option value="block" data-i18n="settings.design.block">block</option>
                          </select>
                          <select id="cds-flex-direction" data-legacy-change="cdsSetProp('flex-direction', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="" data-i18n="settings.design.direction">Direction</option>
                            <option value="row" data-i18n="settings.design.row">row</option>
                            <option value="column" data-i18n="settings.design.column">column</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.align_justify">Align &amp; Justify</label>
                        <div className="grid grid-cols-2 gap-1">
                          <select id="cds-align-items" data-legacy-change="cdsSetProp('align-items', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="" data-i18n="settings.design.align">Align</option>
                            <option value="center" data-i18n="settings.design.center">center</option>
                            <option value="flex-start" data-i18n="settings.design.start">start</option>
                            <option value="flex-end" data-i18n="settings.design.end">end</option>
                            <option value="stretch" data-i18n="settings.design.stretch">stretch</option>
                          </select>
                          <select id="cds-justify-content" data-legacy-change="cdsSetProp('justify-content', this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                            <option value="" data-i18n="settings.design.justify">Justify</option>
                            <option value="flex-start" data-i18n="settings.design.start">start</option>
                            <option value="center" data-i18n="settings.design.center">center</option>
                            <option value="space-between" data-i18n="settings.design.between">between</option>
                            <option value="flex-end" data-i18n="settings.design.end">end</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.position">Position</label>
                        <select id="cds-position" data-legacy-change="cdsSetProp('position', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="" data-i18n="settings.design.standard">-- Standard --</option>
                          <option value="relative" data-i18n="settings.design.relative">relative</option>
                          <option value="sticky" data-i18n="settings.design.sticky">sticky</option>
                          <option value="fixed" data-i18n="settings.design.fixed">fixed</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.overflow">Overflow</label>
                        <select id="cds-overflow" data-legacy-change="cdsSetProp('overflow', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="" data-i18n="settings.design.standard">-- Standard --</option>
                          <option value="hidden" data-i18n="settings.design.hidden">hidden</option>
                          <option value="auto" data-i18n="settings.design.auto">auto</option>
                          <option value="visible" data-i18n="settings.design.visible">visible</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.z_index">Z-Index</label>
                        <input type="text" id="cds-z-index" placeholder="z.B. 10" data-legacy-change="cdsSetProp('z-index', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_z_b_10" />
                      </div>
                    </div>
                  </details>
                  <details open className="group border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden">
                    <summary className="px-3 py-2 bg-[var(--secondary)]/50 cursor-pointer font-mono font-bold text-xs flex items-center justify-between select-none">
                      <span data-i18n="settings.design.6_schatten_box_shadow_fokus_leuchten_ueber">6. Schatten (Box-Shadow), Fokus-Leuchten &amp; Übergänge</span>
                      <span className="text-[10px] text-[var(--muted-foreground)] group-open:rotate-180 transition-transform">▼</span>
                    </summary>
                    <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px] font-mono">
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.schatten_vorlagen_presets">Schatten-Vorlagen (Presets)</label>
                        <select id="cds-box-shadow-select" data-legacy-change="cdsSetProp('box-shadow', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="" data-i18n="settings.design.benutzerdefiniert_standard">-- Benutzerdefiniert / Standard --</option>
                          <option value="none" data-i18n="settings.design.kein_schatten_none">Kein Schatten (none)</option>
                          <option value="0 1px 2px 0 rgba(15, 23, 42, 0.04)" data-i18n="settings.design.subtil_xs">Subtil XS</option>
                          <option value="0 2px 8px -2px rgba(15, 23, 42, 0.05)" data-i18n="settings.design.sanft_cards_archon">Sanft Cards (Archon)</option>
                          <option value="0 4px 12px -2px rgba(15, 23, 42, 0.08)" data-i18n="settings.design.medium_schwebend">Medium Schwebend</option>
                          <option value="0 10px 25px -5px rgba(15, 23, 42, 0.15)" data-i18n="settings.design.tiefes_modal_xl">Tiefes Modal XL</option>
                          <option value="3px 3px 0px #09090b" data-i18n="settings.design.brutalist_hard_edge_schwarz">Brutalist Hard-Edge (Schwarz)</option>
                          <option value="2px 2px 0px #09090b" data-i18n="settings.design.aktiv_button_hard_shadow_2px">Aktiv-Button Hard-Shadow (2px)</option>
                          <option value="0 0 0 2px rgba(9, 9, 11, 0.12)" data-i18n="settings.design.fokus_ring_2px_outline">Fokus-Ring (2px Outline)</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.freier_css_box_shadow_wert">Freier CSS Box-Shadow Wert</label>
                        <input type="text" id="cds-box-shadow-input" placeholder="z.B. 0 4px 12px rgba(0,0,0,0.08)" data-legacy-change="cdsSetProp('box-shadow', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_z_b_0_4px_12px_rgba_0_0_0_0_08" />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.mauszeiger_cursor">Mauszeiger (cursor)</label>
                        <select id="cds-cursor" data-legacy-change="cdsSetProp('cursor', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs">
                          <option value="" data-i18n="settings.design.standard">-- Standard --</option>
                          <option value="pointer" data-i18n="settings.design.pointer_hand">pointer (Hand)</option>
                          <option value="default" data-i18n="settings.design.default_pfeil">default (Pfeil)</option>
                          <option value="grab" data-i18n="settings.design.grab">grab</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.uebergang_transition">Übergang (transition)</label>
                        <input type="text" id="cds-transition" placeholder="all 0.18s ease" data-legacy-change="cdsSetProp('transition', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_all_0_18s_ease" />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[var(--muted-foreground)] mb-1" data-i18n="settings.design.transformation_transform">Transformation (transform)</label>
                        <input type="text" id="cds-transform" placeholder="translateY(-1px) scale(1.01)" data-legacy-change="cdsSetProp('transform', this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs" data-i18n-placeholder="settings.design.placeholder_translatey_1px_scale_1_01" />
                      </div>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </div>
          <template id="archived-legacy-design-subtabs" className="hidden">
          <div className="space-y-1.5">
            <label className="block text-[10.5px] uppercase font-mono font-bold text-[var(--muted-foreground)]" data-i18n="settings.design.erscheinungsbild_theme">ERSCHEINUNGSBILD / THEME</label>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" data-legacy-click="setThemeMode('light')" id="btn-theme-mode-light" className="flex items-center justify-center gap-2 py-2 px-4 rounded-xl border font-bold text-xs transition cursor-pointer shadow-xs bg-[var(--secondary)] border-[var(--border)] text-[var(--foreground)]">
                <span className="text-sm">☀️</span> <span data-i18n="settings.design.hell_mode">Hell Mode</span>
              </button>
              <button type="button" data-legacy-click="setThemeMode('dark')" id="btn-theme-mode-dark" className="flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-slate-200 dark:border-neutral-700 font-bold text-xs transition cursor-pointer shadow-xs text-slate-600 dark:text-slate-300 hover:border-slate-400">
                <span className="text-sm">🌙</span> <span data-i18n="settings.design.dunkel_mode">Dunkel Mode</span>
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <label className="block text-[10.5px] uppercase font-mono font-bold text-[var(--muted-foreground)]" data-i18n="settings.design.eigene_design_vorlagen">EIGENE DESIGN-VORLAGEN</label>
            <div className="flex items-center gap-2">
              <select id="design-preset-select" data-legacy-change="applyDesignPreset(this.value)" className="flex-1 bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-xs">
                <option value="" disabled selected data-i18n="settings.design.vorlage_auswaehlen">-- Vorlage auswählen --</option>
                <option value="crm_standard" data-i18n="settings.design.crm_standard_red_ef233c">CRM Standard Red (#EF233C)</option>
                <option value="slate_pro" data-i18n="settings.design.modern_slate_pro">Modern Slate Pro</option>
                <option value="obsidian_dark" data-i18n="settings.design.archon_obsidian_dark">Archon Obsidian Dark</option>
                <option value="emerald_corporate" data-i18n="settings.design.emerald_corporate">Emerald Corporate</option>
                <option value="cyberpunk_neon" data-i18n="settings.design.cyberpunk_neon">Cyberpunk Neon</option>
              </select>
              <button type="button" data-legacy-click="applyDesignPreset('crm_standard')" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5 cursor-pointer shadow-xs">
                <i data-lucide="rotate-ccw" className="w-3.5 h-3.5 text-black dark:text-white"></i> <span data-i18n="settings.design.standard_2">Standard</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input type="text" id="new-preset-name" placeholder="Name für neue Vorlage..." className="flex-1 bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-[var(--border)] shadow-xs" data-i18n-placeholder="settings.design.placeholder_name_fuer_neue_vorlage" />
              <button type="button" data-legacy-click="saveCustomDesignPreset()" className="px-4 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-sm" data-i18n="settings.design.speichern">
                + Speichern
              </button>
            </div>
          </div>
          <div className="border-b border-[var(--border)] flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 font-mono text-xs">
            <button type="button" data-legacy-click="setDesignSubTab('global')" id="subtab-btn-global" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-[var(--foreground)] text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.global_menue">Global &amp; Menü</button>
            <button type="button" data-legacy-click="setDesignSubTab('tags')" id="subtab-btn-tags" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.tags_badges">🏷️ TAGs &amp; Badges</button>
            <button type="button" data-legacy-click="setDesignSubTab('profiles')" id="subtab-btn-profiles" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.agentenprofile">Agentenprofile</button>
            <button type="button" data-legacy-click="setDesignSubTab('personalakte')" id="subtab-btn-personalakte" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.personalakte">📋 Personalakte</button>
            <button type="button" data-legacy-click="setDesignSubTab('mastermind')" id="subtab-btn-mastermind" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.ai_mastermind">AI Mastermind</button>
            <button type="button" data-legacy-click="setDesignSubTab('pipeline')" id="subtab-btn-pipeline" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.pipeline_kanban">Pipeline (Kanban)</button>
            <button type="button" data-legacy-click="setDesignSubTab('dashboard')" id="subtab-btn-dashboard" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.hermes_dashboard">Hermes Dashboard</button>
            <button type="button" data-legacy-click="setDesignSubTab('palette')" id="subtab-btn-palette" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.kanban_farben">🎨 Kanban-Farben</button>
            <button type="button" data-legacy-click="setDesignSubTab('mission-control')" id="subtab-btn-mission-control" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.mission_control">🚀 Mission Control</button>
            <button type="button" data-legacy-click="setDesignSubTab('master-chat')" id="subtab-btn-master-chat" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.master_chat">💬 Master-Chat</button>
            <button type="button" data-legacy-click="setDesignSubTab('inbox')" id="subtab-btn-inbox" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.inbox">📥 Inbox</button>
            <button type="button" data-legacy-click="setDesignSubTab('automation')" id="subtab-btn-automation" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.automation">⚙️ Automation</button>
            <button type="button" data-legacy-click="setDesignSubTab('new-task')" id="subtab-btn-new-task" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.neue_aufgabe">➕ Neue Aufgabe</button>
            <button type="button" data-legacy-click="setDesignSubTab('comm')" id="subtab-btn-comm" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.interne_kommunikation">📡 Interne Kommunikation</button>
            <button type="button" data-legacy-click="setDesignSubTab('showroom')" id="subtab-btn-showroom" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.showroom">🖼️ Showroom</button>
            <button type="button" data-legacy-click="setDesignSubTab('library')" id="subtab-btn-library" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.bibliothek">📚 Bibliothek</button>
            <button type="button" data-legacy-click="setDesignSubTab('ai-mastermind')" id="subtab-btn-ai-mastermind" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.decision_engine">🧠 Decision Engine</button>
            <button type="button" data-legacy-click="setDesignSubTab('research')" id="subtab-btn-research" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.research_lab">🔬 Research Lab</button>
            <button type="button" data-legacy-click="setDesignSubTab('omniroute')" id="subtab-btn-omniroute" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.omniroute">🌐 OmniRoute</button>
            <button type="button" data-legacy-click="setDesignSubTab('guardian')" id="subtab-btn-guardian" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.guardian">🛡️ Guardian</button>
            <button type="button" data-legacy-click="setDesignSubTab('log-stream')" id="subtab-btn-log-stream" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.log_stream">📜 Log-Stream</button>
            <button type="button" data-legacy-click="setDesignSubTab('design-system')" id="subtab-btn-design-system" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.design_system">🧩 Design-System</button>
            <button type="button" data-legacy-click="setDesignSubTab('crm')" id="subtab-btn-crm" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.crm">🏢 CRM</button>
            <button type="button" data-legacy-click="setDesignSubTab('customcss')" id="subtab-btn-customcss" className="design-subtab-btn px-2.5 py-1.5 font-bold border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition shrink-0" data-i18n="settings.design.css_editor">💻 CSS-Editor</button>
          </div>
          <div id="subtab-content-global" className="space-y-3">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.farben_flaechen">Farben &amp; Flächen</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.hintergrundseite_page_bg">Hintergrundseite (Page-Bg)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--page-bg)' }}></span>
                  <input type="text" id="hex-color-bg" value="#f8fafc" data-legacy-input="onCustomizerFieldInput('colorBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-bg" data-legacy-change="onCustomizerFieldInput('colorBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.sidebar_hintergrund">Sidebar Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-sidebar" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--sidebar-bg)' }}></span>
                  <input type="text" id="hex-color-sidebar" value="#ffffff" data-legacy-input="onCustomizerFieldInput('colorSidebar', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-sidebar" data-legacy-change="onCustomizerFieldInput('colorSidebar', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.kacheln_cards_hintergrund">Kacheln / Cards Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-card" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--card-bg)' }}></span>
                  <input type="text" id="hex-color-card" value="#ffffff" data-legacy-input="onCustomizerFieldInput('colorCard', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-card" data-legacy-change="onCustomizerFieldInput('colorCard', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.eingabefelder_hintergrund_input_bg">Eingabefelder Hintergrund (Input-Bg)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-input" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--input-bg)' }}></span>
                  <input type="text" id="hex-color-input" value="#ffffff" data-legacy-input="onCustomizerFieldInput('colorInput', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-input" data-legacy-change="onCustomizerFieldInput('colorInput', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.akzentfarbe_crm_red">Akzentfarbe (CRM Red)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-accent" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--accent)' }}></span>
                  <input type="text" id="hex-color-accent" value="#ef233c" data-legacy-input="onCustomizerFieldInput('colorAccent', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-accent" data-legacy-change="onCustomizerFieldInput('colorAccent', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.rahmenfarbe_global_border">Rahmenfarbe Global (Border)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--border)' }}></span>
                  <input type="text" id="hex-color-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('colorBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-border" data-legacy-change="onCustomizerFieldInput('colorBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.textfarbe_primaer">Textfarbe Primär</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-text-primary" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--text-primary)' }}></span>
                  <input type="text" id="hex-color-text-primary" value="#0f172a" data-legacy-input="onCustomizerFieldInput('colorTextPrimary', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-text-primary" data-legacy-change="onCustomizerFieldInput('colorTextPrimary', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.textfarbe_sekundaer">Textfarbe Sekundär</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-text-secondary" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--text-secondary)' }}></span>
                  <input type="text" id="hex-color-text-secondary" value="#475569" data-legacy-input="onCustomizerFieldInput('colorTextSecondary', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-text-secondary" data-legacy-change="onCustomizerFieldInput('colorTextSecondary', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.textfarbe_dezent_muted">Textfarbe Dezent (Muted)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-color-text-muted" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--text-muted)' }}></span>
                  <input type="text" id="hex-color-text-muted" value="#94a3b8" data-legacy-input="onCustomizerFieldInput('colorTextMuted', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-color-text-muted" data-legacy-change="onCustomizerFieldInput('colorTextMuted', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2.5 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.geometrie_rahmen_typografie">Geometrie, Rahmen &amp; Typografie</h5>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.rahmendicke">Rahmendicke</span><span id="val-border-width" data-i18n="settings.design.1px">1px</span></div>
                <input type="range" id="opt-border-width" min="1" max="4" value="1" data-legacy-input="onCustomizerFieldInput('borderWidth', this.value)" className="w-full" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.eckenabrundung">Eckenabrundung</span><span id="val-border-radius" data-i18n="settings.design.8px">8px</span></div>
                <input type="range" id="opt-border-radius" min="0" max="24" value="8" data-legacy-input="onCustomizerFieldInput('borderRadius', this.value)" className="w-full" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.kachel_padding">Kachel-Padding</span><span id="val-card-padding" data-i18n="settings.design.16px">16px</span></div>
                <input type="range" id="opt-card-padding" min="8" max="28" value="16" data-legacy-input="onCustomizerFieldInput('cardPadding', this.value)" className="w-full" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.schriftgroesse">Schriftgröße</span><span id="val-font-size" data-i18n="settings.design.14px">14px</span></div>
                <input type="range" id="opt-font-size" min="11" max="18" value="14" data-legacy-input="onCustomizerFieldInput('fontSize', this.value)" className="w-full" />
              </div>
              <div className="space-y-1">
                <label className="block text-[var(--foreground)] font-semibold" data-i18n="settings.design.schriftart">Schriftart</label>
                <select id="opt-font-family" data-legacy-change="onCustomizerFieldInput('fontFamily', this.value)" className="w-full bg-[var(--card)] border border-[var(--border)] rounded p-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer">
                  <option value="'Inter', sans-serif" data-i18n="settings.design.inter_standard_crm">Inter (Standard CRM)</option>
                  <option value="\'Outfit\', sans-serif" selected data-i18n="settings.design.outfit_rund_hochwertig">Outfit (Rund &amp; Hochwertig)</option>
                  <option value="'Plus Jakarta Sans', sans-serif" data-i18n="settings.design.plus_jakarta_sans">Plus Jakarta Sans</option>
                  <option value="'Space Grotesk', sans-serif" data-i18n="settings.design.space_grotesk">Space Grotesk</option>
                  <option value="'JetBrains Mono', monospace" data-i18n="settings.design.jetbrains_mono">JetBrains Mono</option>
                  <option value="'Fira Code', monospace" data-i18n="settings.design.fira_code">Fira Code</option>
                  <option value="'Playfair Display', serif" data-i18n="settings.design.playfair_display">Playfair Display</option>
                  <option value="'Cinzel', serif" data-i18n="settings.design.cinzel">Cinzel</option>
                </select>
              </div>
            </div>
          </div>
          <div id="subtab-content-tags" className="hidden space-y-3">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2 shadow-xs">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.live_vorschau_tags_badges">Live-Vorschau: TAGs &amp; Badges</span>
              <div className="flex flex-wrap items-center gap-2 p-3 bg-[var(--card)] rounded-lg border border-[var(--border)]">
                <span className="archon-tag px-2.5 py-1 font-semibold inline-flex items-center gap-1">
                  <span data-i18n="settings.design.strategy_planning">💡 Strategy &amp; Planning</span>
                  <span className="text-rose-500 font-bold ml-1">✕</span>
                </span>
                <span className="archon-tag px-2.5 py-1 font-semibold inline-flex items-center gap-1">
                  <span data-i18n="settings.design.python_pro">⚡ Python Pro</span>
                  <span className="text-rose-500 font-bold ml-1">✕</span>
                </span>
                <button className="prof-cat-btn px-2.5 py-1 font-bold border shrink-0" data-i18n="settings.design.inaktiv_pill">Inaktiv Pill</button>
                <button className="prof-cat-btn active-cat px-2.5 py-1 font-bold border shrink-0" data-i18n="settings.design.aktiv_pill">Aktiv Pill</button>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.skill_tags_badges">Skill-Tags &amp; Badges</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tag_hintergrundfarbe">TAG Hintergrundfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-tag-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--tag-bg)' }}></span>
                  <input type="text" id="hex-tag-bg" value="#fff1f2" data-legacy-input="onCustomizerFieldInput('tagBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-tag-bg" data-legacy-change="onCustomizerFieldInput('tagBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tag_schriftfarbe">TAG Schriftfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-tag-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--tag-text)' }}></span>
                  <input type="text" id="hex-tag-text" value="#9f1239" data-legacy-input="onCustomizerFieldInput('tagText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-tag-text" data-legacy-change="onCustomizerFieldInput('tagText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tag_rahmenfarbe_border">TAG Rahmenfarbe (Border)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-tag-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--tag-border)' }}></span>
                  <input type="text" id="hex-tag-border" value="#fecdd3" data-legacy-input="onCustomizerFieldInput('tagBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-tag-border" data-legacy-change="onCustomizerFieldInput('tagBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.tag_eckenabrundung">TAG Eckenabrundung</span><span id="val-tag-radius" data-i18n="settings.design.6px">6px</span></div>
                <input type="range" id="opt-tag-radius" min="0" max="20" value="6" data-legacy-input="onCustomizerFieldInput('tagRadius', this.value)" className="w-full" />
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.domaenen_filter_kategorie_pills">Domänen-Filter &amp; Kategorie-Pills</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.inaktiv_hintergrund">Inaktiv Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-cat-pill-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--cat-pill-bg)' }}></span>
                  <input type="text" id="hex-cat-pill-bg" value="#f1f5f9" data-legacy-input="onCustomizerFieldInput('catPillBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-cat-pill-bg" data-legacy-change="onCustomizerFieldInput('catPillBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.inaktiv_schriftfarbe">Inaktiv Schriftfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-cat-pill-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--cat-pill-text)' }}></span>
                  <input type="text" id="hex-cat-pill-text" value="#334155" data-legacy-input="onCustomizerFieldInput('catPillText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-cat-pill-text" data-legacy-change="onCustomizerFieldInput('catPillText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.inaktiv_rahmen">Inaktiv Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-cat-pill-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--cat-pill-border)' }}></span>
                  <input type="text" id="hex-cat-pill-border" value="#cbd5e1" data-legacy-input="onCustomizerFieldInput('catPillBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-cat-pill-border" data-legacy-change="onCustomizerFieldInput('catPillBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.aktiv_hintergrund">Aktiv Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-cat-pill-active-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--cat-pill-active-bg)' }}></span>
                  <input type="text" id="hex-cat-pill-active-bg" value="#0f172a" data-legacy-input="onCustomizerFieldInput('catPillActiveBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-cat-pill-active-bg" data-legacy-change="onCustomizerFieldInput('catPillActiveBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.aktiv_schriftfarbe">Aktiv Schriftfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-cat-pill-active-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--cat-pill-active-text)' }}></span>
                  <input type="text" id="hex-cat-pill-active-text" value="#ffffff" data-legacy-input="onCustomizerFieldInput('catPillActiveText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-cat-pill-active-text" data-legacy-change="onCustomizerFieldInput('catPillActiveText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
            </div>
          </div>
          <div id="subtab-content-profiles" className="hidden space-y-2">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.inseln_haupt_container">Inseln / Haupt-Container</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.insel_panel_hintergrund">Insel / Panel Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-panel-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-panel-bg)' }}></span>
                  <input type="text" id="hex-prof-panel-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('profPanelBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-panel-bg" data-legacy-change="onCustomizerFieldInput('profPanelBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.insel_panel_rahmen">Insel / Panel Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-panel-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-panel-border)' }}></span>
                  <input type="text" id="hex-prof-panel-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('profPanelBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-panel-border" data-legacy-change="onCustomizerFieldInput('profPanelBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.profil_karten_auswahl">Profil-Karten &amp; Auswahl</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.profil_karten_hintergrund">Profil-Karten Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-card-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-card-bg)' }}></span>
                  <input type="text" id="hex-prof-card-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('profCardBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-card-bg" data-legacy-change="onCustomizerFieldInput('profCardBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.profil_karten_rahmen">Profil-Karten Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-card-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-card-border)' }}></span>
                  <input type="text" id="hex-prof-card-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('profCardBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-card-border" data-legacy-change="onCustomizerFieldInput('profCardBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ausgewaehlte_karte_hintergrund">Ausgewählte Karte Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-card-selected-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-card-selected-bg)' }}></span>
                  <input type="text" id="hex-prof-card-selected-bg" value="rgba(239, 35, 60, 0.06)" data-legacy-input="onCustomizerFieldInput('profCardSelectedBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-card-selected-bg" data-legacy-change="onCustomizerFieldInput('profCardSelectedBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ausgewaehlte_karte_rahmen_crm_red">Ausgewählte Karte Rahmen (CRM Red)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-card-selected-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-card-selected-border)' }}></span>
                  <input type="text" id="hex-prof-card-selected-border" value="#ef233c" data-legacy-input="onCustomizerFieldInput('profCardSelectedBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-card-selected-border" data-legacy-change="onCustomizerFieldInput('profCardSelectedBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.skills_badges">Skills &amp; Badges</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.skill_badge_hintergrund">Skill-Badge Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-skill-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-skill-bg)' }}></span>
                  <input type="text" id="hex-prof-skill-bg" value="#fff1f2" data-legacy-input="onCustomizerFieldInput('profSkillBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-skill-bg" data-legacy-change="onCustomizerFieldInput('profSkillBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.skill_badge_textfarbe">Skill-Badge Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-skill-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-skill-text)' }}></span>
                  <input type="text" id="hex-prof-skill-text" value="#9f1239" data-legacy-input="onCustomizerFieldInput('profSkillText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-skill-text" data-legacy-change="onCustomizerFieldInput('profSkillText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.skill_badge_rahmen">Skill-Badge Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-skill-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-skill-border)' }}></span>
                  <input type="text" id="hex-prof-skill-border" value="#fecdd3" data-legacy-input="onCustomizerFieldInput('profSkillBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-skill-border" data-legacy-change="onCustomizerFieldInput('profSkillBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.eingabefelder_formulare">Eingabefelder &amp; Formulare</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.eingabefelder_hintergrund">Eingabefelder Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-input-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-input-bg)' }}></span>
                  <input type="text" id="hex-prof-input-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('profInputBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-input-bg" value="#ffffff" data-legacy-change="onCustomizerFieldInput('profInputBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.eingabefelder_rahmen">Eingabefelder Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-input-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-input-border)' }}></span>
                  <input type="text" id="hex-prof-input-border" value="#cbd5e1" data-legacy-input="onCustomizerFieldInput('profInputBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-input-border" data-legacy-change="onCustomizerFieldInput('profInputBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.eingabefelder_schriftfarbe">Eingabefelder Schriftfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-input-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-input-text)' }}></span>
                  <input type="text" id="hex-prof-input-text" value="#000000" data-legacy-input="onCustomizerFieldInput('profInputText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-input-text" data-legacy-change="onCustomizerFieldInput('profInputText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.text_schriftfarben">Text- &amp; Schriftfarben</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.titel_ueberschriften">Titel &amp; Überschriften</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-title-color" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-title-color)' }}></span>
                  <input type="text" id="hex-prof-title-color" value="#000000" data-legacy-input="onCustomizerFieldInput('profTitleColor', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-title-color" data-legacy-change="onCustomizerFieldInput('profTitleColor', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.stellenbeschreibung_rollen">Stellenbeschreibung &amp; Rollen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-role-color" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-role-color)' }}></span>
                  <input type="text" id="hex-prof-role-color" value="#000000" data-legacy-input="onCustomizerFieldInput('profRoleColor', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-role-color" data-legacy-change="onCustomizerFieldInput('profRoleColor', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.feld_labels_beschriftungen">Feld-Labels &amp; Beschriftungen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-label-color" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-label-color)' }}></span>
                  <input type="text" id="hex-prof-label-color" value="#000000" data-legacy-input="onCustomizerFieldInput('profLabelColor', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-label-color" data-legacy-change="onCustomizerFieldInput('profLabelColor', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.fliesstext_beschreibungen">Fließtext &amp; Beschreibungen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-desc-color" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-desc-color)' }}></span>
                  <input type="text" id="hex-prof-desc-color" value="#000000" data-legacy-input="onCustomizerFieldInput('profDescColor', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-desc-color" data-legacy-change="onCustomizerFieldInput('profDescColor', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.tools_mcp_werkzeuge">Tools &amp; MCP-Werkzeuge</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_aktiv_hintergrund">Tool Aktiv Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-active-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-active-bg)' }}></span>
                  <input type="text" id="hex-prof-tool-active-bg" value="#ecfdf5" data-legacy-input="onCustomizerFieldInput('profToolActiveBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-active-bg" data-legacy-change="onCustomizerFieldInput('profToolActiveBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_aktiv_rahmen">Tool Aktiv Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-active-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-active-border)' }}></span>
                  <input type="text" id="hex-prof-tool-active-border" value="#a7f3d0" data-legacy-input="onCustomizerFieldInput('profToolActiveBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-active-border" data-legacy-change="onCustomizerFieldInput('profToolActiveBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_aktiv_textfarbe">Tool Aktiv Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-active-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-active-text)' }}></span>
                  <input type="text" id="hex-prof-tool-active-text" value="#065f46" data-legacy-input="onCustomizerFieldInput('profToolActiveText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-active-text" data-legacy-change="onCustomizerFieldInput('profToolActiveText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_inaktiv_hintergrund">Tool Inaktiv Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-inactive-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-inactive-bg)' }}></span>
                  <input type="text" id="hex-prof-tool-inactive-bg" value="#f8fafc" data-legacy-input="onCustomizerFieldInput('profToolInactiveBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-inactive-bg" data-legacy-change="onCustomizerFieldInput('profToolInactiveBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_inaktiv_rahmen">Tool Inaktiv Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-inactive-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-inactive-border)' }}></span>
                  <input type="text" id="hex-prof-tool-inactive-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('profToolInactiveBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-inactive-border" data-legacy-change="onCustomizerFieldInput('profToolInactiveBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.tool_inaktiv_textfarbe">Tool Inaktiv Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-prof-tool-inactive-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--prof-tool-inactive-text)' }}></span>
                  <input type="text" id="hex-prof-tool-inactive-text" value="#64748b" data-legacy-input="onCustomizerFieldInput('profToolInactiveText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-prof-tool-inactive-text" data-legacy-change="onCustomizerFieldInput('profToolInactiveText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.schatten_tiefe">Schatten &amp; Tiefe</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.button_schatten">Button-Schatten</span>
                <div className="flex items-center gap-2">
                  <select id="select-button-shadow" data-legacy-change="onCustomizerFieldInput('buttonShadow', this.value)" className="w-48 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]">
                    <option value="none" data-i18n="settings.design.kein_schatten">Kein Schatten</option>
                    <option value="0 1px 2px rgba(0,0,0,0.05)" data-i18n="settings.design.subtil_1px">Subtil (1px)</option>
                    <option value="0 2px 4px rgba(0,0,0,0.06)" selected data-i18n="settings.design.standard_2px">Standard (2px)</option>
                    <option value="0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)" data-i18n="settings.design.mittel_4px">Mittel (4px)</option>
                    <option value="0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)" data-i18n="settings.design.stark_10px">Stark (10px)</option>
                  </select>
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.insel_panel_schatten">Insel / Panel-Schatten</span>
                <div className="flex items-center gap-2">
                  <select id="select-panel-shadow" data-legacy-change="onCustomizerFieldInput('panelShadow', this.value)" className="w-48 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]">
                    <option value="none" data-i18n="settings.design.kein_schatten_flat">Kein Schatten (Flat)</option>
                    <option value="0 1px 3px rgba(0,0,0,0.05)" data-i18n="settings.design.subtil_1px">Subtil (1px)</option>
                    <option value="0 4px 20px -4px rgba(0,0,0,0.06), 0 2px 6px -1px rgba(0,0,0,0.03)" selected data-i18n="settings.design.freischwebend_crm_standard">Freischwebend CRM (Standard)</option>
                    <option value="0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.05)" data-i18n="settings.design.prominent_elevated">Prominent (Elevated)</option>
                    <option value="0 20px 35px -5px rgba(0,0,0,0.15)" data-i18n="settings.design.dramatisch_high_float">Dramatisch (High Float)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
          <div id="subtab-content-personalakte" className="hidden space-y-2">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.design.modal_dialog_flaechen">Modal &amp; Dialog-Flächen</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.modal_hintergrund_dialog_bg">Modal Hintergrund (Dialog-Bg)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-modal-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-modal-bg)' }}></span>
                  <input type="text" id="hex-pa-modal-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('paModalBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-modal-bg" data-legacy-change="onCustomizerFieldInput('paModalBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.modal_rahmenfarbe_border">Modal Rahmenfarbe (Border)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-modal-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-modal-border)' }}></span>
                  <input type="text" id="hex-pa-modal-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('paModalBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-modal-border" data-legacy-change="onCustomizerFieldInput('paModalBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.header_tabs_leiste_hintergrund">Header &amp; Tabs Leiste Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-header-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-header-bg)' }}></span>
                  <input type="text" id="hex-pa-header-bg" value="#f8fafc" data-legacy-input="onCustomizerFieldInput('paHeaderBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-header-bg" data-legacy-change="onCustomizerFieldInput('paHeaderBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.inhaltsboxen_kacheln_hintergrund">Inhaltsboxen / Kacheln Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-card-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-card-bg)' }}></span>
                  <input type="text" id="hex-pa-card-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('paCardBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-card-bg" data-legacy-change="onCustomizerFieldInput('paCardBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.inhaltsboxen_rahmenfarbe">Inhaltsboxen Rahmenfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-card-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-card-border)' }}></span>
                  <input type="text" id="hex-pa-card-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('paCardBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-card-border" data-legacy-change="onCustomizerFieldInput('paCardBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.typografie_akzentfarben">Typografie &amp; Akzentfarben</h5>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ueberschriften_textfarbe">Überschriften Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-title-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-title-text)' }}></span>
                  <input type="text" id="hex-pa-title-text" value="#0f172a" data-legacy-input="onCustomizerFieldInput('paTitleText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-title-text" data-legacy-change="onCustomizerFieldInput('paTitleText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.fliesstext_werte">Fließtext &amp; Werte</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-body-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-body-text)' }}></span>
                  <input type="text" id="hex-pa-body-text" value="#334155" data-legacy-input="onCustomizerFieldInput('paBodyText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-body-text" data-legacy-change="onCustomizerFieldInput('paBodyText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.labels_dezent_muted">Labels / Dezent (Muted)</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-muted-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-muted-text)' }}></span>
                  <input type="text" id="hex-pa-muted-text" value="#64748b" data-legacy-input="onCustomizerFieldInput('paMutedText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-muted-text" data-legacy-change="onCustomizerFieldInput('paMutedText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.akzent_aktive_tab_linie">Akzent &amp; Aktive Tab-Linie</span>
                <div className="flex items-center gap-2">
                  <span id="circle-pa-text-black dark:text-white" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--pa-text-black dark:text-white)' }}></span>
                  <input type="text" id="hex-pa-text-black dark:text-white" value="#ef233c" data-legacy-input="onCustomizerFieldInput('paAccentColor', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <input type="color" id="picker-pa-text-black dark:text-white" data-legacy-change="onCustomizerFieldInput('paAccentColor', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <h5 className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] pt-1" data-i18n="settings.design.geometrie_backdrop">Geometrie &amp; Backdrop</h5>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.modal_eckenabrundung">Modal Eckenabrundung</span><span id="val-pa-modal-radius" data-i18n="settings.design.16px">16px</span></div>
                <input type="range" id="opt-pa-modal-radius" min="0" max="32" value="16" data-legacy-input="onCustomizerFieldInput('paModalRadius', this.value)" className="w-full" />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[var(--foreground)] font-semibold"><span data-i18n="settings.design.backdrop_abdunkelung">Backdrop Abdunkelung</span><span id="val-pa-backdrop-opacity">70%</span></div>
                <input type="range" id="opt-pa-backdrop-opacity" min="10" max="95" value="70" data-legacy-input="onCustomizerFieldInput('paBackdropOpacity', this.value)" className="w-full" />
              </div>
              <div className="pt-2">
                <button type="button" data-legacy-click="openPersonalakteModal()" className="w-full py-2 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-300 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs">
                  <i data-lucide="eye" className="w-3.5 h-3.5"></i> <span data-i18n="settings.design.personalakte_live_oeffnen_testen">Personalakte live öffnen &amp; testen</span>
                </button>
              </div>
            </div>
          </div>
          <div id="subtab-content-mastermind" className="hidden space-y-2">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.board_kachel_hintergrund">Board / Kachel Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-mm-card-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--mm-card-bg)' }}></span>
                  <input type="text" id="hex-mm-card-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('mmCardBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-mm-card-bg" data-legacy-change="onCustomizerFieldInput('mmCardBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.debatte_bubble_hintergrund">Debatte Bubble Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-mm-bubble-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--mm-bubble-bg)' }}></span>
                  <input type="text" id="hex-mm-bubble-bg" value="#f8fafc" data-legacy-input="onCustomizerFieldInput('mmBubbleBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-mm-bubble-bg" data-legacy-change="onCustomizerFieldInput('mmBubbleBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.debatte_bubble_rahmen">Debatte Bubble Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-mm-bubble-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--mm-bubble-border)' }}></span>
                  <input type="text" id="hex-mm-bubble-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('mmBubbleBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-mm-bubble-border" data-legacy-change="onCustomizerFieldInput('mmBubbleBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.debatte_bubble_textfarbe">Debatte Bubble Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-mm-bubble-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--mm-bubble-text)' }}></span>
                  <input type="text" id="hex-mm-bubble-text" value="#0f172a" data-legacy-input="onCustomizerFieldInput('mmBubbleText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-mm-bubble-text" data-legacy-change="onCustomizerFieldInput('mmBubbleText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
            </div>
          </div>
          <div id="subtab-content-pipeline" className="hidden space-y-2">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.kanban_spalten_hintergrund">Kanban Spalten Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-kanban-col-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--kanban-col-bg)' }}></span>
                  <input type="text" id="hex-kanban-col-bg" value="#f1f5f9" data-legacy-input="onCustomizerFieldInput('kanbanColBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-kanban-col-bg" data-legacy-change="onCustomizerFieldInput('kanbanColBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.kanban_spalten_rahmen">Kanban Spalten Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-kanban-col-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--kanban-col-border)' }}></span>
                  <input type="text" id="hex-kanban-col-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('kanbanColBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-kanban-col-border" data-legacy-change="onCustomizerFieldInput('kanbanColBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ticket_karte_hintergrund">Ticket Karte Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-kanban-card-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--kanban-card-bg)' }}></span>
                  <input type="text" id="hex-kanban-card-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('kanbanCardBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-kanban-card-bg" data-legacy-change="onCustomizerFieldInput('kanbanCardBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ticket_karte_rahmen">Ticket Karte Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-kanban-card-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--kanban-card-border)' }}></span>
                  <input type="text" id="hex-kanban-card-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('kanbanCardBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-kanban-card-border" data-legacy-change="onCustomizerFieldInput('kanbanCardBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.ticket_karte_textfarbe">Ticket Karte Textfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-kanban-card-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--kanban-card-text)' }}></span>
                  <input type="text" id="hex-kanban-card-text" value="#0f172a" data-legacy-input="onCustomizerFieldInput('kanbanCardText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-kanban-card-text" data-legacy-change="onCustomizerFieldInput('kanbanCardText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
            </div>
          </div>
          <div id="subtab-content-dashboard" className="hidden space-y-2">
            <div className="border border-[var(--border)] rounded-xl p-3 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.metrik_kachel_hintergrund">Metrik Kachel Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-dash-card-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--dash-card-bg)' }}></span>
                  <input type="text" id="hex-dash-card-bg" value="#ffffff" data-legacy-input="onCustomizerFieldInput('dashCardBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-dash-card-bg" data-legacy-change="onCustomizerFieldInput('dashCardBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.metrik_kachel_rahmen">Metrik Kachel Rahmen</span>
                <div className="flex items-center gap-2">
                  <span id="circle-dash-card-border" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--dash-card-border)' }}></span>
                  <input type="text" id="hex-dash-card-border" value="#e2e8f0" data-legacy-input="onCustomizerFieldInput('dashCardBorder', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-dash-card-border" data-legacy-change="onCustomizerFieldInput('dashCardBorder', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.terminal_hintergrund">Terminal Hintergrund</span>
                <div className="flex items-center gap-2">
                  <span id="circle-dash-terminal-bg" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--dash-terminal-bg)' }}></span>
                  <input type="text" id="hex-dash-terminal-bg" value="#090d16" data-legacy-input="onCustomizerFieldInput('dashTerminalBg', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-dash-terminal-bg" data-legacy-change="onCustomizerFieldInput('dashTerminalBg', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
              <div className="color-row flex items-center justify-between gap-3 p-1.5 rounded bg-[var(--card)] border border-[var(--border)]">
                <span className="font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.design.terminal_schriftfarbe">Terminal Schriftfarbe</span>
                <div className="flex items-center gap-2">
                  <span id="circle-dash-terminal-text" className="w-5 h-5 rounded-full border border-slate-300 shadow-xs inline-block" style={{ backgroundColor: 'var(--dash-terminal-text)' }}></span>
                  <input type="text" id="hex-dash-terminal-text" value="#22c55e" data-legacy-input="onCustomizerFieldInput('dashTerminalText', this.value)" className="w-24 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)]" />
                  <input type="color" id="picker-dash-terminal-text" data-legacy-change="onCustomizerFieldInput('dashTerminalText', this.value)" className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0" />
                </div>
              </div>
            </div>
          </div>
          <div id="subtab-content-palette" className="hidden space-y-3">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[10.5px] uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.design.kanban_farbpalette_spalten_header">KANBAN-FARBPALETTE (SPALTEN-HEADER)</h4>
                <span id="kanban-palette-source" className="text-[9px] font-mono text-[var(--muted-foreground)]"></span>
              </div>
              <div id="kanban-palette-editor" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="text-[11px] text-[var(--muted-foreground)] font-mono italic">Lade Farbpalette…</div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button type="button" data-legacy-click="saveKanbanPaletteFromSettings()" className="bg-[var(--primary)] hover:opacity-90 text-[var(--primary-foreground)] font-bold px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer shadow-xs" data-i18n="settings.design.speichern_2">💾 Speichern</button>
                <button type="button" data-legacy-click="resetKanbanPaletteInSettings()" className="bg-[var(--secondary)] hover:opacity-90 text-[var(--foreground)] border border-[var(--border)] font-bold px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer" data-i18n="settings.design.posteo_standard">↩ Posteo-Standard</button>
              </div>
            </div>
          </div>
          <div id="subtab-content-mission-control" className="hidden space-y-3"></div>
          <div id="subtab-content-master-chat" className="hidden space-y-3"></div>
          <div id="subtab-content-inbox" className="hidden space-y-3"></div>
          <div id="subtab-content-automation" className="hidden space-y-3"></div>
          <div id="subtab-content-new-task" className="hidden space-y-3"></div>
          <div id="subtab-content-comm" className="hidden space-y-3"></div>
          <div id="subtab-content-showroom" className="hidden space-y-3"></div>
          <div id="subtab-content-library" className="hidden space-y-3"></div>
          <div id="subtab-content-ai-mastermind" className="hidden space-y-3"></div>
          <div id="subtab-content-research" className="hidden space-y-3"></div>
          <div id="subtab-content-omniroute" className="hidden space-y-3"></div>
          <div id="subtab-content-guardian" className="hidden space-y-3"></div>
          <div id="subtab-content-log-stream" className="hidden space-y-3"></div>
          <div id="subtab-content-design-system" className="hidden space-y-3"></div>
          <div id="subtab-content-crm" className="hidden space-y-3"></div>
          <div id="subtab-content-customcss" className="hidden space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-[var(--foreground)] text-xs" data-i18n="settings.design.live_css_editor">💻 Live CSS-Editor</h4>
                <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.design.schreibe_benutzerdefinierte_css_regeln_fue">Schreibe benutzerdefinierte CSS-Regeln für beliebige Sektionen oder globale Komponenten.</p>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono flex-wrap">
                <button type="button" data-legacy-click="insertCssSnippet('#view-agent-profiles')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.agentenprofile_2">+ Agentenprofile</button>
                <button type="button" data-legacy-click="insertCssSnippet('#view-ai-mastermind')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.mastermind">+ Mastermind</button>
                <button type="button" data-legacy-click="insertCssSnippet('#ops-new-task-modal')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.neue_aufgabe_2">+ Neue Aufgabe</button>
                <button type="button" data-legacy-click="insertCssSnippet('#ops-view-comm')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.kommunikation">+ Kommunikation</button>
                <button type="button" data-legacy-click="insertCssSnippet('#view-showroom')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.showroom_2">+ Showroom</button>
                <button type="button" data-legacy-click="insertCssSnippet('#view-research')" className="px-2 py-1 rounded bg-slate-100 dark:bg-neutral-800 border border-[var(--border)] text-[var(--foreground)] hover:border-[#EF233C]" data-i18n="settings.design.research">+ Research</button>
              </div>
            </div>
            <textarea id="custom-user-css-editor" data-legacy-input="liveApplyCustomCSS(this.value)" className="w-full bg-slate-950 text-slate-100 p-3 rounded-xl font-mono text-xs h-48 leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#EF233C] border border-slate-800 resize-none overflow-y-auto" placeholder="/* Schreibe hier eigenes CSS... */
#view-agent-profiles .theme-card {
  border-radius: 12px;
}
" data-i18n-placeholder="settings.design.placeholder_schreibe_hier_eigenes_css_view"></textarea>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.design.wird_automatisch_im_browser_gespeichert_un">Wird automatisch im Browser gespeichert und live angewendet.</span>
              <button type="button" data-legacy-click="saveCustomCSSToStorage()" className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer shadow-xs">
                <i data-lucide="check" className="w-3.5 h-3.5 text-green-400"></i> <span data-i18n="settings.design.css_sichern">CSS Sichern</span>
              </button>
            </div>
          </div>
          </template>
        </div>
    </>
  );
}

export default SettingsDesignTab;
