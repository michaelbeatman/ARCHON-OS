// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function GuardianBersichtSubView() {
  return (
    <>
<div id="view-guardian" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="guardian-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="hidden" aria-hidden="true">
        <img id="guardian-main-header-img" src="/static/img/cadre_icons/guardian_overview.png" alt="Token Guard" className="hidden" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 data-i18n="view.guardian.title" id="guardian-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Token Guard — Übersicht</h2>
          <button type="button" data-legacy-click="openContextHelp('guardian')" data-i18n-title="view.guardian.title_help" title="Hilfe zu Guardian &amp; Token Analytics" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> <span data-i18n="view.guardian.status_active">Wächter aktiv</span>
          </span>
          <div id="guard-idle-container" className="hidden md:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--secondary)] text-[10.5px] font-mono text-[var(--muted-foreground)] shrink-0" data-i18n-title="view.guardian.idle_title" title="Zeitspanne seit der letzten protokollierten LLM-Aktivität">
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-400"></span>
            <span data-i18n="view.guardian.idle_label">Inaktiv:</span>
            <span className="font-bold text-[var(--foreground)]" id="guard-idle-badge">--</span>
            <span className="text-[9.5px] text-[var(--muted-foreground)] pl-1 border-l border-[var(--border)]" id="guard-checked-badge">Stand: --:--:--</span>
          </div>
        </div>
        <p data-i18n="view.guardian.subtitle" id="guardian-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Kostenkontrolle, Schleifenschutz und Echtzeit-Telemetrie aller Agenten</p>
      </div>
    </div>
    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <div className="flex items-center bg-[var(--secondary)] border border-[var(--border)] rounded-xl p-0.5 text-xs font-mono shrink-0">
        <button data-i18n="view.guardian.tf_24h" data-legacy-click="setGuardianTimeframe('24h')" id="guard-tf-btn-24h" className="py-1 px-2.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition font-bold cursor-pointer text-[11px]">24h</button>
        <button data-i18n="view.guardian.tf_7d" data-legacy-click="setGuardianTimeframe('7d')" id="guard-tf-btn-7d" className="py-1 px-2.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition font-bold cursor-pointer text-[11px]">7T</button>
        <button data-i18n="view.guardian.tf_30d" data-legacy-click="setGuardianTimeframe('30d')" id="guard-tf-btn-30d" className="py-1 px-2.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition font-bold cursor-pointer text-[11px]">30T</button>
        <button data-i18n="view.guardian.tf_all" data-legacy-click="setGuardianTimeframe('all')" id="guard-tf-btn-all" className="py-1 px-2.5 rounded-lg bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] shadow-2xs font-bold cursor-pointer text-[11px]">Alle</button>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button data-legacy-click="loadGuardianData(true)" id="guard-refresh-btn" className="h-8 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs" data-i18n-title="view.guardian.refresh_title" title="Guardian-Telemetrie jetzt aktualisieren">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="guard-refresh-icon" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
          <span data-i18n="view.guardian.refresh" className="hidden xl:inline">Aktualisieren</span>
        </button>
        <button data-legacy-click="clearGuardianCache()" className="h-8 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)] hover:opacity-80 text-[var(--foreground)] font-mono text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs" data-i18n-title="view.guardian.cache_clear_title" title="Cache leeren">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
          <span data-i18n="view.guardian.cache" className="hidden xl:inline">Cache</span>
        </button>
      </div>
      <div className="h-8 w-px bg-[var(--border)] mx-0.5 shrink-0"></div>
      <button type="button" id="guard-subtab-btn-overview" data-legacy-click="setGuardianSubTab('overview')" className="guardian-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.guardian.tab_overview_title" title="Übersicht &amp; Dashboard">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/guardian_overview.png" alt="Übersicht" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.guardian.tab_overview" className="guardian-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Übersicht</span>
      </button>
      <button type="button" id="guard-subtab-btn-sessions" data-legacy-click="setGuardianSubTab('sessions')" className="guardian-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.guardian.tab_sessions_title" title="Session-Detail-Verbrauch">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/guardian_sessions.png" alt="Sessions" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
          <span id="guard-sessions-badge" className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] leading-none">0</span>
        </div>
        <span data-i18n="view.guardian.tab_sessions" className="guardian-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Sessions</span>
      </button>
      <button type="button" id="guard-subtab-btn-concurrency" data-legacy-click="setGuardianSubTab('concurrency')" className="guardian-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.guardian.tab_throttle_title" title="Ressourcen &amp; Task-Drosselung">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/guardian_limits.png" alt="Drosselung" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
          <span id="guard-concurrency-badge" className="absolute -top-1 -right-1 px-1 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 leading-none">5</span>
        </div>
        <span data-i18n="view.guardian.tab_throttle" className="guardian-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Drosselung</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div id="guard-subview-overview" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[var(--card)] p-4 rounded-2xl border border-[var(--border)] shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
                <span className="text-xs font-bold uppercase tracking-wider font-mono"><span data-i18n="view.guardian.label_tokens_prefix">Tokens (</span><span data-i18n="view.guardian.tf_label_total" id="guard-kpi-tf-label">Gesamt</span>)</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-4 h-4 text-black dark:text-white" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
              </div>
              <div className="text-2xl font-extrabold font-mono text-[var(--foreground)]" id="guard-kpi-tokens">--</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-1 font-mono flex items-center justify-between">
                <span><span className="text-[var(--foreground)] font-bold" id="guard-kpi-calls">-- Calls</span> <span data-i18n="view.guardian.label_in_period">im Zeitraum</span></span>
                <span className="text-[var(--muted-foreground)] font-semibold" id="guard-kpi-idle" data-i18n-title="view.guardian.idle_hint" title="Zeit seit dem letzten Tokenverbrauch">Inaktiv: --</span>
              </div>
            </div>
            <div className="bg-[var(--card)] p-4 rounded-2xl border border-[var(--border)] shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
                <span data-i18n="view.guardian.kpi_cost_label" className="text-xs font-bold uppercase tracking-wider font-mono">Kosten (USD)</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dollar-sign w-4 h-4 text-[var(--foreground)]" data-lucide-rendered="dollar-sign"><path d="M12 3v18" /><path d="M17 5H9.5a1 1 0 000 7h5a1 1 0 010 7H6" /></svg>
              </div>
              <div className="text-2xl font-extrabold font-mono text-[var(--foreground)]" id="guard-kpi-cost">$--</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-1 font-mono">
                <span data-i18n="view.guardian.label_daily_budget">Tages-Budget:</span> <span className="font-bold text-[var(--foreground)]" id="guard-kpi-daily-budget">$--</span>
              </div>
            </div>
            <div className="bg-[var(--card)] p-4 rounded-2xl border border-[var(--border)] shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
                <span data-i18n="view.guardian.kpi_plugins_label" className="text-xs font-bold uppercase tracking-wider font-mono">Aktive Plugins</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-4 h-4 text-black dark:text-white" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
              </div>
              <div className="text-2xl font-extrabold font-mono text-[var(--foreground)]" id="guard-kpi-plugins">-- / 34</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-1 font-mono">
                <span id="guard-kpi-mcp-tools">-- MCP Tools</span> <span data-i18n="view.guardian.label_loaded">geladen</span>
              </div>
            </div>
            <div className="bg-[var(--card)] p-4 rounded-2xl border border-[var(--border)] shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-[var(--muted-foreground)] mb-1">
                <span data-i18n="view.guardian.kpi_top_label" className="text-xs font-bold uppercase tracking-wider font-mono">Top-Verursacher</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trending-up w-4 h-4 text-black dark:text-white" data-lucide-rendered="trending-up"><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg>
              </div>
              <div className="text-lg font-extrabold font-mono text-[var(--foreground)] truncate" id="guard-kpi-top-profile">--</div>
              <div className="text-[11px] text-[var(--muted-foreground)] mt-1 font-mono truncate" id="guard-kpi-top-tokens">
                -- Tokens verbraucht
              </div>
            </div>
          </div>
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-line-chart w-4 h-4 text-black dark:text-white" data-lucide-rendered="line-chart"><path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="m19 9-5 5-4-4-3 3" /></svg>
                <h2 data-i18n="view.guardian.chart_title" className="text-xs font-extrabold uppercase tracking-wider font-mono text-[var(--foreground)]">Token- &amp; Kostenverlauf (Spitzen &amp; Tage)</h2>
              </div>
              <span data-i18n="view.guardian.chart_subtitle" className="text-[11px] font-mono text-[var(--muted-foreground)]">Visualisierung nach Tagen</span>
            </div>
            <div className="w-full h-56 relative">
              <canvas id="guardian-trend-canvas" className="w-full h-full"></canvas>
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-6 space-y-6">
              <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-users w-4 h-4 text-[var(--muted-foreground)]" data-lucide-rendered="users"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></svg>
                    <h2 data-i18n="view.guardian.profiles_title" className="text-xs font-extrabold uppercase tracking-wider font-mono text-[var(--foreground)]">Verbrauch pro Agenten-Profil</h2>
                  </div>
                  <input type="text" id="guard-profile-filter" data-i18n-placeholder="view.guardian.ph_filter_profiles" placeholder="Profil filtern..." data-legacy-input="filterGuardianProfiles(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] placeholder-slate-400 font-mono w-40" />
                </div>
                <div className="overflow-x-auto max-h-[340px] custom-scrollbar">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-[var(--card)] text-[var(--muted-foreground)] border-b border-[var(--border)] sticky top-0">
                      <tr>
                        <th data-i18n="view.guardian.th_profile" className="py-2.5 px-4 font-bold">Profil</th>
                        <th data-i18n="view.guardian.th_calls" className="py-2.5 px-4 font-bold text-right">Calls</th>
                        <th data-i18n="view.guardian.th_tokens" className="py-2.5 px-4 font-bold text-right">Tokens</th>
                        <th data-i18n="view.guardian.th_cost" className="py-2.5 px-4 font-bold text-right">Kosten ($)</th>
                      </tr>
                    </thead>
                    <tbody id="guard-profiles-table-body" className="divide-y divide-slate-100">
                      <tr>
                        <td data-i18n="view.guardian.loading_profiles" colSpan={4} className="py-6 text-center text-black dark:text-white italic">Lade Profildaten...</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4 text-[var(--muted-foreground)]" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                    <h2 data-i18n="view.guardian.models_title" className="text-xs font-extrabold uppercase tracking-wider font-mono text-[var(--foreground)]">Verbrauch nach LLM-Modell</h2>
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[260px] custom-scrollbar">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-[var(--card)] text-[var(--muted-foreground)] border-b border-[var(--border)] sticky top-0">
                      <tr>
                        <th data-i18n="view.guardian.th_model" className="py-2.5 px-4 font-bold">Modell</th>
                        <th data-i18n="view.guardian.th_calls" className="py-2.5 px-4 font-bold text-right">Calls</th>
                        <th data-i18n="view.guardian.th_tokens" className="py-2.5 px-4 font-bold text-right">Tokens</th>
                        <th data-i18n="view.guardian.th_cost" className="py-2.5 px-4 font-bold text-right">Kosten ($)</th>
                      </tr>
                    </thead>
                    <tbody id="guard-models-table-body" className="divide-y divide-slate-100">
                      <tr>
                        <td data-i18n="view.guardian.loading_models" colSpan={4} className="py-6 text-center text-black dark:text-white italic">Lade Modelldaten...</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div className="xl:col-span-5 space-y-6">
              <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-4 h-4 text-[var(--muted-foreground)]" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
                    <h2 data-i18n="view.guardian.limits_title" className="text-xs font-extrabold uppercase tracking-wider font-mono text-[var(--foreground)]">Schutz-Schranken &amp; Budgets</h2>
                  </div>
                </div>
                <form id="guard-settings-form" data-legacy-submit="saveGuardianSettings(event)" className="p-5 space-y-4 text-xs font-mono">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label data-i18n="view.guardian.limit_context" className="block text-[var(--muted-foreground)] font-bold mb-1">Max Kontext (Tokens)</label>
                      <input type="number" step="1000" id="guard-set-max-context" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="32000" />
                      <span data-i18n="view.guardian.limit_context_hint" className="text-[10px] text-black dark:text-white">Schneidet Prompt ab</span>
                    </div>
                    <div>
                      <label data-i18n="view.guardian.limit_history" className="block text-[var(--muted-foreground)] font-bold mb-1">Max Chat-Historie</label>
                      <input type="number" id="guard-set-max-history" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="20" />
                      <span data-i18n="view.guardian.limit_history_hint" className="text-[10px] text-black dark:text-white">Letzte N Nachrichten</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label data-i18n="view.guardian.limit_daily_budget" className="block text-[var(--muted-foreground)] font-bold mb-1">Tages-Budget ($)</label>
                      <input type="number" step="0.1" id="guard-set-daily-budget" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="2.0" />
                      <span data-i18n="view.guardian.limit_daily_budget_hint" className="text-[10px] text-black dark:text-white">Tägliche Obergrenze</span>
                    </div>
                    <div>
                      <label data-i18n="view.guardian.limit_per_task" className="block text-[var(--muted-foreground)] font-bold mb-1">Max pro Task ($)</label>
                      <input type="number" step="0.05" id="guard-set-task-budget" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="0.5" />
                      <span data-i18n="view.guardian.limit_per_task_hint" className="text-[10px] text-black dark:text-white">Limit pro Anfrage</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label data-i18n="view.guardian.limit_steps" className="block text-[var(--muted-foreground)] font-bold mb-1">Max Steps / Task</label>
                      <input type="number" id="guard-set-max-steps" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="15" />
                      <span data-i18n="view.guardian.limit_steps_hint" className="text-[10px] text-black dark:text-white">Stoppt Schleifen</span>
                    </div>
                    <div>
                      <label data-i18n="view.guardian.limit_timeout" className="block text-[var(--muted-foreground)] font-bold mb-1">Session Timeout (s)</label>
                      <input type="number" id="guard-set-timeout" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="60" />
                      <span data-i18n="view.guardian.limit_timeout_hint" className="text-[10px] text-black dark:text-white">Max Laufzeit</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label data-i18n="view.guardian.limit_cache_ttl" className="block text-[var(--muted-foreground)] font-bold mb-1">Cache TTL (Stunden)</label>
                      <input type="number" id="guard-set-cache-ttl" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="24" />
                      <span data-i18n="view.guardian.limit_cache_ttl_hint" className="text-[10px] text-black dark:text-white">Speicherungsdauer</span>
                    </div>
                    <div>
                      <label data-i18n="view.guardian.limit_watchdog" className="block text-[var(--muted-foreground)] font-bold mb-1">Watchdog Intervall (s)</label>
                      <input type="number" id="guard-set-watchdog-interval" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-2 text-[var(--foreground)] font-bold focus:bg-[var(--card)]" value="30" />
                      <span data-i18n="view.guardian.limit_watchdog_hint" className="text-[10px] text-black dark:text-white">Prüfintervall</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span id="guard-save-feedback" className="text-[var(--foreground)] font-bold text-[11px] hidden">✓ Gespeichert!</span>
                    <button type="submit" className="ml-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer shadow-xs flex items-center gap-1.5">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="view.guardian.apply_settings">Einstellungen anwenden</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
        <div id="guard-subview-sessions" className="hidden flex-1 min-h-0 overflow-y-auto p-3 space-y-4 custom-scrollbar">
          <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-4 h-4 text-black dark:text-white" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
                <div>
                  <h2 data-i18n="view.guardian.inspector_title" className="text-xs font-extrabold uppercase tracking-wider font-mono text-[var(--foreground)]">Einzel-Session Verbrauchs-Inspektor</h2>
                  <p data-i18n="view.guardian.inspector_desc" className="text-[11px] text-[var(--muted-foreground)]">Detaillierte Analyse aller Tasks &amp; Dialoge mit Token-Aufschlüsselung (Input, Output, Cache)</p>
                </div>
              </div>
              <input type="text" id="guard-sessions-filter" data-i18n-placeholder="view.guardian.ph_search_sessions" placeholder="Session, Profil oder Modell suchen..." data-legacy-input="filterGuardianSessions(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-xl px-3 py-1.5 text-xs text-[var(--foreground)] placeholder-slate-400 font-mono w-64" />
            </div>
            <div className="overflow-x-auto max-h-[calc(100vh-250px)] custom-scrollbar">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-[var(--card)] text-[var(--muted-foreground)] border-b border-[var(--border)] sticky top-0 z-10">
                  <tr className="select-none">
                    <th data-i18n="view.guardian.th_chat" className="py-3 px-3 font-bold text-center w-12 text-black dark:text-white">Chat</th>
                    <th data-legacy-click="sortGuardianSessions('session_id')" className="py-3 px-4 font-bold cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_session" title="Nach Session ID sortieren">
                      <div className="flex items-center gap-1"><span data-i18n="view.guardian.th_session_id">Session ID</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('profile')" className="py-3 px-4 font-bold cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_profile" title="Nach Profil sortieren">
                      <div className="flex items-center gap-1"><span data-i18n="view.guardian.th_profile">Profil</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('model')" className="py-3 px-4 font-bold cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_model" title="Nach Modell sortieren">
                      <div className="flex items-center gap-1"><span data-i18n="view.guardian.th_model">Modell</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('calls')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_calls" title="Nach Anzahl Calls sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_calls">Calls</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('input_tokens')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_input" title="Nach Input Tokens sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_input">Input</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('output_tokens')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_output" title="Nach Output Tokens sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_output">Output</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('cache_tokens')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_cache_read" title="Nach Cache-Read Tokens sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_cache_read">Cache-Read</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('total_tokens')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition text-[var(--foreground)]" data-i18n-title="view.guardian.sort_total" title="Nach Gesamt-Tokens sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_total">Gesamt</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('cost')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_cost" title="Nach Kosten sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_cost">Kosten ($)</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                    <th data-legacy-click="sortGuardianSessions('last_seen_ts')" className="py-3 px-4 font-bold text-right cursor-pointer hover:text-[var(--foreground)] transition" data-i18n-title="view.guardian.sort_last_active" title="Nach letzter Aktivität sortieren">
                      <div className="flex items-center justify-end gap-1"><span data-i18n="view.guardian.th_last_active">Zuletzt aktiv</span><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-down w-3 h-3 text-black dark:text-white" data-lucide-rendered="arrow-up-down"><path d="m21 16-4 4-4-4" /><path d="M17 20V4" /><path d="m3 8 4-4 4 4" /><path d="M7 4v16" /></svg></div>
                    </th>
                  </tr>
                </thead>
                <tbody id="guard-sessions-table-body" className="divide-y divide-slate-100">
                  <tr>
                    <td data-i18n="view.guardian.loading_sessions" colSpan={11} className="py-8 text-center text-black dark:text-white italic">Lade Einzelsitzungen...</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <div id="guard-subview-concurrency" className="hidden flex-1 min-h-0 overflow-y-auto p-3 space-y-4 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-xs flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-5 h-5" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
              </div>
              <div>
                <h3 data-i18n="view.guardian.throttle_title" className="text-sm font-bold text-[var(--foreground)]">Globaler Task-Drossler &amp; Hardwareschutz (Asyncio Semaphore)</h3>
                <p data-i18n="view.guardian.throttle_desc" className="text-xs text-[var(--muted-foreground)] mt-0.5 leading-relaxed">Begrenzt die Anzahl gleichzeitig rechnender autonomer Agenten-Tasks und LLM-Aufrufe. Verhindert plötzliche 99% CPU-Spitzen, Pufferüberläufe und System-Einfrieren. Überschüssige Tasks warten geordnet in der FIFO-Warteschlange.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-xs space-y-2">
                <span data-i18n="view.guardian.throttle_active" className="text-xs font-mono font-bold text-[var(--muted-foreground)] uppercase">Aktive Tasks</span>
                <div className="text-2xl font-black font-mono text-[var(--foreground)] flex items-center gap-2">
                  <span id="concurrency-active-count">0</span>
                  <span data-i18n="view.guardian.throttle_active_hint" className="text-xs font-normal text-[var(--muted-foreground)]">in Bearbeitung</span>
                </div>
                <div className="w-full bg-[var(--secondary)] h-2 rounded-full overflow-hidden">
                  <div id="concurrency-active-bar" className="bg-emerald-500 h-full transition-all duration-300" style={{ width: '0%' }}></div>
                </div>
              </div>
              <div className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-xs space-y-2">
                <span data-i18n="view.guardian.throttle_slots" className="text-xs font-mono font-bold text-[var(--muted-foreground)] uppercase">Verfügbare Slots</span>
                <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                  <span id="concurrency-available-count">5</span>
                  <span data-i18n="view.guardian.throttle_slots_hint" className="text-xs font-normal text-[var(--muted-foreground)]">freie Plätze</span>
                </div>
                <div data-i18n="view.guardian.throttle_ready" className="text-[11px] font-mono text-[var(--muted-foreground)]">Sofort auslieferbar</div>
              </div>
              <div className="bg-[var(--card)] p-5 rounded-2xl border border-[var(--border)] shadow-xs space-y-2">
                <span data-i18n="view.guardian.throttle_limit" className="text-xs font-mono font-bold text-[var(--muted-foreground)] uppercase">Aktuelle Obergrenze</span>
                <div className="text-2xl font-black font-mono text-sky-600 dark:text-sky-400 flex items-center gap-2">
                  <span id="concurrency-limit-display">5</span>
                  <span data-i18n="view.guardian.throttle_limit_hint" className="text-xs font-normal text-[var(--muted-foreground)]">Parallel-Limit</span>
                </div>
                <div data-i18n="view.guardian.throttle_pillar2" className="text-[11px] font-mono text-[var(--muted-foreground)]">Pillar 2 Kernel Throttle</div>
              </div>
            </div>
            <div className="bg-[var(--card)] p-6 rounded-2xl border border-[var(--border)] shadow-xs space-y-5">
              <div className="border-b border-[var(--border)] pb-3">
                <h4 data-i18n="view.guardian.throttle_set_title" className="text-xs font-bold uppercase font-mono tracking-wider text-[var(--foreground)]">Obergrenze für gleichzeitige Aufgaben festlegen</h4>
                <p data-i18n="view.guardian.throttle_set_desc" className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Wähle den optimalen Schwellenwert für deinen Rechner (Empfohlen: 4–6 Tasks für flüssigen Parallelbetrieb).</p>
              </div>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label data-i18n="view.guardian.throttle_set_label" htmlFor="concurrency-slider" className="text-xs font-mono font-bold text-[var(--foreground)]">Max. gleichzeitige Tasks:</label>
                  <span id="concurrency-slider-val" className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] font-mono font-black text-sm text-[var(--foreground)] border border-[var(--border)]">5</span>
                </div>
                <input type="range" id="concurrency-slider" min="1" max="16" value="5" data-legacy-input="document.getElementById('concurrency-slider-val').textContent = this.value" className="w-full accent-emerald-500 cursor-pointer" />
                <div className="flex justify-between text-[10px] font-mono text-[var(--muted-foreground)]">
                  <span data-i18n="view.guardian.throttle_opt_1">1 (Streng sequentiell)</span>
                  <span data-i18n="view.guardian.throttle_opt_4">4 (Ausgewogen)</span>
                  <span data-i18n="view.guardian.throttle_opt_8">8 (High Performance)</span>
                  <span data-i18n="view.guardian.throttle_opt_16">16 (Workstation)</span>
                </div>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button data-i18n="view.guardian.refresh" type="button" data-legacy-click="loadConcurrencySettings()" className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold transition cursor-pointer">Aktualisieren</button>
                <button type="button" data-legacy-click="saveConcurrencySettings()" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold transition cursor-pointer shadow-xs flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg>
                  <span data-i18n="view.guardian.throttle_save">Limit speichern &amp; anwenden</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
