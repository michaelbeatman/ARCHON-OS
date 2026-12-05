// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function MasterChatKalenderSubView() {
  return (
    <>
<div id="view-operations" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view" style={{ height: '100%', maxHeight: '100vh', display: 'flex', flex: '1 1 0%', minHeight: '0px', overflow: 'hidden' }}>
        <div id="operations-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b-0 shrink-0 flex items-center justify-between relative overflow-visible archon-z-header" style={{ borderWidth: '0px' }}>
          <div className="min-w-0 flex-1 pr-3">
            <div className="min-w-0">
              <div style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '4px', width: 'fit-content', maxWidth: '100%' }}>
                <h2 data-i18n="ui.ops.title" id="ops-main-title" className="text-[var(--foreground)] tracking-tight leading-none truncate" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }} data-archon-styled="1">Kalender</h2>
                <button type="button" data-legacy-click="openContextHelp('operations')" title="Hilfe zu Operations" data-i18n-title="help.operations" className="w-4 h-4 hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 rounded-full self-start" style={{ marginTop: '-2px' }} data-archon-styled="1">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
                </button>
              </div>
              <div data-i18n="ui.ops.subtitle" id="ops-main-subtitle" className="text-xs text-[var(--muted-foreground)] font-medium truncate" style={{ display: 'block', marginTop: '2px', lineHeight: '1.2' }}>Termine, Fokusblöcke, Deadlines, Cron-Jobs &amp; Google/Outlook/CalDAV-Sync</div>
            </div>
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 h-full py-0.5 overflow-x-auto overflow-y-hidden custom-scrollbar">
            <button data-i18n-title="ui.ops.tab_title_operations" type="button" id="ops-subtab-projects" data-legacy-click="setOperationsTab('projects')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Operations (Projekt-Zentrale)">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
                <img src="/static/img/cadre_icons/overview.png" alt="Operations" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.ops.tab_operations" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Operations</span>
            </button>
            <button data-i18n-title="ui.ops.tab_title_master_chat" type="button" id="ops-subtab-chat" data-legacy-click="setOperationsTab('chat')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Master Chat">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
                <img src="/static/img/cadre_icons/chat.png" alt="Master Chat" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.ops.tab_master_chat" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Master Chat</span>
            </button>
            <button data-i18n-title="ui.ops.tab_title_kanban" type="button" id="ops-subtab-kanban" data-legacy-click="setOperationsTab('kanban')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="KANBAN">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
                <img src="/static/img/cadre_icons/kanban.png?v=2026111113" alt="KANBAN" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
                <span id="ops-kanban-badge" className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full text-[9px] bg-red-600 text-white font-mono font-bold leading-none hidden shadow-xs">0</span>
              </div>
              <span data-i18n="ui.ops.tab_kanban" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">KANBAN</span>
            </button>
            <button data-i18n-title="ui.ops.tab_title_organisation" type="button" id="ops-subtab-org" data-legacy-click="setOperationsTab('org')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Organisation">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
                <img src="/static/img/cadre_icons/organisation.png?v=2026111113" alt="Organisation" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.ops.tab_organisation" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Organisation</span>
            </button>
            <button type="button" id="ops-subtab-workflows" title="Workflows (Visueller DAG-Editor)" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-legacy-click="setOperationsTab('workflows')">
      <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
        <img src="/static/img/cadre_icons/workflows.png?v=2026112045" alt="Workflows" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
      </div>
      <span className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Workflows</span>
    </button><button data-i18n-title="ui.ops.tab_title_n8n" type="button" id="ops-subtab-automation" data-legacy-click="setOperationsTab('automation')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="n8n-Automation">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
                <img src="/static/img/cadre_icons/n8n.png?v=2026111113" alt="n8n-Automation" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.ops.tab_n8n" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">n8n-Automation</span>
            </button><button type="button" id="ops-subtab-calendar" title="Operations-Kalender" data-legacy-click="setOperationsTab('calendar')" className="ops-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
      <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative active-tile">
        <img src="/static/img/cadre_icons/calendar.png?v=2026112045" alt="Kalender" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
      </div>
      <span className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Kalender</span></button>
            <button data-i18n-title="ui.ops.tab_title_usecase" type="button" id="ops-subtab-usecase" data-legacy-click="setOperationsTab('usecase')" className="ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Usecase-Katalog">
              <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-lightbulb w-6 h-6 text-[var(--foreground)] pointer-events-none" data-lucide-rendered="lightbulb"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6" /><path d="M10 22h4" /></svg>
              </div>
              <span data-i18n="ui.ops.tab_usecase" className="ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none">Usecases</span>
            </button>
          <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
        </div>
        <div className="flex-1 min-h-0 flex flex-col w-full overflow-hidden p-2.5 pt-3" style={{ height: 'calc(100vh - 80px)', maxHeight: 'calc(100vh - 80px)' }}>
          <div id="ops-view-projects" className="flex-1 w-full h-full flex flex-col overflow-hidden bg-[var(--page-bg)] rounded-xl border border-[var(--border)] hidden" style={{ display: 'none' }}>
            <div className="shrink-0 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--card)]/80 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button data-filter="all" data-legacy-click="setProjectsFilter('all')" className="proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs transition cursor-pointer flex items-center gap-1.5">
                  <span data-i18n="ui.ops.filter_all">Alle</span>
                  <span id="badge-count-all" className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/20">0</span>
                </button>
                <button data-filter="in_progress" data-legacy-click="setProjectsFilter('in_progress')" className="proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5">
                  <span data-i18n="ui.board.in_progress">In Bearbeitung</span>
                  <span id="badge-count-prog" className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-500">0</span>
                </button>
                <button data-filter="completed" data-legacy-click="setProjectsFilter('completed')" className="proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5">
                  <span data-i18n="ui.board.done">Abgeschlossen</span>
                  <span id="badge-count-comp" className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-500">0</span>
                </button>
                <button data-filter="planned" data-legacy-click="setProjectsFilter('planned')" className="proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5">
                  <span data-i18n="ui.board.planned">Geplant</span>
                  <span id="badge-count-plan" className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-sky-500/20 text-sky-500">0</span>
                </button>
                <button data-filter="archived" data-legacy-click="setProjectsFilter('archived')" className="proj-filter-btn px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5">
                  <span data-i18n="ui.ops.filter_archived">Archiv</span>
                  <span id="badge-count-arch" className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-zinc-500/20 text-zinc-500">0</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-48 sm:w-60">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-custom pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input data-i18n-placeholder="ui.ops.search_placeholder" id="operations-projects-search" type="text" placeholder="Projekte durchsuchen..." data-legacy-input="if (window.renderOperationsProjects) renderOperationsProjects();" className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] focus:outline-hidden focus:ring-1 focus:ring-sky-500" />
                </div>
                <button data-i18n-title="ui.common.refresh_title" data-legacy-click="if (window.loadOperationsProjects) loadOperationsProjects();" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1 text-xs shadow-2xs" title="Aktualisieren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                  <span data-i18n="ui.dashboard.sync" className="hidden sm:inline font-mono text-[10px]">Sync</span>
                </button>
              </div>
            </div>
            <div className="flex-1 p-4 sm:p-5 overflow-y-auto custom-scrollbar">
              <div id="operations-projects-container" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="col-span-full py-12 px-6 rounded-xl border border-red-500/20 bg-red-500/10 text-center text-red-400 text-xs font-mono">
          Fehler beim Laden der Projekte: HTTP 401
        </div>
      </div>
            </div>
          </div>
          <div id="ops-view-chat" className="flex-1 w-full h-full flex flex-col overflow-hidden bg-[var(--background)] rounded-xl border border-[var(--border)] hidden" style={{ display: 'none' }}>
            <div id="view-master-chat" className="flex-1 w-full h-full flex flex-row overflow-hidden bg-[var(--background)] text-[var(--foreground)] hidden" style={{ height: '100%', width: '100%', display: 'none' }}>
        <div id="master-chat-main-area" className="flex-1 flex flex-col overflow-hidden min-w-0 bg-[var(--background)]">
          <div id="master-chat-header-bar" className="h-[76px] border-b border-[var(--border)] bg-[var(--card)] px-5 py-2 flex items-center gap-4 shrink-0">
            <div id="master-chat-avatar-container" data-legacy-click="jumpToAgentProfile(currentMasterChatProfileId)" className="w-[50px] h-[50px] rounded-full border border-[var(--border)] overflow-hidden shrink-0 bg-[var(--secondary)] flex items-center justify-center cursor-pointer hover:border-zinc-950 dark:hover:border-zinc-50 transition duration-150 group" data-i18n-title="view.master_chat.title_avatar" title="Profil &amp; Einstellungen im Agenten-Kader öffnen">
              <img id="master-chat-selected-avatar" src="/static/avatars/hermes_default_avatar.png" className="w-full h-full object-cover group-hover:opacity-90 transition" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" />
            </div>
            <div className="min-w-0 flex-1 flex flex-col justify-center space-y-1">
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-1.5 min-w-0">
                  <select id="master-chat-profile-select" data-legacy-change="onMasterChatProfileChanged(this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-md px-2.5 py-1 text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400 cursor-pointer font-sans max-w-[210px] sm:max-w-[240px] truncate"><option value="default">Hermes Orchestrator (Root)</option></select>
                  <button type="button" data-legacy-click="openContextHelp('master_chat')" data-i18n-title="view.master_chat.title_help" title="Hilfe zum Master Chat" className="w-5 h-5 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
                  </button>
                </div>
                <div className="flex items-center gap-1.5 shrink-0" data-i18n-title="view.master_chat.title_soul" title="SOUL.md Experten-Tiefe umschalten (Standard ~3k | Pro ~6.8k inkl. Skill-Blaupausen | Full-SOUL ~17k)">
                  <span className="hidden xl:inline-flex items-center gap-1 font-semibold text-[var(--foreground)] text-[10px] uppercase tracking-wide">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dna w-3 h-3 text-[var(--muted-foreground)]" data-lucide-rendered="dna"><path d="m10 16 1.5 1.5" /><path d="m14 8-1.5-1.5" /><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993" /><path d="m16.5 10.5 1 1" /><path d="m17 6-2.891-2.891" /><path d="M2 15c6.667-6 13.333 0 20-6" /><path d="m20 9 .891.891" /><path d="M3.109 14.109 4 15" /><path d="m6.5 12.5 1 1" /><path d="m7 18 2.891 2.891" /><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993" /></svg>
                    <span data-i18n="view.master_chat.label_soul">SOUL:</span>
                  </span>
                  <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10px] font-mono select-none shadow-2xs gap-0.5">
                    <button type="button" id="master-chat-soul-btn-compact" data-legacy-click="switchGlobalOrAgentSoulMode('compact', true)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3 h-3 shrink-0" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg><span data-i18n="view.master_chat.soul_compact">Standard (~3k)</span></button>
                    <button type="button" id="master-chat-soul-btn-pro" data-legacy-click="switchGlobalOrAgentSoulMode('pro', true)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-target w-3 h-3 shrink-0" data-lucide-rendered="target"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg><span data-i18n="view.master_chat.soul_pro">Pro (~6.8k)</span></button>
                    <button type="button" id="master-chat-soul-btn-full" data-legacy-click="switchGlobalOrAgentSoulMode('full', true)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-flame w-3 h-3 shrink-0" data-lucide-rendered="flame"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" /></svg><span data-i18n="view.master_chat.soul_full">Full-SOUL</span></button>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span id="master-chat-profile-category" className="h-5 px-2 rounded-md font-mono text-[11px] font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] inline-flex items-center justify-center truncate max-w-[260px] shrink-0">1. Strategie</span>
                  <div id="master-chat-profile-desc" className="text-xs text-[var(--muted-foreground)] truncate leading-relaxed">Zentrales Hermes-Basissystem mit Zugriff auf Container Tools</div>
                </div>
                <button type="button" id="master-chat-trust-btn" data-legacy-click="toggleMasterChatTrust(event)" className="px-2 py-1 rounded-lg border border-zinc-500/20 bg-zinc-500/10 text-zinc-400 font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer select-none hover:border-zinc-400 shadow-2xs shrink-0" data-i18n-title="view.master_chat.title_trust" title="Dual-LLM Quarantäne aktiv: Unprivilegiertes Modell isoliert externe Eingaben vor der Werkzeugausführung. Klick aktiviert Trusted-Modus [T].">
                  <span id="master-chat-trust-dot" className="w-1.5 h-1.5 rounded-full bg-zinc-400"></span>
                  <span>T</span>
                  <span id="master-chat-trust-label" className="text-[10px] hidden md:inline">Quarantäne</span>
                </button>
                <div className="flex items-center gap-1.5 shrink-0 select-none cursor-pointer" data-legacy-click="toggleMasterChatModeSwitch()" data-i18n-title="view.master_chat.title_mode_switch" title="Zwischen Direkt-Dialog und Mission umschalten">
                  <span id="master-chat-label-direct" data-i18n="view.master_chat.label_direct" className="text-[11px] font-mono font-bold transition-colors text-[var(--foreground)]">Direkt</span>
                  <div id="master-chat-mode-switch" className="bg-zinc-900 dark:bg-zinc-100 rounded-full p-0.5 transition-colors duration-200 ease-in-out relative flex items-center" style={{ width: '34px', height: '17px' }}>
                    <div id="master-chat-switch-pill" className="bg-white dark:bg-zinc-900 rounded-full shadow-sm transform transition-transform duration-200 ease-in-out" style={{ width: '13px', height: '13px', transform: 'translateX(0px)' }}></div>
                  </div>
                  <span id="master-chat-label-mission" data-i18n="view.master_chat.label_mission" className="text-[11px] font-mono font-medium transition-colors text-[var(--muted-foreground)]">Mission</span>
                </div>
              </div>
            </div>
          </div>
          <div id="master-chat-native-container" className="flex-1 flex flex-col overflow-hidden p-3 sm:p-4 bg-[var(--background)]">
            <div id="master-chat-messages" className="flex-1 overflow-y-auto space-y-3.5 pr-2 font-sans custom-scrollbar">
        <div className="max-w-md mx-auto text-center py-12 space-y-4 bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 mt-6 shadow-xs">
          <div className="w-16 h-16 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] flex items-center justify-center mx-auto text-xl font-bold font-mono overflow-hidden">
            <img src="/static/avatars/avatar_122.jpg?v=20260913_rev4" className="w-full h-full object-cover" data-legacy-error="this.outerHTML='DE'" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[var(--foreground)]">Default</h3>
            <p className="text-xs text-[var(--muted-foreground)] font-mono">Zentraler Orchestrator</p>
          </div>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed max-w-sm mx-auto">
            Direkter Dialog und Operations-Missionssteuerung.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2 text-[10.5px] font-mono text-[var(--muted-foreground)]">
          </div>
        </div>
      </div>
            <div id="master-chat-attachment-bar" className="px-2.5 py-1.5 bg-[var(--secondary)] border border-[var(--border)] rounded-lg mb-2 flex flex-wrap items-center justify-between gap-1.5 text-xs hidden"></div>
            <div id="master-chat-input-wrapper" className="relative border-t border-[var(--border)] pt-3 mt-1 shrink-0 bg-[var(--background)]">
              <div id="master-chat-input-card" className="border border-[var(--border)] rounded-xl p-2 bg-[var(--card)] shadow-xs focus-within:border-zinc-500 transition">
                <div className="flex items-end gap-2">
                  <input type="file" id="master-chat-file-input" multiple data-legacy-change="handleMasterChatFileSelected(event)" className="hidden" accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts" />
                  <button type="button" id="master-chat-attach-btn" data-legacy-click="document.getElementById('master-chat-file-input').click()" className="p-2 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer" data-i18n-title="view.master_chat.title_attach" title="Datei anhängen (PDF, TXT, CSV, MD, Bild)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-4 h-4 text-black dark:text-white" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
                  </button>
                  <button type="button" id="master-chat-screen-capture-btn" data-legacy-click="captureScreenForMasterChat()" className="p-2 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer" data-i18n-title="view.master_chat.title_screen_capture" title="Bildschirm- / Browser-Foto aufnehmen (Vision / Screenshot)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-camera w-4 h-4 text-black dark:text-white" data-lucide-rendered="camera"><path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" /><circle cx="12" cy="13" r="3" /></svg>
                  </button>
                  <button type="button" id="master-chat-mic-btn" data-legacy-click="toggleMasterChatDictation()" className="p-2 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer" data-i18n-title="view.master_chat.title_mic" title="Spracheingabe / Diktat starten (Mikrofon)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-4 h-4 text-black dark:text-white" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg>
                  </button>
                  <button type="button" id="master-chat-sureprompts-btn" data-legacy-click="openSurePromptsModal('master')" className="p-2 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer" data-i18n-title="view.master_chat.title_sureprompts" title="Archon Prompt Studio (1.079 Vorlagen: Enterprise &amp; Fabric SOP)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-4 h-4 text-black dark:text-white" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
                  </button>
                  <button type="button" id="master-chat-optimize-btn" data-legacy-click="optimizeMasterChatPrompt('master')" className="p-2 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer" data-i18n-title="view.master_chat.title_optimize" title="KI-Optimizer: Rohtext in professionellen 5-Felder-Prompt transformieren">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4 text-black dark:text-white" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                  </button>
                  <textarea id="master-chat-input" data-legacy-keydown="handleMasterChatInputKey(event)" data-legacy-input="autoResizeMasterChatInput(this)" data-legacy-paste="handleMasterChatInputPaste(event)" data-i18n-placeholder="view.master_chat.ph_input" placeholder="Nachricht an den Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)..." rows={1} style={{ maxHeight: '30vh', minHeight: '40px' }} className="flex-1 bg-transparent border-none p-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none resize-none font-sans leading-relaxed transition-all"></textarea>
                  <button id="master-chat-send-btn" data-legacy-click="sendMasterChatMessage()" className="px-4 py-2 rounded-lg text-white dark:text-zinc-950 font-semibold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200">
                    <span data-i18n="view.master_chat.action_send">Senden</span>
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5 text-white dark:text-zinc-950" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
                  </button>
                </div>
              </div>
              <div id="master-chat-context-panel" className="hidden absolute bottom-full left-2 mb-2 w-80 z-50 border border-[var(--border)] rounded-xl bg-[var(--card)] shadow-lg p-4 text-xs">
                <div className="flex items-center justify-between mb-2">
                  <span data-i18n="view.master_chat.ctx_panel_title" className="font-semibold text-[var(--foreground)]">Kontextfenster</span>
                  <button type="button" data-legacy-click="toggleMasterChatContextPanel()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer text-sm leading-none" data-i18n-title="view.master_chat.ctx_close" title="Schließen">✕</button>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--border)] overflow-hidden mb-2">
                  <div id="ctx-panel-bar" className="h-full bg-emerald-500 transition-all" style={{ width: '0%' }}></div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] mb-3">
                  <span data-i18n="view.master_chat.ctx_label_used" className="text-[var(--muted-foreground)]">Genutzt:</span><span id="ctx-panel-used" className="text-[var(--foreground)] text-right">—</span>
                  <span data-i18n="view.master_chat.ctx_label_window" className="text-[var(--muted-foreground)]">Fenster:</span><span id="ctx-panel-max" className="text-[var(--foreground)] text-right">—</span>
                  <span data-i18n="view.master_chat.ctx_label_messages" className="text-[var(--muted-foreground)]">Nachrichten:</span><span id="ctx-panel-count" className="text-[var(--foreground)] text-right">—</span>
                  <span data-i18n="view.master_chat.ctx_label_compacted" className="text-[var(--muted-foreground)]">Verdichtet:</span><span id="ctx-panel-compacted" className="text-[var(--foreground)] text-right">—</span>
                </div>
                <button type="button" id="ctx-panel-compact-btn" data-legacy-click="compactMasterChatSession()" data-i18n="view.master_chat.ctx_action_compact_now" className="w-full rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold py-1.5 cursor-pointer transition">Kontext jetzt komprimieren</button>
                <div id="ctx-panel-result" className="mt-2 text-[10.5px] font-mono text-[var(--muted-foreground)] hidden"></div>
              </div>
              <div id="master-chat-footer-bar" className="mt-2 flex items-center justify-between text-[11px] font-mono px-1 gap-3 text-[var(--muted-foreground)]">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span data-i18n="view.master_chat.label_provider" className="font-semibold text-[var(--foreground)] text-[10.5px] uppercase tracking-wide">Provider:</span>
                  <select id="master-chat-provider-select" data-legacy-change="onMasterChatProviderChanged(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono font-medium text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400 cursor-pointer w-28">
                    <option value="openrouter" selected>OpenRouter</option>
                    <option value="google">Google AI (Gemini)</option>
                    <option value="omniroute">OmniRoute</option>
                    <option value="groq">Groq</option>
                    <option value="openai">OpenAI</option>
                    <option value="nvidia">NVIDIA NIM</option>
                  </select>
                  <button type="button" data-legacy-click="openPriceCatalogForMasterChat()" className="p-1 rounded-md bg-[var(--secondary)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-[var(--border)] cursor-pointer transition shrink-0 flex items-center justify-center shadow-2xs" data-i18n-title="view.master_chat.title_price_catalog" title="Preise &amp; Modell-Katalog öffnen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-3.5 h-3.5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
                  </button>
                  <span data-i18n="view.master_chat.label_model" className="font-semibold text-[var(--foreground)] text-[10.5px] uppercase tracking-wide ml-1">Modell:</span>
                  <div className="inline-flex items-center gap-1">
                    <select id="master-chat-model-select" data-legacy-change="onMasterChatModelChanged(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono font-medium text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400 cursor-pointer max-w-[220px] truncate">
                      <option value="meta-llama/llama-3.3-70b-instruct" selected>meta-llama/llama-3.3-70b-instruct</option>
                      <option value="anthropic/claude-3.7-sonnet">anthropic/claude-3.7-sonnet</option>
                      <option value="deepseek/deepseek-v3">deepseek/deepseek-v3</option>
                      <option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option>
                    </select>
                  </div>
                  <span id="master-chat-model-cost" className="text-[9.5px] text-amber-500 font-mono font-bold ml-1 bg-amber-500/10 px-1.5 py-0.5 rounded hidden"></span>
                  <button type="button" id="master-chat-refresh-prices-btn" data-legacy-click="refreshMasterChatPrices(this)" className="p-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-emerald-500 transition cursor-pointer shrink-0 ml-0.5" data-i18n-title="view.master_chat.title_refresh_prices" title="Tokenpreise jetzt live aktualisieren">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-cw w-3 h-3" data-lucide-rendered="rotate-cw"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg>
                  </button>
                  <button type="button" id="master-chat-context-meter" data-legacy-click="toggleMasterChatContextPanel()" className="p-1 rounded-md bg-[var(--secondary)] hover:bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-[var(--border)] cursor-pointer transition shrink-0 flex items-center gap-1.5 ml-0.5" data-i18n-title="view.master_chat.ctx_title_meter" title="Kontextfenster: Füllstand anzeigen &amp; komprimieren">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-gauge w-3.5 h-3.5" data-lucide-rendered="gauge"><path d="m12 14 4-4" /><path d="M3.34 19a10 10 0 1 1 17.32 0" /></svg>
                    <span className="w-14 h-1 rounded-full bg-[var(--border)] overflow-hidden inline-block align-middle"><span id="master-chat-context-bar" className="block h-full bg-emerald-500 transition-all" style={{ width: '0%' }}></span></span>
                    <span id="master-chat-context-label" className="text-[10px] font-mono">—</span>
                  </button>
                </div>
                <span id="master-chat-upload-indicator" className="text-[var(--foreground)] font-semibold truncate max-w-[240px]"></span>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span data-i18n="view.master_chat.label_reasoning" className="font-semibold text-[var(--foreground)] text-[10.5px] uppercase tracking-wide">🧠 Reasoning:</span>
                      <select id="master-chat-reasoning-select" data-legacy-change="onMasterChatReasoningChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono font-medium text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400 cursor-pointer" data-i18n-title="view.master_chat.title_reasoning" title="Denkzeit &amp; Reasoning-Budget steuern">
                        <option data-i18n="view.master_chat.opt_reasoning_off" value="off">Aus (0 Tok)</option>
                        <option data-i18n="view.master_chat.opt_reasoning_minimal" value="minimal">Minimal (~1k)</option>
                        <option data-i18n="view.master_chat.opt_reasoning_low" value="low">Niedrig (~2k)</option>
                        <option data-i18n="view.master_chat.opt_reasoning_medium" value="medium" selected>Mittel (~4k)</option>
                        <option data-i18n="view.master_chat.opt_reasoning_high" value="high">Hoch (~8k)</option>
                        <option data-i18n="view.master_chat.opt_reasoning_max" value="max">Maximal (~16k)</option>
                      </select>
                    </div>
                    <span className="text-[var(--border)]">|</span>
                    <div className="flex items-center gap-1.5">
                      <span id="master-chat-current-status-badge" data-i18n="view.master_chat.status_online" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">Online</span>
                    </div>
                  </div>
              </div>
            </div>
          </div>
        </div>
        <div id="master-chat-sessions-sidebar" className="w-72 sm:w-80 border-l border-[var(--border)] bg-[var(--card)] flex flex-col shrink-0 overflow-hidden">
          <div id="master-chat-sidebar-header" className="h-[76px] border-b border-[var(--border)] bg-[var(--card)] px-3 py-2 flex flex-col justify-center gap-1.5 shrink-0">
            <div id="master-chat-tabs-container" className="flex items-center gap-1.5">
              <button type="button" id="master-chat-tab-agents" data-legacy-click="setMasterChatTab('agents')" className="flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="user"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                <span data-i18n="view.master_chat.tab_agents">Agenten</span>
                <span id="master-chat-agents-count" className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">0</span>
              </button>
              <button type="button" id="master-chat-tab-group" data-legacy-click="setMasterChatTab('group')" className="flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition flex items-center justify-center gap-1.5 cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] border border-transparent">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-users w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="users"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></svg>
                <span data-i18n="view.master_chat.tab_group">Gruppe</span>
                <span id="master-chat-group-count" className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[var(--secondary)] text-[var(--muted-foreground)]">0</span>
              </button>
            </div>
            <div id="master-chat-search-container" className="relative flex items-center">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-2.5 pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
              <input type="text" id="master-chat-session-search" data-legacy-input="filterMasterChatSessions(this.value)" data-i18n-placeholder="view.master_chat.ph_session_search" placeholder="Sessions durchsuchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-md pl-8 pr-2.5 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400 font-sans transition" />
            </div>
          </div>
          <div id="master-chat-sessions-list" className="flex-1 overflow-y-auto p-2 space-y-1.5 custom-scrollbar bg-[var(--card)]"><div className="text-xs text-slate-400 p-4 text-center italic">Keine Agenten-Dialoge gefunden.</div></div>
          <div id="master-chat-sidebar-footer" className="p-3 border-t border-[var(--border)] bg-[var(--card)] shrink-0">
            <button type="button" id="master-chat-new-btn" data-legacy-click="createNewMasterChatSession()" className="w-full py-2.5 px-3 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-[0.99]" data-i18n-title="view.master_chat.title_new_chat" title="Neuen Chat starten">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-4 h-4 text-white dark:text-zinc-900" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
              <span data-i18n="view.master_chat.action_new_chat">Neuer Chat</span>
            </button>
          </div>
        </div>
      </div>
          </div>
        <main id="ops-view-kanban" className="flex-1 w-full p-3 flex flex-col gap-2.5 min-h-0 overflow-hidden rounded-2xl border-0 bg-[var(--card)] shadow-xs hidden" style={{ display: 'none' }}>
          <div id="ops-kanban-toolbar" className="flex items-center gap-2 shrink-0 flex-wrap">
            <button data-legacy-click="openNewTaskModal()" className="h-8 px-3 rounded-lg bg-[var(--primary)] hover:opacity-90 text-[var(--primary-foreground)] font-semibold transition cursor-pointer text-xs flex items-center gap-1.5 shadow-xs shrink-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
              <span data-i18n="view.operations.action_new_task">Neue Aufgabe</span>
            </button>
            <div className="relative">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-custom/60 pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
              <input data-i18n-placeholder="view.operations.ph_search" id="ops-kanban-search" type="text" placeholder="Suchen… (Titel, Text, ID)" data-legacy-input="onOpsKanbanFilterChange()" className="pl-8 pr-2.5 h-8 w-52 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            </div>
            <select id="ops-kanban-filter-assignee" data-legacy-change="onOpsKanbanFilterChange()" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom cursor-pointer focus:outline-none">
              <option data-i18n="view.operations.opt_all_agents" value="">Alle Agenten</option>
            </select>
            <select data-i18n-title="view.operations.title_filter_prio" id="ops-kanban-filter-prio" data-legacy-change="onOpsKanbanFilterChange()" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom cursor-pointer focus:outline-none" title="Priorität filtern">
              <option data-i18n="view.operations.opt_all_priorities" value="">Alle Prioritäten</option>
              <option data-i18n="view.operations.opt_p0" value="3">P0 (Kritisch)</option>
              <option data-i18n="view.operations.opt_p1" value="2">P1 (Hoch)</option>
              <option data-i18n="view.operations.opt_p2" value="1">P2 (Mittel)</option>
              <option data-i18n="view.operations.opt_p3" value="0">P3 (Normal)</option>
            </select>
            <select data-i18n-title="view.operations.title_sort" id="ops-kanban-sort" data-legacy-change="onOpsKanbanFilterChange()" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom cursor-pointer focus:outline-none" title="Sortierung in den Spalten">
              <option data-i18n="view.operations.opt_sort_engine" value="default">Sortierung: Engine</option>
              <option data-i18n="view.operations.opt_sort_prio" value="prio">Nach Priorität</option>
              <option data-i18n="view.operations.opt_sort_newest" value="newest">Neueste zuerst</option>
              <option data-i18n="view.operations.opt_sort_title" value="title">Titel (A–Z)</option>
            </select>
            <div data-i18n-title="view.operations.title_wip" className="flex items-center gap-1 h-8 pl-2 pr-1 rounded-lg border border-[var(--border)] bg-[var(--background)]" title="WIP-Limit je Spalte (0 = aufheben)">
              <span data-i18n="view.operations.label_wip" className="text-[10px] font-mono font-bold text-muted-custom">WIP</span>
              <select id="ops-kanban-wip-col" className="h-6 px-1 text-xs bg-transparent text-primary-custom focus:outline-none cursor-pointer">
                <option data-i18n="view.operations.opt_col_todo" value="todo">To-Do</option>
                <option data-i18n="view.operations.opt_col_in_progress" value="in_progress">In Arbeit</option>
                <option data-i18n="view.operations.opt_col_review" value="review">Review</option>
                <option data-i18n="view.operations.opt_col_blocked" value="blocked">Blockiert</option>
                <option data-i18n="view.operations.opt_col_done" value="done">Erledigt</option>
              </select>
              <input id="ops-kanban-wip-n" type="number" min="0" max="99" placeholder="n" className="w-10 h-6 px-1 text-xs bg-transparent text-primary-custom focus:outline-none" />
              <button data-i18n-title="view.operations.title_wip_save" data-legacy-click="saveOpsKanbanWip()" className="h-6 px-1.5 rounded bg-[var(--secondary)] hover:opacity-80 text-xs font-bold cursor-pointer text-primary-custom" title="WIP-Limit speichern">✓</button>
            </div>
            <div id="ops-kanban-stats" className="flex items-center gap-2.5 text-[10px] font-mono text-muted-custom"></div>
            <div className="ml-auto flex items-center gap-1.5 shrink-0">
              <div className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-xs font-mono" role="group">
                <button type="button" id="btn-kanban-mode-board" data-legacy-click="window.setOpsKanbanViewMode &amp;&amp; window.setOpsKanbanViewMode('board')" className="h-7 px-2.5 rounded-md font-bold text-white transition cursor-pointer" style={{ backgroundColor: '#d42a2b', color: '#ffffff' }} data-i18n="view.operations.mode_board">Board</button>
                <button type="button" id="btn-kanban-mode-gantt" data-legacy-click="window.setOpsKanbanViewMode &amp;&amp; window.setOpsKanbanViewMode('gantt')" className="h-7 px-2.5 rounded-md font-medium text-muted-custom hover:text-primary-custom transition cursor-pointer" data-i18n="view.operations.mode_gantt">Gantt</button>
                <button type="button" id="btn-kanban-mode-graph" data-legacy-click="window.setOpsKanbanViewMode &amp;&amp; window.setOpsKanbanViewMode('graph')" className="h-7 px-2.5 rounded-md font-medium text-muted-custom hover:text-primary-custom transition cursor-pointer" data-i18n="view.operations.mode_graph">Graph</button>
              </div>
              <button id="ops-kanban-archive-btn" data-legacy-click="toggleOpsKanbanArchive()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-bold text-primary-custom transition cursor-pointer flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-archive w-3.5 h-3.5" data-lucide-rendered="archive"><rect width={20} height={5} x="2" y="3" rx="1" /><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /><path d="M10 12h4" /></svg> <span>Archiv (…)</span>
              </button>
            </div>
          </div>
          <div id="ops-kanban-archive" className="hidden flex-1 min-h-0 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
            <div className="flex items-center justify-between mb-2.5">
              <h4 data-i18n="view.operations.archive_title" className="text-xs font-bold uppercase font-mono tracking-wider text-primary-custom">🗂 Archivierte Tasks</h4>
              <button data-i18n="view.operations.action_close" data-legacy-click="toggleOpsKanbanArchive(false)" className="h-7 px-2.5 rounded-lg border border-[var(--border)] text-xs font-bold cursor-pointer hover:bg-[var(--secondary)] text-primary-custom">Schließen ✕</button>
            </div>
            <div id="ops-kanban-archive-list" className="space-y-2"></div>
          </div>
          <div id="ops-kanban-columns-container" className="flex gap-1.5 w-full flex-1 min-h-0 overflow-x-auto pb-1"><div className="w-full flex flex-col items-center justify-center gap-2 py-12 text-xs font-mono text-rose-500"><span>Kanban-Board konnte nicht geladen werden.</span><button type="button" data-legacy-click="loadOperationsData(false)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] cursor-pointer hover:bg-[var(--secondary)]">Erneut laden</button></div></div>
          <div id="ops-kanban-alt-view" className="hidden flex-1 min-h-0 overflow-y-auto"></div>
          <div id="ops-kanban-bulk-toolbar" className="hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-md text-[var(--foreground)] shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-150">
            <div className="flex items-center gap-2 pr-3 border-r border-[var(--border)]">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-pulse"></span>
              <span id="ops-kanban-bulk-count" className="text-xs font-mono font-bold text-indigo-500">0 markiert</span>
              <button data-i18n="view.operations.action_deselect" type="button" data-legacy-click="clearOpsKanbanSelection()" className="text-[10px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] underline cursor-pointer ml-1">Aufheben</button>
            </div>
            <div className="relative">
              <button type="button" data-legacy-click="toggleOpsBulkMoveMenu()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-mono font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-right-circle w-3.5 h-3.5 text-blue-500" data-lucide-rendered="arrow-right-circle"><circle cx="12" cy="12" r="10" /><path d="m12 16 4-4-4-4" /><path d="M8 12h8" /></svg>
                <span data-i18n="view.operations.action_move">Verschieben</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevron-down w-3 h-3 text-[var(--muted-foreground)]" data-lucide-rendered="chevron-down"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              <div id="ops-bulk-move-menu" className="hidden absolute bottom-full mb-2 left-0 w-44 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-1.5 space-y-1 text-xs font-mono z-50">
                <div data-i18n="view.operations.menu_target_column" className="px-2 py-1 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">Ziel-Spalte</div>
                <button type="button" data-legacy-click="executeBulkMove('backlog')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-slate-400"></span> Backlog
                </button>
                <button type="button" data-legacy-click="executeBulkMove('todo')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-indigo-500"></span> To-Do
                </button>
                <button type="button" data-legacy-click="executeBulkMove('in_progress')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span> In Arbeit
                </button>
                <button type="button" data-legacy-click="executeBulkMove('review')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-purple-500"></span> Review
                </button>
                <button type="button" data-legacy-click="executeBulkMove('blocked')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-rose-500"></span> Blockiert
                </button>
                <button type="button" data-legacy-click="executeBulkMove('done')" className="w-full text-left px-2 py-1 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Erledigt
                </button>
              </div>
            </div>
            <div className="relative">
              <button type="button" data-legacy-click="toggleOpsBulkAssignMenu()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-mono font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user-check w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="user-check"><path d="m16 11 2 2 4-4" /><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>
                <span data-i18n="view.operations.action_assign">Zuweisen</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevron-down w-3 h-3 text-[var(--muted-foreground)]" data-lucide-rendered="chevron-down"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              <div id="ops-bulk-assign-menu" className="hidden absolute bottom-full mb-2 left-0 w-52 max-h-56 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-1.5 space-y-1 text-xs font-mono z-50 custom-scrollbar">
              </div>
            </div>
            <div className="relative">
              <button type="button" data-legacy-click="toggleOpsBulkTagMenu()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-mono font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-tag w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="tag"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" /><circle cx="7.5" cy="7.5" r=".5" fill="currentColor" /></svg>
                <span data-i18n="view.operations.action_tag">Taggen</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-chevron-down w-3 h-3 text-[var(--muted-foreground)]" data-lucide-rendered="chevron-down"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              <div id="ops-bulk-tag-menu" className="hidden absolute bottom-full mb-2 left-0 w-56 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-2.5 space-y-2 text-xs font-mono z-50">
                <div data-i18n="view.operations.menu_add_tag" className="text-[10px] font-bold text-[var(--muted-foreground)] uppercase">Tag hinzufügen</div>
                <div className="flex gap-1">
                  <input data-i18n-placeholder="view.operations.ph_tag" type="text" id="ops-bulk-tag-input" placeholder="z.B. Sprint-1, P1" className="flex-1 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono focus:outline-none" />
                  <button type="button" data-legacy-click="executeBulkTag('add')" className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer">+</button>
                </div>
                <div className="flex gap-1 pt-1 border-t border-[var(--border)]">
                  <button data-i18n="view.operations.action_remove_tag" type="button" data-legacy-click="executeBulkTag('remove')" className="w-full text-center py-1 rounded hover:bg-rose-500/10 text-rose-500 text-[10px] font-mono cursor-pointer">Tag entfernen...</button>
                </div>
              </div>
            </div>
            <button data-i18n-title="view.operations.title_archive_selected" type="button" data-legacy-click="executeBulkDelete()" className="h-8 px-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-mono font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Ausgewählte Aufgaben archivieren">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              <span data-i18n="view.operations.action_archive_selected">Archivieren</span>
            </button>
            <button data-i18n-title="view.operations.title_clear_selection" type="button" data-legacy-click="clearOpsKanbanSelection()" className="p-1.5 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer ml-1" title="Auswahl aufheben (Esc)">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-3.5 h-3.5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            </button>
          </div>
          <div id="ops-kanban-undo-toast" className="hidden fixed bottom-6 right-6 z-50 max-w-md px-4 py-3 rounded-2xl border border-indigo-500/30 bg-zinc-950/95 text-white shadow-2xl flex items-center justify-between gap-3 text-xs font-mono animate-in fade-in slide-in-from-bottom-2 duration-200">
            <div className="flex items-center gap-2 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle w-4 h-4 text-emerald-400 shrink-0" data-lucide-rendered="check-circle"><path d="M21.801 10A10 10 0 1 1 17 3.335" /><path d="m9 11 3 3L22 4" /></svg>
              <div className="min-w-0">
                <div id="ops-kanban-undo-msg" className="font-bold truncate">Aufgaben aktualisiert</div>
                <div className="text-[10px] text-zinc-400 flex items-center gap-1">
                  <span data-i18n="view.operations.undo_hint">Rückgängig möglich:</span>
                  <span id="ops-kanban-undo-timer" className="font-bold text-amber-400">10:00</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" data-legacy-click="triggerOpsBulkUndo()" className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-undo-2 w-3.5 h-3.5" data-lucide-rendered="undo-2"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></svg>
                <span data-i18n="view.operations.action_undo">Rückgängig</span>
              </button>
              <button type="button" data-legacy-click="dismissOpsUndoToast()" className="p-1 rounded text-zinc-400 hover:text-white cursor-pointer">✕</button>
            </div>
          </div>
        </main>
        <main id="ops-view-org" className="flex-1 w-full flex flex-col min-h-0 rounded-2xl border-0 bg-[var(--card)] shadow-xs overflow-hidden hidden" style={{ display: 'none' }}>
          <div className="px-4 py-2.5 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between shrink-0 shadow-2xs gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-primary-custom flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-network w-4 h-4 text-[#d42a2b]" data-lucide-rendered="network"><rect x="16" y="16" width={6} height={6} rx="1" /><rect x="2" y="16" width={6} height={6} rx="1" /><rect x="9" y="2" width={6} height={6} rx="1" /><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" /><path d="M12 12V8" /></svg>
                <span data-i18n="view.operations.org_title">Ablaufdiagramm &amp; Organigramm</span>
              </span>
              <button data-i18n-title="view.operations.title_org_help" type="button" data-legacy-click="openContextHelp('org')" title="Hilfe zum Ablaufdiagramm &amp; Organigramm" className="w-5 h-5 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
              </button>
              <span data-i18n="view.operations.org_hint" className="text-[10px] text-muted-custom font-mono hidden md:inline">· Klicke auf eine Kachel für Eigenschaften &amp; Ergebnisse · Ziehe Verbindungspunkte für Berichtslinien</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[var(--secondary)] p-1 rounded-xl border border-[var(--border)] text-xs font-mono">
              <button id="ops-org-mode-flow" data-legacy-click="setOpsOrgViewMode('flow')" className="px-3 py-1 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer bg-[var(--card)] text-primary-custom shadow-xs border border-[var(--border)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-git-branch w-3.5 h-3.5" data-lucide-rendered="git-branch"><path d="M15 6a9 9 0 0 0-9 9V3" /><circle cx="18" cy="6" r="3" /><circle cx="6" cy="18" r="3" /></svg>
                <span data-i18n="view.operations.org_mode_flow">Interaktiver Flowchart-Baum</span>
              </button>
              <button id="ops-org-mode-grid" data-legacy-click="setOpsOrgViewMode('grid')" className="px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer text-muted-custom hover:text-primary-custom">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-grid w-3.5 h-3.5" data-lucide-rendered="grid"><rect width={18} height={18} x="3" y="3" rx="2" /><path d="M3 9h18" /><path d="M3 15h18" /><path d="M9 3v18" /><path d="M15 3v18" /></svg>
                <span data-i18n="view.operations.org_mode_grid">Kompakte Team-Karten</span>
              </button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select id="ops-org-preset-select" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer">
                <option data-i18n="view.operations.org_preset_choose" value="">Konfiguration wählen...</option>
              </select>
              <button type="button" data-legacy-click="loadOrgHierarchyPreset()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-mono text-[var(--foreground)] transition cursor-pointer flex items-center gap-1" data-i18n-title="view.operations.title_org_preset_open" title="Gespeicherte Hierarchie-Konfiguration öffnen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-open w-3.5 h-3.5" data-lucide-rendered="folder-open"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" /></svg>
                <span data-i18n="view.operations.action_org_preset_open">Öffnen</span>
              </button>
              <button type="button" data-legacy-click="saveOrgHierarchyPreset()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-mono text-[var(--foreground)] transition cursor-pointer flex items-center gap-1" data-i18n-title="view.operations.title_org_preset_save" title="Aktuelle Hierarchie unter Namen als Preset speichern">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bookmark-plus w-3.5 h-3.5" data-lucide-rendered="bookmark-plus"><path d="M12 7v6" /><path d="M15 10H9" /><path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" /></svg>
                <span data-i18n="view.operations.action_org_preset_save">Preset speichern</span>
              </button>
              <button type="button" id="btn-org-undo-layout" data-legacy-click="undoLastOrgLayout()" className="hidden px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 transition cursor-pointer text-xs font-mono flex items-center gap-1" data-i18n-title="view.operations.title_org_undo" title="Letzte Layout-Änderung rückgängig machen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-undo-2 w-3.5 h-3.5" data-lucide-rendered="undo-2"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></svg>
                <span data-i18n="view.operations.action_org_undo">Rückgängig</span>
              </button>
              <button data-i18n-title="view.operations.title_org_reset" data-legacy-click="resetOrgHierarchyToDefault()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-muted-custom hover:text-primary-custom transition cursor-pointer text-xs flex items-center gap-1.5" title="Setzt auf die 6 Standard-Teams zurück">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3.5 h-3.5" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
                <span data-i18n="view.operations.action_org_reset">Reset (6 Teams)</span>
              </button>
              <button data-i18n-title="view.operations.title_org_align" data-legacy-click="autoAlignOrgHierarchy()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-muted-custom hover:text-primary-custom transition cursor-pointer text-xs flex items-center gap-1.5" title="Richtet alle Knoten überlappungsfrei am 20px-Raster aus">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layout-grid w-3.5 h-3.5" data-lucide-rendered="layout-grid"><rect width={7} height={7} x="3" y="3" rx="1" /><rect width={7} height={7} x="14" y="3" rx="1" /><rect width={7} height={7} x="14" y="14" rx="1" /><rect width={7} height={7} x="3" y="14" rx="1" /></svg>
                <span data-i18n="view.operations.action_org_align">Am Raster ausrichten</span>
              </button>
              <button data-legacy-click="saveCurrentOrgHierarchy()" className="px-3.5 py-1.5 rounded-lg bg-[#d42a2b] hover:bg-[#b82223] text-white font-semibold transition cursor-pointer text-xs flex items-center gap-1.5 shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
                <span data-i18n="view.operations.action_org_save">Hierarchie speichern</span>
              </button>
            </div>
          </div>
          <div id="ops-org-flow-container" className="flex-1 w-full relative overflow-auto bg-[var(--page-bg)] select-none" style={{ backgroundImage: 'radial-gradient(var(--border) 1.2px, transparent 1.2px)', backgroundSize: '20px 20px', backgroundAttachment: 'local' }}>
            <svg id="ops-org-flow-svg" className="absolute inset-0 pointer-events-none" style={{ minWidth: '3200px', minHeight: '4000px', width: '3200px', height: '4000px', zIndex: '5' }}>
              <defs>
                <marker id="flow-arrow-down" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#71717a" />
                </marker>
                <marker id="flow-arrow-hover" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#d42a2b" />
                </marker>
              </defs>
              <g id="ops-flow-links-group" style={{ pointerEvents: 'auto' }}></g>
              <path id="ops-flow-temp-line" d="" fill="none" stroke="#d42a2b" stroke-width="2" stroke-dasharray="6 4" className="hidden opacity-90 pointer-events-none" />
            </svg>
            <div id="ops-org-flow-nodes" className="absolute inset-0 pointer-events-auto" style={{ minWidth: '3200px', minHeight: '4000px', width: '3200px', height: '4000px', zIndex: '10' }}>
            </div>
          </div>
          <div id="ops-org-grid-container" className="hidden flex-1 w-full p-6 overflow-y-auto min-h-0 bg-[var(--page-bg)] space-y-8">
            <div id="ops-org-chart-container" className="max-w-7xl mx-auto space-y-8">
            </div>
          </div>
        </main>
          <div id="ops-view-workflows" className="relative flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden rounded-2xl border-0 bg-[var(--card)] shadow-xs hidden" style={{ display: 'none' }}><div id="ops-workflow-templates-mount" style={{ flex: '1 1 0%', minHeight: '0px', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--card)' }}><div className="p-4 text-xs text-rose-400">Fehler beim Laden: Login erforderlich</div></div></div>
          <div id="ops-view-usecase" className="hidden relative flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]" style={{ display: 'none' }}>
<div id="ops-view-usecase-content" className="w-full h-full flex flex-col overflow-y-auto custom-scrollbar bg-[var(--background)]" style={{ minHeight: '0' }}>
  <div className="shrink-0 px-5 py-4 border-b border-[var(--border)] bg-[var(--card)]">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 data-i18n="view.usecase_catalog.title" data-source-ref="docs/system/USECASE_KATALOG_GUIDE.md:1; static/data/usecase_catalog.json:meta.title" className="text-[20px] font-black tracking-tight text-[var(--foreground)] leading-none">20261129 · Hermes Usecase-Katalog</h2>
        <p data-i18n="view.usecase_catalog.subtitle" data-source-ref="docs/system/USECASE_KATALOG_GUIDE.md:3,29,39" className="text-[11px] text-[var(--muted-foreground)] mt-2">Registrierte Quellen, Scout-Shortlist und Grill-Dialog. Gestartet wird erst in der Workflow-Ansicht.</p>
      </div>
      <div className="flex items-center gap-2">
        <span id="uc-count" data-i18n="view.usecase_catalog.count_placeholder" data-source-ref="static/js/usecase_catalog.js:121" className="text-[11px] font-mono text-[var(--muted-foreground)] bg-[var(--secondary)] px-2 py-1 rounded-md">— Einträge</span>
        <button id="uc-scout-btn" data-i18n="view.usecase_catalog.action_scout" data-source-ref="static/js/usecase_catalog.js:277-285; docs/system/USECASE_KATALOG_GUIDE.md:29" type="button" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs text-[var(--foreground)] cursor-pointer">Scout jetzt</button>
        <button id="uc-sources-btn" data-i18n="view.usecase_catalog.action_sources" data-source-ref="static/js/usecase_catalog.js:229-243,287-290" type="button" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs text-[var(--foreground)] cursor-pointer">Quellen</button>
        <button id="uc-reset" data-i18n="view.usecase_catalog.action_reset" data-source-ref="static/js/usecase_catalog.js:252-257" type="button" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs text-[var(--foreground)] cursor-pointer">Filter zurücksetzen</button>
      </div>
    </div>
    <div className="flex flex-wrap gap-2 mt-4">
      <input id="uc-search" type="search" data-i18n-placeholder="view.usecase_catalog.ph_search" data-source-ref="static/js/usecase_catalog.js:58,248-251" placeholder="Usecase, Tool oder Quelle suchen…" className="h-9 flex-1 min-w-[200px] px-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" />
      <select id="uc-scope" className="h-9 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer"><option data-i18n="view.usecase_catalog.scope_shortlist" data-source-ref="static/js/usecase_catalog.js:52,254" value="shortlist">Shortlist</option><option data-i18n="view.usecase_catalog.scope_archive" data-source-ref="static/js/usecase_catalog.js:52,254" value="archive">Archiv</option></select>
      <select id="uc-source" className="h-9 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer"><option data-i18n="view.usecase_catalog.opt_all_sources" data-source-ref="static/js/usecase_catalog.js:43" value="">Alle Quellen</option></select>
      <select id="uc-category" className="h-9 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer"><option data-i18n="view.usecase_catalog.opt_all_categories" data-source-ref="static/js/usecase_catalog.js:108" value="">Alle Kategorien</option></select>
      <select id="uc-rating" className="h-9 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer"><option data-i18n="view.usecase_catalog.opt_all_ratings" data-source-ref="static/js/usecase_catalog.js:56,237" value="0">Alle Ratings</option><option value="5">★★★★★</option><option data-i18n="view.usecase_catalog.opt_rating_min4" data-source-ref="static/js/usecase_catalog.js:56,237" value="4">ab ★★★★</option><option data-i18n="view.usecase_catalog.opt_rating_min3" data-source-ref="static/js/usecase_catalog.js:56,237" value="3">ab ★★★</option></select>
      <select id="uc-evidence" className="h-9 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer"><option data-i18n="view.usecase_catalog.opt_all_evidence" data-source-ref="static/js/usecase_catalog.js:59,108,223" value="0">Alle Belege</option><option data-i18n="view.usecase_catalog.opt_evidence_min_b1" data-source-ref="static/js/usecase_catalog.js:59,108,223" value="1">ab B1</option><option data-i18n="view.usecase_catalog.opt_evidence_min_b2" data-source-ref="static/js/usecase_catalog.js:59,108,223" value="2">ab B2</option><option data-i18n="view.usecase_catalog.opt_evidence_b3" data-source-ref="static/js/usecase_catalog.js:59,108,223" value="3">B3</option></select>
    </div>
  </div>
  <div id="uc-status-message" className="shrink-0 px-5 py-3 text-xs text-[var(--destructive)]" role="status">Ansicht konnte nicht geladen werden: Quellen HTTP 401</div>
  <div id="uc-grid" className="w-full px-5 py-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 content-start"></div>
  <div className="shrink-0 px-5 pb-4"><button id="uc-more" data-i18n="view.usecase_catalog.action_load_more" data-source-ref="static/js/usecase_catalog.js:124,258" type="button" className="hidden h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs cursor-pointer">Mehr laden</button></div>
  <div id="uc-workflow-modal" role="dialog" aria-modal="true" className="hidden absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40" data-legacy-click="if(event.target===this) window.closeUsecaseWorkflowModal &amp;&amp; window.closeUsecaseWorkflowModal()" aria-hidden="true" aria-labelledby="uc-workflow-modal-heading-w46bs">
    <div className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] flex flex-col">
      <div className="shrink-0 px-4 py-3 border-b border-[var(--border)] flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 data-i18n="view.usecase_catalog.wf_title" data-source-ref="docs/system/USECASE_KATALOG_GUIDE.md:39; static/js/usecase_catalog.js:212-226" className="font-mono font-bold text-sm text-[var(--foreground)]" id="uc-workflow-modal-heading-w46bs">Workflow-Entwicklung · Grill-Runde</h3><p id="uc-wf-subtitle" data-i18n="view.usecase_catalog.wf_subtitle" data-source-ref="static/js/usecase_catalog.js:217" className="text-[11px] text-[var(--muted-foreground)] mt-1 truncate">Usecase</p></div>
        <button id="uc-wf-close" type="button" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer text-sm">✕</button>
      </div>
      <div id="uc-wf-log" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 py-3 space-y-2 text-[12px] leading-relaxed text-[var(--foreground)]"></div>
      <div className="shrink-0 border-t border-[var(--border)] p-3">
        <div id="uc-wf-error" className="hidden text-[11px] text-[var(--destructive)] mb-2"></div>
        <div className="flex gap-2">
          <input id="uc-wf-input" type="text" data-i18n-placeholder="view.usecase_catalog.ph_wf_answer" data-source-ref="static/js/usecase_catalog.js:292-293" placeholder="Antwort auf die Grill-Frage …" className="flex-1 h-9 px-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]" />
          <button id="uc-wf-send" data-i18n="view.usecase_catalog.action_send" data-source-ref="static/js/usecase_catalog.js:292,149-210" type="button" className="h-9 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer">Senden</button>
        </div>
      </div>
    </div>
  </div>
  <div id="uc-sources-modal" role="dialog" aria-modal="true" className="hidden absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40" aria-hidden="true" aria-labelledby="uc-sources-modal-heading-c09ve">
    <div className="w-full max-w-xl max-h-[90vh] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] flex flex-col">
      <div className="shrink-0 px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
        <h3 data-i18n="view.usecase_catalog.sources_title" data-source-ref="static/js/usecase_catalog.js:229-243; config/usecase_sources.json" className="font-mono font-bold text-sm text-[var(--foreground)]" id="uc-sources-modal-heading-c09ve">20261129 · Registrierte Quellen</h3>
        <button id="uc-src-close" type="button" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer text-sm">✕</button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 py-3 space-y-3">
        <div id="uc-src-list" className="space-y-2"></div>
        <div className="border-t border-[var(--border)] pt-3 space-y-2">
          <p data-i18n="view.usecase_catalog.sources_hint" data-source-ref="static/js/usecase_catalog.js:229-243; docs/system/USECASE_KATALOG_GUIDE.md:29" className="text-[11px] text-[var(--muted-foreground)]">Neue Quelle registrieren. Manual-Quellen (Skool) werden nicht automatisch gescannt.</p>
          <div className="flex gap-2"><input id="uc-src-name" type="text" data-i18n-placeholder="view.usecase_catalog.ph_source_name" data-source-ref="static/js/usecase_catalog.js:316-325" placeholder="Name" className="h-9 flex-1 px-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)]" /><input id="uc-src-kind" type="text" value="manual" className="h-9 w-24 px-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)]" /></div>
          <div className="flex gap-2"><input id="uc-src-url" type="url" data-i18n-placeholder="view.usecase_catalog.ph_url" data-source-ref="static/js/usecase_catalog.js:320" placeholder="https://…" className="h-9 flex-1 px-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)]" /><button id="uc-src-add" data-i18n="view.usecase_catalog.action_register" data-source-ref="static/js/usecase_catalog.js:315-325" type="button" className="h-9 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer">Registrieren</button></div>
        </div>
        <div className="border-t border-[var(--border)] pt-3">
          <p data-i18n="view.usecase_catalog.url_hint" data-source-ref="static/js/usecase_catalog.js:326-336" className="text-[11px] text-[var(--muted-foreground)] mb-2">Einzelne URL als Usecase aufnehmen (11 Sprachen, gedrosselt).</p>
          <div className="flex gap-2"><input id="uc-url-input" type="url" data-i18n-placeholder="view.usecase_catalog.ph_url" data-source-ref="static/js/usecase_catalog.js:327" placeholder="https://…" className="h-9 flex-1 px-3 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)]" /><button id="uc-url-add" data-i18n="view.usecase_catalog.action_add_usecase" data-source-ref="static/js/usecase_catalog.js:326-336" type="button" className="h-9 px-3 rounded-lg border border-[var(--border)] text-xs cursor-pointer">Als Usecase</button></div>
        </div>
        <div id="uc-src-error" className="hidden text-[11px] text-[var(--destructive)]"></div>
      </div>
    </div>
  </div>
</div>
</div>
          <div id="ops-view-calendar" className="relative flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden rounded-2xl border-0 bg-[var(--card)] shadow-xs" style={{ display: 'flex' }} data-cal-mounted="1">
        <div className="px-3 py-2 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[var(--card)]">
          <div className="flex items-center gap-1.5">
            <button type="button" id="cal-nav-prev" title="Zurueck (Pfeil links)" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs">‹</button>
            <button type="button" id="cal-nav-today" title="Heute (T)" className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold">Heute</button>
            <button type="button" id="cal-nav-next" title="Vor (Pfeil rechts)" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs">›</button>
            <span id="cal-toolbar-title" className="text-sm font-bold ml-2"></span>
            <span id="cal-offline-badge" className="hidden ml-2 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-mono"></span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" data-cal-view="day" title="Tag (D)">Tag</button>
            <button type="button" data-cal-view="week" title="Woche (W)">Woche</button>
            <button type="button" data-cal-view="month" title="Monat (M)">Monat</button>
            <button type="button" data-cal-view="year" title="Jahr (Y)">Jahr</button>
            <button type="button" data-cal-view="resource" title="Ressourcen (R)">Ressourcen</button>
            <button type="button" data-cal-view="timeline" title="Zeitleiste (L)">Zeitleiste</button>
            <button type="button" data-cal-view="list" title="Agenda (A)">Agenda</button>
            <button type="button" id="cal-toggle-weekends" className="ml-1 px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[11px] font-mono">Mo–So</button>
          </div>
          <div id="cal-search-bar" className="flex flex-wrap items-center gap-1.5">
            <input id="cal-quick-add-input" type="text" placeholder="Quick-Add: z. B. Morgen 14 Uhr Call 45 Min (Enter)" className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-[var(--page-bg)] text-xs w-64" />
            <input id="cal-search-input" type="search" value="" placeholder="Suche..." className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--page-bg)] text-xs w-32" />
            <select id="cal-cat-filter" className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--page-bg)] text-xs">
              <option value="all">Alle Kategorien</option>
              <option value="appointment">Termine</option>
              <option value="focus">Fokuszeit</option>
              <option value="deadline">Fristen / Kanban</option>
              <option value="workflow">Workflows / Cron</option>
              <option value="erp">ERP / Zahlungen</option>
              <option value="external">Externe</option>
              <option value="holiday">Feiertage</option>
              <option value="school_holiday">Schulferien</option>
            </select>
          </div>
          <div id="cal-toolbar-actions" className="flex flex-wrap items-center gap-1.5">
            <button type="button" id="cal-find-focus" className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold">Fokuszeit</button>
            <button type="button" id="cal-booking-link-btn" className="px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs font-semibold">Buchungslink</button>
            <button type="button" id="cal-print-btn" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs">Drucken / PDF</button>
            <a href="/api/v1/calendar/export.ics" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-mono">.ics Export</a>
            <button type="button" id="cal-import-ics-btn" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-mono">.ics Import</button>
            <button type="button" id="cal-open-settings-btn" className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs">Einstellungen</button>
          </div>
        </div>
        <div style={{ display: 'flex', flex: '1', minHeight: '0', overflow: 'hidden' }}>
          <aside style={{ width: '252px', flexShrink: '0' }} className="border-r border-[var(--border)] p-3 overflow-y-auto space-y-3 bg-[var(--card)]">
            <button type="button" id="cal-new-btn" title="Neuer Termin (N)" className="w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs">
              + Neuer Termin
            </button>
            <div id="cal-mini-month" className="p-2 rounded-xl border border-[var(--border)] bg-[var(--page-bg)]"></div>
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">Kalender-Layer</div>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="custom" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#6366f1' }}></span>
                  <span className="truncate">Termine &amp; Meetings</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="focus" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#10b981' }}></span>
                  <span className="truncate">Deep-Work / Fokus</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="kanban" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#f59e0b' }}></span>
                  <span className="truncate">Kanban-Deadlines</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="workflow" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#a855f7' }}></span>
                  <span className="truncate">Workflow-Cron-Jobs</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="erp" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#f43f5e' }}></span>
                  <span className="truncate">ERP / Zahlungen</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="external" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#0ea5e9' }}></span>
                  <span className="truncate">Externe Kalender</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="holiday" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#64748b' }}></span>
                  <span className="truncate">Feiertage (Bundesland)</span>
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input type="checkbox" data-cal-layer="school_holiday" checked />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#14b8a6' }}></span>
                  <span className="truncate">Schulferien (Bundesland)</span>
                </label>
            </div>
            <div className="pt-2 border-t border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">Externe Kalender</span>
                <button type="button" id="cal-add-source-btn" className="text-[11px] text-indigo-400 hover:underline">+ Settings</button>
              </div>
              <div id="cal-ext-sources-list" className="space-y-1.5"></div>
            </div>
          </aside>
          <div id="archon-calendar-stage" style={{ flex: '1', minWidth: '0', minHeight: '0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} className="bg-[var(--page-bg)]"></div>
        </div>
      </div>
          <div id="ops-view-automation" className="relative flex-1 flex flex-col min-h-0 w-full h-full overflow-hidden rounded-2xl border-0 bg-[var(--card)] shadow-xs hidden" style={{ display: 'none' }}>
            <div id="n8n-loading-overlay" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[var(--card)]/95 text-[var(--foreground)] p-6">
              <div className="w-8 h-8 rounded-full border-2 border-[var(--border)] border-t-rose-500 animate-spin"></div>
              <div className="text-xs font-mono text-[var(--muted-foreground)]" data-i18n="ui.ops.n8n_loading">n8n Workflow-Engine wird geladen...</div>
              <a id="n8n-external-link" href="/n8n-proxy/" target="_blank" rel="noopener" data-i18n="ui.ops.n8n_open_external" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-mono hover:bg-[var(--secondary)] transition">In neuem Tab öffnen ↗</a>
            </div>
            <iframe id="automation-n8n-iframe" src="/n8n-proxy/" data-legacy-load="const o=document.getElementById('n8n-loading-overlay');if(o&amp;&amp;this.src&amp;&amp;this.src!=='about:blank')o.classList.add('hidden');" style={{ width: '100%', height: '100%', border: 'none' }} allow="microphone; camera; clipboard-read; clipboard-write; display-capture; clipboard-share;" className="w-full h-full flex-1 border-none"></iframe>
          </div>
        </div>
      </div>
    </>
  );
}
