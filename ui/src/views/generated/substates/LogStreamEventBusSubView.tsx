// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function LogStreamEventBusSubView() {
  return (
    <>
<div id="view-log-stream" className="w-full max-w-full min-h-screen flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="logstream-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="hidden" aria-hidden="true">
        <img id="logstream-main-header-img" src="/static/img/cadre_icons/telemetry_containers.png?v=2026112110" alt="Telemetrie" className="hidden" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 id="logstream-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Telemetrie &amp; Logs — Event-Bus Log</h2>
          <button type="button" data-legacy-click="openContextHelp('log-stream')" data-i18n-title="view.log_stream.title_help" title="Hilfe zu Telemetrie &amp; Logs" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="logstream-source-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">Event-Bus</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Supervisor aktiv (60s)
          </span>
        </div>
        <p id="logstream-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Zentrale Trigger-Historie aus Watchdog, Posteingang, Research Lab &amp; AI Boardroom</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="log-subtab-btn-containers" data-legacy-click="setLogStreamSourceMode('containers')" className="logstream-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Docker Container Logs" data-i18n-title="view.log_stream.title_tab_containers">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/telemetry_containers.png?v=2026112110" alt="Container" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="logstream-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.log_stream.tab_containers">Container</span>
      </button>
      <button type="button" id="log-subtab-btn-profiles" data-legacy-click="setLogStreamSourceMode('profiles')" className="logstream-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Hermes Agenten Logs" data-i18n-title="view.log_stream.title_tab_agents">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/telemetry_agents.png?v=2026112110" alt="Agenten" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="logstream-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.log_stream.tab_agents">Agenten</span>
      </button>
      <button type="button" id="log-subtab-btn-audit" data-legacy-click="setLogStreamSourceMode('audit')" className="logstream-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Kryptografisches Audit-Log (Pillar 6)" data-i18n-title="view.log_stream.title_tab_audit">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/telemetry_audit.png?v=2026112110" alt="Audit" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="logstream-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.log_stream.tab_audit">Audit</span>
      </button>
      <button type="button" id="log-subtab-btn-events" title="Event-Bus Log (Watchdog, Posteingang, Research, Boardroom)" className="logstream-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-legacy-click="setLogStreamSourceMode('events')">
      <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative active-tile">
        <img src="/static/img/cadre_icons/telemetry_eventbus.png?v=2026112110" alt="Event-Bus" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
      </div>
      <span className="logstream-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Event-Bus</span>
    </button><button type="button" id="log-subtab-btn-comm" data-legacy-click="setLogStreamSourceMode('comm')" className="logstream-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Agenten-Kommunikation &amp; Funkverkehr" data-i18n-title="view.log_stream.title_tab_comm">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/telemetry_comm.png?v=2026112110" alt="Kommunikation" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="logstream-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.log_stream.tab_comm">Kommunikation</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 p-2 flex gap-2.5 overflow-hidden w-full">
    <aside id="logstream-sidebar-explorer" className="w-72 lg:w-80 h-full bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-col shrink-0 overflow-hidden hidden">
      <div id="log-pane-containers" className="flex-1 flex flex-col p-2.5 gap-2 overflow-hidden hidden">
        <div className="relative shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="log-containers-search-input" data-i18n-placeholder="view.log_stream.ph_containers_search" placeholder="Container suchen..." data-legacy-input="onLogContainersSearchInput(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
        </div>
        <div id="log-containers-list-container" className="space-y-1 overflow-y-auto custom-scrollbar pr-0.5 flex-1 min-h-0 text-xs">
          <button type="button" data-legacy-click="setLogStreamContainer('all')" id="logside-btn-all" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white border border-[#ef233c] text-slate-900 shadow-xs" style={{ backgroundColor: '#ffffff', border: '1px solid #ef233c' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-900 font-mono">Alle Container</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Kombinierter Multi-Stream</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('hermes')" id="logside-btn-hermes" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">hermes</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Hermes Agent Runtime &amp; Telegram</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('ARCHON-OS')" id="logside-btn-ARCHON-OS" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">ARCHON-OS</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Archon FastAPI &amp; OS Engine</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('Pocketbase-Media')" id="logside-btn-Pocketbase-Media" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">Pocketbase-Media</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Media Files &amp; Attachments</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('n8n')" id="logside-btn-n8n" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">n8n</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Workflow &amp; Node Automation</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('omniroute')" id="logside-btn-omniroute" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">omniroute</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Multi-LLM Gateway Router</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('docker-socket-proxy')" id="logside-btn-docker-socket-proxy" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">docker-socket-proxy</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Sicherheits-Docker Socket Bridge</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-300 font-bold">RUNNING</span>
            </div>
          </button>
          <button type="button" data-legacy-click="setLogStreamContainer('openmontage')" id="logside-btn-openmontage" className="w-full text-left p-2.5 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs" style={{ backgroundColor: '#ffffff' }}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0"></span>
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-slate-800 font-mono">openmontage</div>
                <div className="text-[9.5px] text-slate-500 font-mono truncate">Media &amp; Pipeline Processor</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">EXITED</span>
            </div>
          </button>
        </div>
      </div>
      <div id="log-pane-profiles" className="flex-1 flex flex-col p-2.5 gap-2 overflow-hidden">
        <div className="relative shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="log-profiles-search-input" data-i18n-placeholder="view.log_stream.ph_profiles_search" placeholder="Agent / Rolle suchen..." data-legacy-input="onLogProfilesSearchInput(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
        </div>
        <div id="log-profiles-list-container" className="space-y-1 overflow-y-auto custom-scrollbar pr-0.5 flex-1 min-h-0 text-xs">
          <button type="button" data-legacy-click="setLogStreamProfile('custom_agent_1796364972441')" id="logside-prof-btn-custom_agent_1796364972441" className="w-full text-left p-2 rounded-xl border transition flex items-center justify-between cursor-pointer bg-white border border-[#ef233c] text-slate-900 shadow-xs" style={{ backgroundColor: '#ffffff', border: '1px solid #ef233c' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/static/avatars/avatar_001.jpg?v=20260913_rev4" className="w-7 h-7 rounded-lg object-cover border border-slate-300 bg-slate-100 shrink-0" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" />
              <div className="min-w-0">
                <div className="font-bold text-xs truncate text-[#ef233c]">Neuer Spezialist</div>
                <div className="text-[9.5px] text-slate-500 truncate">Spezial-Agent Rolle</div>
              </div>
            </div>
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-300 truncate max-w-[70px]">custom_agent_1796364972441</span>
          </button>
        </div>
      </div>
    </aside>
    <section id="logstream-main-console" className="flex-1 h-full min-w-0 flex flex-col bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden hidden">
      <div className="px-4 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
          <h2 id="logstream-active-title" className="text-xs sm:text-sm font-extrabold tracking-tight text-[var(--foreground)] font-mono uppercase truncate">Hermes Profil: Neuer Spezialist</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <input type="text" id="logstream-search-input" data-i18n-placeholder="view.log_stream.ph_log_filter" placeholder="In Logs filtern..." data-legacy-input="onLogStreamFilterChange()" className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-3 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono w-36 sm:w-48 shadow-2xs" />
          </div>
          <div className="flex items-center bg-[var(--secondary)] border border-[var(--border)] rounded-xl p-0.5 text-xs font-mono">
            <button data-legacy-click="setLogStreamLevel('ALL')" id="loglevel-btn-ALL" className="px-2 py-0.5 rounded-lg font-bold transition bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] cursor-pointer shadow-xs text-[11px]">ALL</button>
            <button data-legacy-click="setLogStreamLevel('ERROR')" id="loglevel-btn-ERROR" className="px-2 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer font-bold text-[11px]">ERR</button>
            <button data-legacy-click="setLogStreamLevel('WARN')" id="loglevel-btn-WARN" className="px-2 py-0.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer font-bold text-[11px]">WARN</button>
            <button data-legacy-click="toggleLogStreamPause()" id="loglevel-btn-LIVE" className="px-2 py-0.5 rounded-lg text-[var(--foreground)] font-bold hover:bg-[var(--card)] transition cursor-pointer flex items-center gap-1 text-[11px]">LIVE</button>
          </div>
          <button data-legacy-click="clearLogStreamConsole()" className="p-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="view.log_stream.title_clear_logs" title="Logs leeren">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
          </button>
        </div>
      </div>
      <div id="logstream-terminal-container" className="flex-1 p-3.5 overflow-y-auto font-mono text-[11.5px] leading-relaxed custom-scrollbar bg-[var(--background)] select-text min-h-0" data-sticky-bound="1">
        <div id="logstream-terminal-lines" className="space-y-0.5"><div className="text-rose-500 font-mono text-xs py-2">HTTP 401 beim Abrufen der Logs für [all].</div></div>
      </div>
      <div className="px-4 py-2 border-t border-[var(--border)] bg-[var(--card)] flex items-center justify-between text-xs font-mono text-[var(--muted-foreground)] shrink-0">
        <div className="flex items-center gap-4">
          <span id="logstream-footer-line-count">200 Zeilen angezeigt</span>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" id="logstream-autoscroll-checkbox" checked data-legacy-change="toggleLogStreamAutoScroll()" className="rounded border-[var(--border)] text-[var(--foreground)] focus:ring-0" />
            <span data-i18n="view.log_stream.auto_scroll">Auto-Scroll</span>
          </label>
        </div>
        <div>
          <button data-legacy-click="downloadLogStreamLogs()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium transition cursor-pointer flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3 h-3" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> Export (.log)
          </button>
        </div>
      </div>
    </section>
        <section id="logstream-audit-console" className="flex-1 h-full min-w-0 flex flex-col bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden hidden">
      <div className="px-5 py-3 border-b border-[var(--border)] bg-[var(--card)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-4 h-4" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-bold uppercase font-mono tracking-wider text-[var(--foreground)] flex items-center gap-2">
              <span data-i18n="view.log_stream.audit_title">GoBD / ISO 27001 Audit-Log</span>
              <span id="audit-chain-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                Kette ungeprüft
              </span>
            </h2>
            <p data-i18n="view.log_stream.audit_subtitle" className="text-[11px] text-[var(--muted-foreground)]">Lückenlose SHA-256 Hash-Kette für System-, Rollen-, API-Key- &amp; Finanzaktionen</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative inline-block text-left" id="audit-export-dropdown-wrap">
            <button data-legacy-click="toggleAuditExportMenu(event)" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> Prüfbericht exportieren
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevron-down w-3 h-3 ml-0.5" data-lucide-rendered="chevron-down"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            <div id="audit-export-menu" className="hidden absolute right-0 mt-1 w-52 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-lg py-1.5 z-50 text-xs font-mono">
              <button data-legacy-click="downloadAuditComplianceExport('json')" className="w-full text-left px-3.5 py-2 hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-between transition cursor-pointer">
                <span data-i18n="view.log_stream.audit_export_report">GoBD/ISO Bericht (JSON)</span>
                <span className="text-[10px] text-[var(--muted-foreground)]">.json</span>
              </button>
              <button data-legacy-click="downloadAuditComplianceExport('csv')" className="w-full text-left px-3.5 py-2 hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-between transition cursor-pointer">
                <span data-i18n="view.log_stream.audit_export_table">Prüfer-Tabelle (CSV)</span>
                <span className="text-[10px] text-[var(--muted-foreground)]">.csv</span>
              </button>
            </div>
          </div>
          <button data-legacy-click="loadAuditLogEntries()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> Aktualisieren
          </button>
          <button data-legacy-click="verifyAuditLogChain()" id="audit-verify-btn" className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle-2 w-3.5 h-3.5" data-lucide-rendered="check-circle-2"><circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" /></svg> Kette verifizieren
          </button>
        </div>
      </div>
      <div className="px-5 py-2.5 bg-[var(--card)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap" id="audit-category-pills">
          <button data-legacy-click="setAuditCategoryFilter('all', this)" data-i18n="view.log_stream.audit_cat_all" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition cursor-pointer bg-[var(--foreground)] text-[var(--background)] shadow-2xs">Alle</button>
          <button data-legacy-click="setAuditCategoryFilter('llm_dispatch', this)" data-i18n="view.log_stream.audit_cat_llm_dispatch" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">LLM-Dispatches</button>
          <button data-legacy-click="setAuditCategoryFilter('config', this)" data-i18n="view.log_stream.audit_cat_config" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Konfiguration</button>
          <button data-legacy-click="setAuditCategoryFilter('api_keys', this)" data-i18n="view.log_stream.audit_cat_api_keys" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">API-Keys</button>
          <button data-legacy-click="setAuditCategoryFilter('agents', this)" data-i18n="view.log_stream.audit_cat_agents" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Agenten</button>
          <button data-legacy-click="setAuditCategoryFilter('finance', this)" data-i18n="view.log_stream.audit_cat_finance" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Finanzen</button>
          <button data-legacy-click="setAuditCategoryFilter('email', this)" data-i18n="view.log_stream.audit_cat_email" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">E-Mail</button>
          <button data-legacy-click="setAuditCategoryFilter('kanban', this)" data-i18n="view.log_stream.audit_cat_kanban" className="audit-cat-pill px-2.5 py-1 rounded-lg text-xs font-mono font-medium transition cursor-pointer bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Kanban</button>
        </div>
        <div className="relative w-64 max-w-full">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="audit-log-search-input" data-i18n-placeholder="view.log_stream.ph_audit_search" placeholder="Aktion, Agent, Payload filtern..." data-legacy-input="handleAuditSearchInput(this.value)" className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar bg-[var(--background)] min-h-0">
        <div className="bg-[var(--card)] rounded-2xl border border-[var(--border)] overflow-hidden shadow-xs">
          <table className="w-full text-left font-mono text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--secondary)] border-b border-[var(--border)] text-[var(--muted-foreground)] text-[11px]">
                <th className="py-2.5 px-3 font-bold"># ID</th>
                <th data-i18n="view.log_stream.audit_col_timestamp" className="py-2.5 px-3 font-bold">Zeitstempel</th>
                <th data-i18n="view.log_stream.audit_col_category" className="py-2.5 px-3 font-bold">Kategorie</th>
                <th data-i18n="view.log_stream.audit_col_agent" className="py-2.5 px-3 font-bold">Agent / Initiator</th>
                <th data-i18n="view.log_stream.audit_col_action" className="py-2.5 px-3 font-bold">Aktion &amp; Prüfpfad</th>
                <th data-i18n="view.log_stream.audit_col_hash" className="py-2.5 px-3 font-bold">SHA-256 Block-Hash</th>
              </tr>
            </thead>
            <tbody id="audit-log-table-body" className="divide-y divide-[var(--border)] text-[var(--foreground)]"><tr><td colSpan={6} className="py-6 text-center text-[var(--muted-foreground)] italic font-mono">Lade neueste Audit-Einträge...</td></tr></tbody>
          </table>
        </div>
      </div>
    </section>
        <section id="logstream-events-console" className="flex-1 h-full min-w-0 flex flex-col bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden"><div className="p-4 text-xs text-rose-400">Event-Bus Log konnte nicht geladen werden: Login erforderlich</div></section>
        <main id="ops-view-comm" className="hidden flex-1 w-full flex overflow-hidden min-h-0 rounded-2xl border-0 bg-[var(--card)] shadow-xs">
          <aside className="w-72 border-r border-[var(--border)] bg-[var(--card)] flex flex-col shrink-0">
            <div className="p-3 border-b border-[var(--border)] flex items-center justify-between">
              <span data-i18n="view.operations.comm_channels_title" className="text-[11px] font-mono uppercase font-bold text-[var(--muted-foreground)]">Kommunikations-Kanäle</span>
              <span data-i18n-title="view.operations.title_comm_live" className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Live Stream verbunden"></span>
            </div>
            <div className="p-2 space-y-1 shrink-0 border-b border-[var(--border)]">
              <button type="button" data-legacy-click="switchCommChannel('all')" id="comm-channel-btn-all" className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between bg-indigo-600 text-white font-bold shadow-xs">
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-radio w-3.5 h-3.5" data-lucide-rendered="radio"><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /><path d="M19.075 4.933a10 10 0 0 1 0 14.134" /><path d="M4.925 19.067a10 10 0 0 1 0-14.134" /><path d="M7.753 16.239a6 6 0 0 1 0-8.478" /><circle cx="12" cy="12" r="2" /></svg>
                  <span>#all-stream</span>
                </div>
                <span data-i18n="view.operations.comm_badge_live" className="text-[9.5px] px-1.5 py-0.2 rounded bg-white/20 text-white font-mono" id="comm-badge-all">Live</span>
              </button>
              <button type="button" data-legacy-click="switchCommChannel('boardroom')" id="comm-channel-btn-boardroom" className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-landmark w-3.5 h-3.5 text-amber-500" data-lucide-rendered="landmark"><path d="M10 18v-7" /><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z" /><path d="M14 18v-7" /><path d="M18 18v-7" /><path d="M3 22h18" /><path d="M6 18v-7" /></svg>
                  <span>#boardroom</span>
                </div>
                <span data-i18n="view.operations.comm_badge_arena" className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-mono font-bold" id="comm-badge-boardroom">Arena</span>
              </button>
              <button type="button" data-legacy-click="switchCommChannel('projects')" id="comm-channel-btn-projects" className="w-full px-2.5 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-git-2 w-3.5 h-3.5 text-sky-500" data-lucide-rendered="folder-git-2"><path d="M18 19a5 5 0 0 1-5-5v8" /><path d="M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v5" /><circle cx="13" cy="12" r="2" /><circle cx="20" cy="19" r="2" /></svg>
                  <span>#projekte-tasks</span>
                </div>
                <span data-i18n="view.operations.comm_badge_tasks" className="text-[9.5px] px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-600 dark:text-sky-400 font-mono font-bold">Tasks</span>
              </button>
            </div>
            <div className="p-2 pb-1">
              <span data-i18n="view.operations.comm_filter_title" className="text-[9.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] px-1">Teilnehmer-Filter</span>
            </div>
            <div id="ops-comm-channels" className="p-2 pt-0 space-y-1 overflow-y-auto flex-1 custom-scrollbar">
            </div>
          </aside>
          <section className="flex-1 flex flex-col bg-[var(--background)] overflow-hidden">
            <div className="p-3 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                <span id="ops-comm-active-title" className="text-xs font-bold text-[var(--foreground)] font-mono truncate">📡 #all-stream — Gesamt-Funkverkehr aller Agenten</span>
                <span id="ops-comm-active-desc" className="text-[10px] text-[var(--muted-foreground)] font-mono hidden md:inline">· Echtzeit-Streaming aktiv</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button data-i18n-title="view.operations.title_comm_refresh" type="button" data-legacy-click="loadOperationsData(false)" className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer" title="Feed aktualisieren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3 text-blue-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                </button>
              </div>
            </div>
            <div id="ops-comm-messages" className="flex-1 p-4 overflow-y-auto space-y-3 os-console custom-scrollbar select-text">
            </div>
            <div className="p-3 border-t border-[var(--border)] bg-[var(--card)] flex items-center gap-2 shrink-0">
              <select id="ops-comm-sender" className="h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500 shrink-0">
                <option value="commander">👑 Commander</option>
                <option value="system_dispatcher">🤖 Dispatcher</option>
              </select>
              <input data-i18n-placeholder="view.operations.ph_comm_input" type="text" id="ops-comm-input" placeholder="Funkspruch oder Anweisung an den Kanal senden (Enter)..." className="flex-1 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] font-sans placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500" data-legacy-keydown="if(event.key==='Enter') sendOperationsBroadcast()" />
              <button type="button" data-legacy-click="sendOperationsBroadcast()" className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
                <span data-i18n="view.operations.action_send">Senden</span>
              </button>
            </div>
          </section>
        </main>
</div>
</div>
    </>
  );
}
