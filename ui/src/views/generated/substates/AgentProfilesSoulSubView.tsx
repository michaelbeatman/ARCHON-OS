// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function AgentProfilesSoulSubView() {
  return (
    <>
<div id="view-agent-profiles" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col" style={{ minHeight: '0px', maxHeight: 'none', display: 'block', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <div id="agent-profiles-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-4 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20">
    <div className="w-[250px] min-w-[250px] max-w-[250px] shrink-0 flex items-center pl-5 pr-3 border-r border-[var(--border)] h-full select-none">
      <div className="flex items-center gap-2">
        <h2 id="ap-main-title" className="text-[var(--foreground)] tracking-tight truncate" style={{ fontSize: '24px', fontWeight: '500', lineHeight: '1.15', margin: '0' }} data-i18n="view.agent_profiles.agentenkader">Agentenkader</h2>
        <button type="button" data-legacy-click="openContextHelp('kader')" title="Hilfe zum Agenten-Kader" className="w-5 h-5 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0" data-i18n-title="view.agent_profiles.title_hilfe_zum_agenten_kader">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
        </button>
      </div>
    </div>
    <div className="flex items-center gap-3.5 min-w-0 flex-1 pl-3.5 relative overflow-visible">
      <div className="relative shrink-0 group z-30" style={{ width: '110px', height: '110px', transform: 'translateY(27px)' }}>
        <div id="prof-avatar-dropzone" data-legacy-click="triggerAvatarFileInput()" data-legacy-dragover="handleAvatarDragOver(event)" data-legacy-dragleave="handleAvatarDragLeave(event)" data-legacy-drop="handleAvatarDrop(event)" className="w-[110px] h-[110px] rounded-full border-[3px] border-[#878787] shadow-md bg-[var(--secondary)] overflow-hidden cursor-pointer flex items-center justify-center relative hover:ring-2 hover:ring-foreground/20 transition group" title="Klicken zum Auswählen, Bild hierher ziehen oder einfügen (Strg+V)" data-i18n-title="view.agent_profiles.title_klicken_zum_auswaehlen_bild_hierher">
          <img id="prof-edit-avatar-preview" src="/static/avatars/avatar_001.jpg?v=20260913_rev4" alt="Avatar" className="w-full h-full object-cover" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" />
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center text-white text-[10px] font-bold font-mono">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload w-4 h-4 mb-0.5" data-lucide-rendered="upload"><path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /></svg>
            <span data-i18n="view.agent_profiles.aendern">Ändern</span>
          </div>
        </div>
        <input type="file" id="prof-avatar-file-input" accept="image/*" className="hidden" data-legacy-change="handleAvatarFileSelected(event)" />
        <input type="hidden" id="prof-edit-avatar" value="/static/avatars/avatar_001.jpg?v=20260913_rev4" />
        <textarea id="prof-edit-prompt" className="hidden"></textarea>
        <button type="button" data-legacy-click="openAvatarLibraryModal(event)" className="absolute bottom-0 -left-1 w-6 h-6 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-md hover:scale-110 text-[var(--foreground)] flex items-center justify-center cursor-pointer transition z-40" title="Avatar-Bibliothek (174 Porträts) öffnen" data-i18n-title="view.agent_profiles.title_avatar_bibliothek_174_portraets_oeff">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-book-open w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="book-open"><path d="M12 5v16" /><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" /></svg>
        </button>
        <button type="button" data-legacy-click="handleDiceClick(event)" className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-md hover:scale-110 text-[var(--foreground)] flex items-center justify-center cursor-pointer transition z-40" title="Zufälligen Avatar wählen" data-i18n-title="view.agent_profiles.title_zufaelligen_avatar_waehlen">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dices w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="dices"><rect width={12} height={12} x="2" y="10" rx="2" ry="2" /><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6" /><path d="M6 18h.01" /><path d="M10 14h.01" /><path d="M15 6h.01" /><path d="M18 9h.01" /></svg>
        </button>
        <button type="button" data-legacy-click="resetAvatarToDefault(event)" className="absolute bottom-0 -right-1 w-6 h-6 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-md hover:scale-110 text-[var(--foreground)] flex items-center justify-center cursor-pointer transition z-40" title="Standard-Avatar wiederherstellen" data-i18n-title="view.agent_profiles.title_standard_avatar_wiederherstellen">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
        </button>
      </div>
      <div className="min-w-0 space-y-0.5 flex-1 pl-1">
        <div className="flex items-center gap-2 group cursor-pointer" data-legacy-click="focusProfileNameInput()" title="Klicken zum Bearbeiten" data-i18n-title="view.agent_profiles.title_klicken_zum_bearbeiten">
          <h2 id="profile-editor-title" className="text-base sm:text-lg font-black text-[var(--foreground)] tracking-tight leading-tight truncate">Neuer Spezialist</h2>
          <span id="profile-editor-id-tag" className="px-2 py-0.5 rounded-full text-[9px] font-mono text-[var(--muted-foreground)] bg-[var(--secondary)] border border-[var(--border)] truncate shrink-0">id: custom_agent_1796364836712</span>
        </div>
        <div id="profile-editor-role" className="text-xs font-semibold text-[var(--muted-foreground)] truncate leading-tight">Spezial-Agent Rolle</div>
        <div className="pt-0.5 flex items-center gap-1.5 flex-wrap">
          <span id="profile-editor-cat-tag" className="inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase tracking-wider bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] truncate max-w-full">1. Strategie, Führung &amp; Lebensplanung</span>
          <button type="button" id="profile-editor-liability-badge" data-legacy-click="openLiabilityDisclaimerModal(currentSelectedProfileId, true)" className="hidden px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition cursor-pointer shrink-0 items-center gap-1" title="Rechtlicher &amp; berufsrechtlicher Hinweis zu diesem Spezialisten-Profil anzeigen" data-i18n-title="view.agent_profiles.title_rechtlicher_berufsrechtlicher_hinwei">
            <span data-i18n="view.agent_profiles.fach_haftungshinweis">⚖️ Fach- &amp; Haftungshinweis</span>
          </button>
        </div>
      </div>
    </div>
    <div id="agent-cadre-subtabs-nav" className="flex items-center gap-0.5 sm:gap-1 shrink-0 h-full py-0.5 ml-auto overflow-x-auto custom-scrollbar">
      <button type="button" id="agent-tab-btn-overview" data-legacy-click="switchAgentCadreTab('overview')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Übersicht" data-i18n-title="view.agent_profiles.title_uebersicht">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/overview.png" alt="Übersicht" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.uebersicht">Übersicht</span>
      </button>
      <button type="button" id="agent-tab-btn-chat" data-legacy-click="switchAgentCadreTab('chat')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Direkt-Chat" data-i18n-title="view.agent_profiles.title_direkt_chat">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/chat.png" alt="Chat" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.chat">Chat</span>
      </button>
      <button type="button" id="agent-tab-btn-operations" data-legacy-click="switchAgentCadreTab('operations')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Operations &amp; Disposition" data-i18n-title="view.agent_profiles.title_operations_disposition">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/operations.png?v=3" alt="Operations" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.operations">Operations</span>
      </button>
      <button type="button" id="agent-tab-btn-botscreen" data-legacy-click="switchAgentCadreTab('botscreen')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Bot Screen (Interaktiver Desktop &amp; Navigator)" data-i18n-title="view.agent_profiles.title_bot_screen_interaktiver_desktop_navi">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-monitor w-7 h-7 text-sky-500 drop-shadow-xs" data-lucide-rendered="monitor"><rect width={20} height={14} x="2" y="3" rx="2" /><line x1="8" x2="16" y1="21" y2="21" /><line x1="12" x2="12" y1="17" y2="21" /></svg>
          <span id="agent-botscreen-badge" className="hidden absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.screen">Screen</span>
      </button>
      <button type="button" id="agent-tab-btn-skills" data-legacy-click="switchAgentCadreTab('skills')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Fähigkeiten &amp; Tools" data-i18n-title="view.agent_profiles.title_faehigkeiten_tools">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/skills.png" alt="Fähigkeiten" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.faehigkeiten">Fähigkeiten</span>
      </button>
      <button type="button" id="agent-tab-btn-soul" data-legacy-click="switchAgentCadreTab('soul')" className="agent-header-tile active-cadre-tab flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="SOUL Direktiven" data-i18n-title="view.agent_profiles.title_soul_direktiven">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 active-tile">
          <img src="/static/img/cadre_icons/soul.png" alt="SOUL" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold" data-i18n="view.agent_profiles.soul">SOUL</span>
      </button>
      <button type="button" id="agent-tab-btn-personalakte" data-legacy-click="switchAgentCadreTab('personalakte')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Personalakte (Dossier &amp; SOP)" data-i18n-title="view.agent_profiles.title_personalakte_dossier_sop">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/personalakte.png" alt="Personalakte" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.personalakte">Personalakte</span>
      </button>
      <button type="button" id="agent-tab-btn-marketplace" data-legacy-click="switchAgentCadreTab('marketplace')" className="agent-header-tile flex flex-col items-center justify-center min-w-[58px] sm:min-w-[66px] py-0.5 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Talent-Marktplatz" data-i18n-title="view.agent_profiles.title_talent_marktplatz">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/marketplace.png" alt="Marktplatz" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="agent-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-black dark:text-zinc-100 font-medium" data-i18n="view.agent_profiles.marktplatz">Marktplatz</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </div>
  <div className="flex-1 min-h-0 flex gap-2.5 w-full overflow-hidden p-2.5 pt-3" style={{ height: 'calc(100vh - 80px)', maxHeight: 'calc(100vh - 80px)' }}>
          <div id="agent-catalog-col" className="w-[250px] min-w-[250px] max-w-[250px] h-full min-h-0 flex flex-col justify-between prof-panel-card p-3 transition-all duration-200 bg-[var(--card)] rounded-2xl shadow-xs" style={{ height: '100%' }}>
            <div id="catalog-expanded-header" className="space-y-2.5 shrink-0">
              <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
                <div className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-users w-3.5 h-3.5 text-emerald-500 shrink-0" data-lucide-rendered="users"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></svg>
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="view.agent_profiles.katalog">Katalog</span>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" data-legacy-click="openContextHelp('kader')" title="Hilfe zum Agenten-Kader" className="w-6 h-6 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer" data-i18n-title="view.agent_profiles.title_hilfe_zum_agenten_kader">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
                  </button>
                  <button type="button" id="btn-catalog-collapse" data-legacy-click="toggleCatalogCollapse()" className="h-6 px-2 rounded-md border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-[10px] font-mono font-bold cursor-pointer shadow-2xs" title="Katalog auf 68px Icon-Rail einklappen" data-i18n-title="view.agent_profiles.title_katalog_auf_68px_icon_rail_einklappe">
                    ◀
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 pt-0.5">
                <div className="relative w-full">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input type="text" id="profile-search-input" data-legacy-input="toggleClearBtn('profile-search-input'); onProfileSearchOrFilter()" placeholder="Suchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-7 pr-6 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 font-medium shadow-2xs" data-i18n-placeholder="view.agent_profiles.placeholder_suchen" />
                  <button id="profile-search-input-clear" data-legacy-click="clearSearchInput('profile-search-input', onProfileSearchOrFilter)" className="hidden absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-[11px] font-bold cursor-pointer" title="Suche zurücksetzen" data-i18n-title="view.agent_profiles.title_suche_zuruecksetzen">✕</button>
                </div>
                <div className="relative w-full">
                  <select id="profile-category-dropdown" data-legacy-change="filterProfilesByCategory(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--foreground)] focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 cursor-pointer shadow-2xs truncate">
                    <option value="all" data-i18n="view.agent_profiles.alle_domaenen">Alle Domänen</option>
                    <option value="1. Strategie, Führung &amp; Lebensplanung" data-i18n="view.agent_profiles.1_strategie_fuehrung">1. Strategie &amp; Führung</option>
                    <option value="2. Handel, Beschaffung &amp; E-Commerce" data-i18n="view.agent_profiles.2_handel_e_com">2. Handel &amp; E-Com</option>
                    <option value="3. Recht, Steuern &amp; Compliance" data-i18n="view.agent_profiles.3_recht_steuern">3. Recht &amp; Steuern</option>
                    <option value="4. Immobilien &amp; Objektentwicklung" data-i18n="view.agent_profiles.4_immobilien">4. Immobilien</option>
                    <option value="5. Kreation, Medien &amp; Content" data-i18n="view.agent_profiles.5_medien_content">5. Medien &amp; Content</option>
                    <option value="6. Vertrieb, CRM &amp; Growth" data-i18n="view.agent_profiles.6_vertrieb_growth">6. Vertrieb &amp; Growth</option>
                    <option value="7. Tech, Software &amp; Data" data-i18n="view.agent_profiles.7_tech_software">7. Tech &amp; Software</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--secondary)] border border-[var(--border)] shadow-2xs">
                <button type="button" id="tab-filter-active" data-legacy-click="setProfileTabFilter('active')" className="py-1 px-1.5 rounded-lg text-[10.5px] font-bold font-mono transition text-center cursor-pointer shadow-xs bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] truncate">
                  <span data-i18n="view.agent_profiles.aktiv">Aktiv (</span><span id="count-active">1</span>)
                </button>
                <button type="button" id="tab-filter-favorites" data-legacy-click="setProfileTabFilter('favorites')" className="py-1 px-1.5 rounded-lg text-[10.5px] font-medium font-mono transition text-center cursor-pointer bg-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent truncate">
                  <span data-i18n="view.agent_profiles.favoriten">Favoriten (</span><span id="count-favorites">0</span>)
                </button>
                <button type="button" id="tab-filter-all" data-legacy-click="setProfileTabFilter('all')" className="py-1 px-1.5 rounded-lg text-[10.5px] font-medium font-mono transition text-center cursor-pointer bg-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent truncate">
                  <span data-i18n="view.agent_profiles.alle">Alle (</span><span id="count-all">1</span>)
                </button>
              </div>
            </div>
            <div id="catalog-collapsed-header" className="hidden flex flex-col items-center gap-2.5 pb-2.5 border-b border-[var(--border)] shrink-0 w-full">
              <button type="button" data-legacy-click="toggleCatalogCollapse()" className="w-full py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition text-xs font-mono font-bold flex items-center justify-center cursor-pointer shadow-xs" title="Katalog auf 320px ausklappen" data-i18n-title="view.agent_profiles.title_katalog_auf_320px_ausklappen">
                ▶
              </button>
              <button type="button" data-legacy-click="refreshPaperclipAndProfiles(true)" className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition flex items-center justify-center cursor-pointer shadow-xs" title="Sync" data-i18n-title="view.agent_profiles.title_sync">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              </button>
            </div>
            <div id="hermes-profiles-list" className="flex-1 overflow-y-auto space-y-2 my-2 pr-1 min-h-0 custom-scrollbar w-full"><div data-profile-id="custom_agent_1796364836712" className="prof-list-item p-2.5 cursor-pointer relative overflow-hidden bg-[var(--card)] border rounded-2xl transition-all duration-150 shadow-2xs selected-item border-zinc-900 dark:border-zinc-100 ring-1 ring-zinc-900/20 dark:ring-zinc-100/20 bg-[var(--secondary)]/40">
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <img src="/static/avatars/avatar_001.jpg?v=20260913_rev4" alt="Neuer Spezialist" className="w-14 h-14 rounded-full object-cover border-2 border-[var(--border)] bg-[var(--secondary)] shadow-xs" data-legacy-error="this.onerror=null; this.src=withAvatarRevision('/static/avatars/hermes_default_avatar.png');" />
                <button type="button" data-legacy-click="toggleProfileFavorite('custom_agent_1796364836712', event)" className="absolute -bottom-1 -left-1 w-5 h-5 rounded-full bg-[var(--card)] border border-[var(--border)] text-[10px] flex items-center justify-center cursor-pointer text-amber-500 shadow-2xs hover:scale-110 transition" title="Zu Favoriten hinzufügen">
                  ☆
                </button>
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-xs sm:text-sm text-[var(--foreground)] truncate leading-snug">Neuer Spezialist</span>
                  <span className="text-[9.5px] font-mono px-1.5 py-0.2 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)] shrink-0">
                    0 Sk.
                  </span>
                </div>
                <div className="text-[11px] font-medium text-[var(--muted-foreground)] truncate">Spezial-Agent Rolle</div>
                <div className="flex items-center justify-between gap-1 pt-1 mt-1 border-t border-[var(--border)] text-[9.5px] font-mono">
                  <button type="button" data-legacy-click="toggleProfileDeployment('custom_agent_1796364836712', false, event)" className="flex items-center gap-1.5 cursor-pointer hover:opacity-80 transition select-none" title="Aktiv im Agenten-Netzwerk (Klicken zum Deaktivieren)">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span className="text-[var(--foreground)] font-bold uppercase">Aktiv</span>
                  </button>
                  <span className="text-[9px] text-[var(--muted-foreground)] truncate max-w-[110px]" title="custom_agent_1796364836712">custom_agent_1796364836712</span>
                </div>
              </div>
            </div>
          </div></div>
            <div id="catalog-expanded-footer" className="pt-2 shrink-0 space-y-2 border-t border-[var(--border)]">
              <div className="grid grid-cols-3 gap-1.5 w-full">
                <button type="button" data-legacy-click="createNewProfileDraft()" className="py-1.5 px-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs" title="Neues leeres Agenten-Profil anlegen" data-i18n-title="view.agent_profiles.title_neues_leeres_agenten_profil_anlegen">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
                  <span data-i18n="view.agent_profiles.neu">Neu</span>
                </button>
                <button id="btn-save-profile" type="button" data-legacy-click="saveCurrentProfile(event)" className="py-1.5 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs" title="Alle Änderungen dieses Agenten speichern" data-i18n-title="view.agent_profiles.title_alle_aenderungen_dieses_agenten_spei">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
                  <span data-i18n="view.agent_profiles.speichern">Speichern</span>
                </button>
                <button type="button" data-legacy-click="deleteCurrentProfile()" className="py-1.5 px-2 rounded-lg border border-[var(--border)] hover:bg-rose-500/10 hover:border-rose-500/40 hover:text-rose-500 text-[var(--muted-foreground)] font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs" title="Dieses Profil löschen" data-i18n-title="view.agent_profiles.title_dieses_profil_loeschen">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                  <span data-i18n="view.agent_profiles.loeschen">Löschen</span>
                </button>
              </div>
              <div id="agent-gateway-manager-widget" className="p-2.5 rounded-xl space-y-1.5 transition shadow-2xs bg-[var(--card)] border border-[var(--border)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                    <span className="text-[10px] font-bold font-mono uppercase tracking-wider text-[var(--foreground)]" data-i18n="view.agent_profiles.omniroute_gateway">OmniRoute Gateway</span>
                  </div>
                  <span id="gateway-widget-status-badge" className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded border bg-[var(--secondary)] text-[var(--foreground)] border-[var(--border)]">0 Aktiv</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button type="button" id="btn-gateway-toggle-active" data-legacy-click="toggleActiveAgentGateway()" className="py-1.5 px-2 rounded-lg font-mono text-[10px] font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-md hover:bg-slate-100" style={{ backgroundColor: 'rgb(255, 255, 255)', color: 'rgb(15, 23, 42)', border: '1px solid rgb(15, 23, 42)' }}><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-play w-3 h-3 text-slate-800" data-lucide-rendered="play"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></svg> Starten</button>
                  <button type="button" data-legacy-click="openGatewayManagerModal()" className="py-1 px-1.5 rounded-lg font-mono text-[9.5px] font-bold transition flex items-center justify-center gap-1 cursor-pointer shadow-2xs bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings-2 w-3 h-3" data-lucide-rendered="settings-2"><path d="M14 17H5" /><path d="M19 7h-9" /><circle cx="17" cy="17" r="3" /><circle cx="7" cy="7" r="3" /></svg> <span data-i18n="view.agent_profiles.verwalten">Verwalten</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
    <div className="flex-1 h-full min-h-0 flex flex-col min-w-0 overflow-hidden relative">
            <div className="flex-1 min-h-0 relative overflow-hidden flex flex-col">
              <div id="agent-pane-overview" className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden w-full h-full pb-1 hidden">
                <div id="prof-main-columns-container" className="flex gap-2.5 flex-1 min-h-0 overflow-hidden w-full mb-3" style={{ maxHeight: 'calc(100% - 78px)' }}>
                  <div id="prof-col-stammdaten" className="w-[500px] xl:w-[520px] 2xl:w-[540px] shrink-0 prof-panel-card p-3 flex flex-col gap-2 h-full min-h-0 overflow-y-auto custom-scrollbar border-0 shadow-xs">
                    <div className="flex flex-col gap-2 flex-1 min-h-0 pt-11">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
                        <div className="prof-box-card p-2 rounded-xl bg-[var(--card)]">
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.persoenlicher_name">Persönlicher Name</label>
                          <input type="text" id="prof-edit-person-name" placeholder="z.B. Alexander Richter" data-legacy-input="onProfilePersonNameInputChange(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] font-semibold focus:outline-none" />
                        </div>
                        <div className="prof-box-card p-2 rounded-xl bg-[var(--card)]">
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.hermes_handle_id">Hermes-Handle (ID)</label>
                          <input type="text" id="prof-edit-id" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] font-mono focus:outline-none shadow-2xs" />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
                        <div className="prof-box-card p-2 rounded-xl bg-[var(--card)]">
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.stellenbeschreibung_rolle">Stellenbeschreibung / Rolle</label>
                          <input type="text" id="prof-edit-name" placeholder="z.B. Executive Decision Architect" data-legacy-input="onProfileNameInputChange(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] font-semibold focus:outline-none shadow-2xs" data-i18n-placeholder="view.agent_profiles.placeholder_z_b_executive_decision_archite" />
                        </div>
                        <div className="prof-box-card p-2 rounded-xl bg-[var(--card)]">
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.domaenen_kategorie">Domänen-Kategorie</label>
                          <select id="prof-edit-category" data-legacy-change="onProfileCategoryChange(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                            <option value="1. Strategie, Führung &amp; Lebensplanung" data-i18n="view.agent_profiles.1_strategie_fuehrung_lebensplanung">1. Strategie, Führung &amp; Lebensplanung</option>
                            <option value="2. Handel, Beschaffung &amp; E-Commerce" data-i18n="view.agent_profiles.2_handel_beschaffung_e_commerce">2. Handel, Beschaffung &amp; E-Commerce</option>
                            <option value="3. Recht, Steuern &amp; Compliance" data-i18n="view.agent_profiles.3_recht_steuern_compliance">3. Recht, Steuern &amp; Compliance</option>
                            <option value="4. Immobilien &amp; Objektentwicklung" data-i18n="view.agent_profiles.4_immobilien_objektentwicklung">4. Immobilien &amp; Objektentwicklung</option>
                            <option value="5. Kreation, Medien &amp; Content" data-i18n="view.agent_profiles.5_kreation_medien_content">5. Kreation, Medien &amp; Content</option>
                            <option value="5. Synthese, Integration &amp; Ergebnissicherung" data-i18n="view.agent_profiles.5b_synthese_integration_ergebnissicherung">5b. Synthese, Integration &amp; Ergebnissicherung</option>
                            <option value="6. Vertrieb, CRM &amp; Growth" data-i18n="view.agent_profiles.6_vertrieb_crm_growth">6. Vertrieb, CRM &amp; Growth</option>
                            <option value="7. Tech, Software &amp; Data" data-i18n="view.agent_profiles.7_tech_software_data">7. Tech, Software &amp; Data</option>
                            <option value="8. Medizin, Chemie, Wissenschaft &amp; Ingenieurwesen" data-i18n="view.agent_profiles.8_medizin_chemie_wissenschaft_ingenieurwes">8. Medizin, Chemie, Wissenschaft &amp; Ingenieurwesen</option>
                          </select>
                        </div>
                      </div>
                      <div className="prof-box-card p-2 rounded-xl bg-[var(--card)] space-y-1.5 shadow-xs shrink-0 border-0">
                        <div className="flex items-center justify-between">
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold" data-i18n="view.agent_profiles.modell_router_llm_provider">Modell-Router / LLM-Provider</label>
                          <span id="prof-active-model-label" className="text-[9px] font-mono text-[var(--muted-foreground)]">aktiv: deepseek/deepseek-v4-flash-0731</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 w-full">
                          <div className="flex items-center gap-1 min-w-0">
                            <select id="prof-edit-provider" data-legacy-change="onProfileProviderChange(this.value)" className="flex-1 min-w-0 bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs font-mono">
                              <option value="openrouter" selected data-i18n="view.agent_profiles.openrouter">OpenRouter</option>
                              <option value="google" data-i18n="view.agent_profiles.google_ai_gemini">Google AI (Gemini)</option>
                              <option value="omniroute" data-i18n="view.agent_profiles.omniroute">OmniRoute</option>
                              <option value="groq" data-i18n="view.agent_profiles.groq">Groq</option>
                              <option value="openai" data-i18n="view.agent_profiles.openai">OpenAI</option>
                              <option value="nvidia" data-i18n="view.agent_profiles.nvidia_nim">NVIDIA NIM</option>
                            </select>
                            <button type="button" data-legacy-click="openPriceCatalogForProfileEditor()" className="p-1 rounded-md bg-[var(--secondary)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-[var(--border)] cursor-pointer transition shrink-0 flex items-center justify-center shadow-2xs" title="Preise &amp; Modell-Katalog öffnen" data-i18n-title="view.agent_profiles.title_preise_modell_katalog_oeffnen">
                              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-3.5 h-3.5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
                            </button>
                          </div>
                          <div className="min-w-0">
                            <select id="prof-edit-model" data-legacy-change="onProfileModelDropdownChange(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs font-mono truncate"><option value="deepseek/deepseek-v4-flash-0731">deepseek/deepseek-v4-flash-0731 (Aktuell)</option><option value="anthropic/claude-3.5-sonnet">anthropic/claude-3.5-sonnet</option><option value="anthropic/claude-3.7-sonnet">anthropic/claude-3.7-sonnet</option><option value="bytedance/seedream-4.5">bytedance/seedream-4.5</option><option value="deepseek/deepseek-chat">deepseek/deepseek-chat</option><option value="google/gemini-2.5-flash-image">google/gemini-2.5-flash-image</option><option value="google/gemini-3-pro-image">google/gemini-3-pro-image</option><option value="google/gemini-3.1-flash-image">google/gemini-3.1-flash-image</option><option value="google/gemini-3.1-flash-lite-image">google/gemini-3.1-flash-lite-image</option><option value="meta-llama/llama-3.3-70b-instruct">meta-llama/llama-3.3-70b-instruct</option><option value="openai/gpt-4o">openai/gpt-4o</option><option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option><option value="openai/gpt-image-2">openai/gpt-image-2</option><option value="openai/gpt-image-2.5-sunburst">openai/gpt-image-2.5-sunburst</option><option value="__CUSTOM__">+ Eigenes Modell manuell eingeben...</option></select>
                          </div>
                          <div className="min-w-0">
                            <select id="prof-edit-reasoning" data-legacy-change="applyProfileModelSelection()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs font-mono truncate" title="Reasoning-Intensität / Thinking Budget" data-i18n-title="view.agent_profiles.title_reasoning_intensitaet_thinking_budge">
                              <option value="off" data-i18n="view.agent_profiles.aus_0_tok">🧠 Aus (0 Tok)</option>
                              <option value="minimal" data-i18n="view.agent_profiles.minimal_1k">🧠 Minimal (~1k)</option>
                              <option value="low" data-i18n="view.agent_profiles.niedrig_2k">🧠 Niedrig (~2k)</option>
                              <option value="medium" selected data-i18n="view.agent_profiles.mittel_4k">🧠 Mittel (~4k)</option>
                              <option value="high" data-i18n="view.agent_profiles.hoch_8k">🧠 Hoch (~8k)</option>
                              <option value="max" data-i18n="view.agent_profiles.maximal_16k">🧠 Maximal (~16k)</option>
                            </select>
                          </div>
                          <div className="flex items-center min-w-0">
                            <span id="prof-edit-model-cost" className="w-full text-center text-[10px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-1 rounded-md border border-amber-500/20 shadow-2xs truncate font-medium">In: <span className="text-emerald-500 font-bold">$0.00</span> | Out: <span className="text-amber-500 font-bold">$0.00</span> <span className="text-slate-400 font-normal">/1M Tok</span></span>
                          </div>
                        </div>
                        <div className="pt-1.5 mt-1 border-t border-[var(--border)] flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase font-bold text-[var(--foreground)]">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dna w-3 h-3 text-[var(--muted-foreground)]" data-lucide-rendered="dna"><path d="m10 16 1.5 1.5" /><path d="m14 8-1.5-1.5" /><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993" /><path d="m16.5 10.5 1 1" /><path d="m17 6-2.891-2.891" /><path d="M2 15c6.667-6 13.333 0 20-6" /><path d="m20 9 .891.891" /><path d="M3.109 14.109 4 15" /><path d="m6.5 12.5 1 1" /><path d="m7 18 2.891 2.891" /><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993" /></svg>
                            <span data-i18n="view.master_chat.label_soul">SOUL:</span>
                          </span>
                          <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10px] font-mono select-none shadow-2xs gap-0.5">
                            <button type="button" id="prof-overview-soul-btn-compact" data-legacy-click="switchGlobalOrAgentSoulMode('compact', false)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3 h-3 shrink-0" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg><span data-i18n="view.master_chat.soul_compact">Standard (~3k)</span></button>
                            <button type="button" id="prof-overview-soul-btn-pro" data-legacy-click="switchGlobalOrAgentSoulMode('pro', false)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-target w-3 h-3 shrink-0" data-lucide-rendered="target"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg><span data-i18n="view.master_chat.soul_pro">Pro (~6.8k)</span></button>
                            <button type="button" id="prof-overview-soul-btn-full" data-legacy-click="switchGlobalOrAgentSoulMode('full', false)" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-flame w-3 h-3 shrink-0" data-lucide-rendered="flame"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" /></svg><span data-i18n="view.master_chat.soul_full">Full-SOUL</span></button>
                          </div>
                        </div>
                      </div>
                      <div className="prof-box-card p-2 rounded-xl bg-[var(--card)] space-y-1 shrink-0">
                        <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold" data-i18n="view.agent_profiles.aufgabenprofil_beschreibung">Aufgabenprofil &amp; Beschreibung</label>
                        <textarea id="prof-edit-desc" className="w-full h-16 bg-[var(--background)] border border-[var(--border)] rounded-lg p-2 text-xs text-[var(--foreground)] leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar shadow-2xs" placeholder="Definiere hier die Kernaufgaben und den Fokus des Agenten..." data-i18n-placeholder="view.agent_profiles.placeholder_definiere_hier_die_kernaufgabe"></textarea>
                      </div>
                      <div className="prof-box-card p-2 rounded-xl bg-[var(--card)] flex-1 min-h-[90px] flex flex-col space-y-1 border-0">
                        <div className="flex items-center justify-between pb-1 border-b border-[var(--border)] shrink-0">
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-foreground/60 inline-block"></span>
                            <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold" data-i18n="view.agent_profiles.projekt_historie_beteiligungen">Projekt-Historie &amp; Beteiligungen</label>
                          </div>
                          <span id="prof-projects-count" className="text-[9px] text-[var(--muted-foreground)] font-mono font-bold">1 Projekt</span>
                        </div>
                        <div id="prof-projects-list" className="w-full flex-1 min-h-0 bg-[var(--background)] border border-[var(--border)] rounded-lg p-1.5 overflow-y-auto custom-scrollbar space-y-1 shadow-2xs">
          <div className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-[var(--foreground)]">AgenticOS 2026 Kernsystem</span>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-[var(--secondary)] text-[var(--foreground)] font-bold border border-[var(--border)]">Aktiv</span>
            </div>
            <div className="text-[9.5px] font-mono text-[var(--muted-foreground)] mt-0.5">📅 2026-09 • Archon OS</div>
          </div>
        </div>
                      </div>
                    </div>
                  </div>
                  <div id="prof-col-activity-feed" className="flex-1 min-w-0 prof-panel-card p-3 flex flex-col gap-2 h-full min-h-0 overflow-hidden border-0 shadow-xs">
                    <div className="prof-box-card p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] flex-1 min-h-0 flex flex-col justify-between space-y-1 shadow-xs">
                      <div className="flex items-center justify-between pb-1 border-b border-[var(--border)] shrink-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100 inline-block"></span>
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold tracking-wider" data-i18n="view.agent_profiles.aktivitaets_log_live_feed">Aktivitäts-Log &amp; Live-Feed</label>
                        </div>
                        <span id="prof-log-status" className="text-[9px] font-mono text-[var(--muted-foreground)]">Offline</span>
                      </div>
                      <div id="prof-activity-log-terminal" className="w-full flex-1 min-h-[150px] bg-[var(--background)] border border-[var(--border)] rounded-lg p-2 text-[11px] font-mono leading-tight text-[var(--foreground)] overflow-y-auto custom-scrollbar shadow-inner select-text"><div className="text-[var(--muted-foreground)] italic font-mono">Live-Feed momentan nicht erreichbar. Bitte erneut versuchen.</div></div>
                    </div>
                  </div>
                </div>
                <div id="prof-overview-kpi-footer" className="prof-panel-card p-2.5 shrink-0 w-full bg-[var(--card)] border-0 rounded-xl shadow-xs relative mt-0 top-0">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <div className="p-2 rounded-lg bg-[var(--secondary)] border border-[var(--border)] space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.rufname_kommando">Rufname (/Kommando)</span>
                        <span id="prof-callsign-status" className="text-[9px] font-mono text-emerald-500 font-bold hidden">✓ Gespeichert</span>
                      </div>
                      <input type="text" id="prof-edit-callsign" data-legacy-change="onProfileCallsignChanged(this.value)" placeholder="z. B. robert" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-0.5 text-xs font-mono font-bold text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500 shadow-2xs" data-i18n-placeholder="view.agent_profiles.placeholder_z_b_robert" />
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--secondary)] border border-[var(--border)] space-y-0.5">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.direkter_supervisor_lead">Direkter Supervisor / Lead</span>
                      <div id="kpi-val-supervisor" className="text-xs font-bold text-[var(--foreground)] truncate">Alexander Richter (Decision Lead)</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--secondary)] border border-[var(--border)] space-y-0.5">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.verarbeitete_tasks">Verarbeitete Tasks</span>
                      <div id="kpi-val-tasks" className="text-xs font-bold text-[var(--foreground)] truncate">0 Einsätze</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[var(--secondary)] border border-[var(--border)] space-y-0.5">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.status_erfolgsquote">Status &amp; Erfolgsquote</span>
                      <div id="kpi-val-success" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 truncate">99.4% (Einsatzbereit)</div>
                    </div>
                  </div>
                </div>
              </div>
              <div id="agent-pane-skills" className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="flex-1 min-h-0 flex flex-col p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-2xs overflow-hidden">
                    <div className="flex items-center justify-between shrink-0 pb-1.5 mb-1.5 border-b border-[var(--border)]">
                      <div className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-4 h-4 text-emerald-500" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg>
                        <h4 className="text-xs font-bold font-mono uppercase text-[var(--foreground)] tracking-wide" data-i18n="view.agent_profiles.ebene_1_fach_skills_kompetenzen">Ebene 1: Fach-Skills &amp; Kompetenzen</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <span id="prof-skills-summary-badge" className="text-[10px] font-mono font-bold text-[var(--muted-foreground)]">0 zugewiesen</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-12 gap-2 flex-1 min-h-0 overflow-hidden">
                      <div className="col-span-3 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-[var(--border)] shrink-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-[var(--foreground)]" data-i18n="view.agent_profiles.zugewiesen">Zugewiesen</span>
                          <span id="prof-skills-count" className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">0 aktiv</span>
                        </div>
                        <div id="prof-active-skills-tags" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-wrap content-start gap-1 p-0.5"><span className="text-[10px] text-[var(--muted-foreground)] font-mono italic py-2 px-1">Keine Fach-Skills zugeteilt. Klicke rechts auf (+) um Skills zuzuweisen.</span></div>
                      </div>
                      <div className="col-span-5 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[var(--border)] shrink-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5 text-emerald-500 shrink-0" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
                            <span id="prof-skill-inspector-title" className="text-xs font-bold font-mono text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.skill_erklaerung">Skill-Erklärung</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span id="prof-skill-inspector-category" className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]" data-i18n="view.agent_profiles.allgemein">Allgemein</span>
                            <button type="button" id="prof-skill-edit-btn" data-legacy-click="openSkillDetailModalFromInspector()" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1 shadow-2xs" title="Skill im Vollbild-Editor bearbeiten" data-i18n-title="view.agent_profiles.title_skill_im_vollbild_editor_bearbeiten">
                              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg> <span data-i18n="view.agent_profiles.editor">Editor</span>
                            </button>
                          </div>
                        </div>
                        <div id="prof-skill-inspector-desc" className="text-[11px] text-[var(--foreground)] leading-snug p-2 rounded-md bg-[var(--card)] border border-[var(--border)] mb-1.5 shrink-0 select-text font-medium shadow-2xs" data-i18n="view.agent_profiles.waehle_links_oder_rechts_einen_skill_aus_u">Wähle links oder rechts einen Skill aus, um Erklärung und Datei-Inhalte anzuzeigen.</div>
                        <div className="flex items-center justify-between text-[9.5px] font-mono text-[var(--muted-foreground)] pb-1 shrink-0">
                          <span data-i18n="view.agent_profiles.spezifikationsdatei_skill_md">Spezifikationsdatei (SKILL.md):</span>
                          <span id="prof-skill-inspector-path" className="truncate max-w-[220px] text-[9px] opacity-75"></span>
                        </div>
                        <div id="prof-skill-inspector-content" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 rounded-md bg-[var(--card)] border border-[var(--border)] font-mono text-[10.5px] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap select-text shadow-2xs">
                        </div>
                      </div>
                      <div className="col-span-4 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1 border-b border-[var(--border)] shrink-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-[var(--foreground)]" data-i18n="view.agent_profiles.verfuegbarer_katalog">Verfügbarer Katalog</span>
                          <span id="prof-skills-available-count" className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">0</span>
                        </div>
                        <div className="relative w-full my-1 shrink-0">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3 h-3 absolute left-2 top-2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                          <input type="text" id="prof-available-skills-search" data-legacy-input="filterAvailableSkillsCatalog(this.value)" placeholder="Skill suchen..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded-md pl-6 pr-6 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none" data-i18n-placeholder="view.agent_profiles.placeholder_skill_suchen" />
                          <button type="button" data-legacy-click="document.getElementById('prof-available-skills-search').value=''; filterAvailableSkillsCatalog('')" className="absolute right-1.5 top-1.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-[10px] cursor-pointer">✕</button>
                        </div>
                        <div id="prof-available-skills-tags" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-wrap content-start gap-1 p-0.5"><span className="text-[10px] text-[var(--muted-foreground)] font-mono italic py-2 px-1">Keine weiteren Skills im Katalog gefunden.</span></div>
                      </div>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 flex flex-col p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-2xs overflow-hidden">
                    <div className="flex items-center justify-between shrink-0 pb-1.5 mb-1.5 border-b border-[var(--border)]">
                      <div className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-wrench w-4 h-4 text-blue-500" data-lucide-rendered="wrench"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" /></svg>
                        <h4 className="text-xs font-bold font-mono uppercase text-[var(--foreground)] tracking-wide" data-i18n="view.agent_profiles.ebene_2_system_mcp_tools">Ebene 2: System- &amp; MCP-Tools</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <span id="prof-tools-summary-badge" className="text-[10px] font-mono font-bold text-[var(--muted-foreground)]">17 zugewiesen</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-12 gap-2 flex-1 min-h-0 overflow-hidden">
                      <div className="col-span-3 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-[var(--border)] shrink-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-[var(--foreground)]" data-i18n="view.agent_profiles.zugewiesen">Zugewiesen</span>
                          <span id="prof-tools-count" className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">17 aktiv</span>
                        </div>
                        <div id="prof-active-tools-tags" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-wrap content-start gap-1 p-0.5"><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border text-blue-600 dark:text-blue-400 hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full border-blue-500 bg-blue-500/10 font-bold" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-globe w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="globe"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg>
              <span className="truncate max-w-[110px]">Web Search &amp; Scraping</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('web_search', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <i data-lucide="chrome" className="w-3.5 h-3.5 shrink-0 text-blue-500"></i>
              <span className="truncate max-w-[110px]">Browser Automation</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('browser', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-terminal w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="terminal"><path d="M12 19h8" /><path d="m4 17 6-6-6-6" /></svg>
              <span className="truncate max-w-[110px]">Terminal &amp; Shell</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('terminal', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-tree w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="folder-tree"><path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" /><path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" /><path d="M3 5a2 2 0 0 0 2 2h3" /><path d="M3 3v13a2 2 0 0 0 2 2h3" /></svg>
              <span className="truncate max-w-[110px]">Dateisystem-Operationen</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('filesystem', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-code-2 w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="code-2"><path d="m18 16 4-4-4-4" /><path d="m6 8-4 4 4 4" /><path d="m14.5 4-5 16" /></svg>
              <span className="truncate max-w-[110px]">Code-Sandbox (Polyglot)</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('execute_code', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg>
              <span className="truncate max-w-[110px]">Vision &amp; Bildanalyse</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('vision_analyze', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-image w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="image"><rect width={18} height={18} x="3" y="3" rx="2" ry="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" /></svg>
              <span className="truncate max-w-[110px]">Bildgenerierung</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('image_generate', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clapperboard w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="clapperboard"><path d="m12.296 3.464 3.02 3.956" /><path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z" /><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="m6.18 5.276 3.1 3.899" /></svg>
              <span className="truncate max-w-[110px]">BFL FLUX Studio</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('bfl_flux3', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-volume-2 w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="volume-2"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" /><path d="M16 9a5 5 0 0 1 0 6" /><path d="M19.364 18.364a9 9 0 0 0 0-12.728" /></svg>
              <span className="truncate max-w-[110px]">Sprachausgabe (TTS)</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('text_to_speech', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg>
              <span className="truncate max-w-[110px]">Spracherkennung (STT)</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('speech_to_text', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
              <span className="truncate max-w-[110px]">Skill-Verwaltung</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('skills', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-square w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="check-square"><path d="M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344" /><path d="m9 11 3 3L22 4" /></svg>
              <span className="truncate max-w-[110px]">Aufgabenplanung (WBS)</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('task_planning', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-database w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="database"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5V19A9 3 0 0 0 21 19V5" /><path d="M3 12A9 3 0 0 0 21 12" /></svg>
              <span className="truncate max-w-[110px]">Persistentes Gedächtnis</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('memory', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
              <span className="truncate max-w-[110px]">Sitzungs-Archivsuche</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('session_search', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
              <span className="truncate max-w-[110px]">Präzisierungs-Rückfragen</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('clarify', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-share-2 w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="share-2"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /><line x1="15.41" x2="8.59" y1="6.51" y2="10.49" /></svg>
              <span className="truncate max-w-[110px]">Aufgaben-Delegation</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('delegate_task', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div><div className="prof-tool-pill-assigned group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
            <div className="flex items-center gap-1.5 min-w-0">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
              <span className="truncate max-w-[110px]">Automations-Scheduler</span>
            </div>
            <button type="button" data-legacy-click="removeToolFromProfile('cronjob', event)" className="w-4 h-4 rounded hover:bg-rose-500/20 text-rose-500 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Zuweisung lösen">
              −
            </button>
          </div></div>
                      </div>
                      <div className="col-span-5 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[var(--border)] shrink-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-3.5 h-3.5 text-blue-500 shrink-0" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
                            <span id="prof-tool-inspector-title" className="text-xs font-bold font-mono text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.tool_spezifikation">Web Search &amp; Scraping</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span id="prof-tool-inspector-mode" className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border bg-amber-500/10 text-amber-600 border-amber-500/30" data-i18n="view.agent_profiles.sandbox">Isolierte Sandbox</span>
                            <button type="button" id="prof-tool-config-btn" data-legacy-click="openToolConfigModalFromInspector(event)" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1 shadow-2xs" title="Tool-Parameter konfigurieren" data-i18n-title="view.agent_profiles.title_tool_parameter_konfigurieren">
                              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings w-3 h-3" data-lucide-rendered="settings"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></svg> <span data-i18n="view.agent_profiles.parameter">Parameter</span>
                            </button>
                          </div>
                        </div>
                        <div id="prof-tool-inspector-desc" className="text-[11px] text-[var(--foreground)] leading-snug p-2 rounded-md bg-[var(--card)] border border-[var(--border)] mb-1.5 shrink-0 select-text font-medium shadow-2xs" data-i18n="view.agent_profiles.waehle_links_oder_rechts_ein_tool_aus_um_s">Live-Websuche und Inhalts-Extraktion via DuckDuckGo und Brave für aktuelle Online-Recherchen.</div>
                        <div className="flex items-center justify-between text-[9.5px] font-mono text-[var(--muted-foreground)] pb-1 shrink-0">
                          <span data-i18n="view.agent_profiles.befehle_mcp_subtools">Befehle &amp; MCP-Subtools:</span>
                          <span id="prof-tool-inspector-timeout" className="text-[9px] font-mono font-bold" data-i18n="view.agent_profiles.timeout_60s">Timeout: 30s | ID: web_search</span>
                        </div>
                        <div id="prof-tool-inspector-subtools" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 rounded-md bg-[var(--card)] border border-[var(--border)] flex flex-wrap content-start gap-1 select-text shadow-2xs"><span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] shadow-2xs"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-terminal w-2.5 h-2.5 text-blue-500" data-lucide-rendered="terminal"><path d="M12 19h8" /><path d="m4 17 6-6-6-6" /></svg> web_search</span><span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] shadow-2xs"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-terminal w-2.5 h-2.5 text-blue-500" data-lucide-rendered="terminal"><path d="M12 19h8" /><path d="m4 17 6-6-6-6" /></svg> web_extract</span></div>
                      </div>
                      <div className="col-span-4 min-h-0 flex flex-col rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 overflow-hidden shadow-2xs">
                        <div className="flex items-center justify-between pb-1 border-b border-[var(--border)] shrink-0">
                          <span className="text-[10px] font-mono font-bold uppercase text-[var(--foreground)]" data-i18n="view.agent_profiles.verfuegbarer_katalog">Verfügbarer Katalog</span>
                          <span id="prof-tools-available-count" className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)]">11</span>
                        </div>
                        <div className="relative w-full my-1 shrink-0">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3 h-3 absolute left-2 top-2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                          <input type="text" id="prof-available-tools-search" data-legacy-input="filterAvailableToolsCatalog(this.value)" placeholder="Tools durchsuchen..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded-md pl-6 pr-6 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none" data-i18n-placeholder="view.agent_profiles.placeholder_tools_durchsuchen" />
                          <button type="button" data-legacy-click="document.getElementById('prof-available-tools-search').value=''; filterAvailableToolsCatalog('')" className="absolute right-1.5 top-1.5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-[10px] cursor-pointer">✕</button>
                        </div>
                        <div id="prof-available-tools-tags" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-wrap content-start gap-1 p-0.5"><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-video w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="video"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" /><rect x="2" y="6" width={14} height={12} rx="2" /></svg>
            <span className="truncate max-w-[110px]">Video-Analyse</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('video_analyze', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-film w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="film"><rect width={18} height={18} x="3" y="3" rx="2" /><path d="M7 3v18" /><path d="M3 7.5h4" /><path d="M3 12h18" /><path d="M3 16.5h4" /><path d="M17 3v18" /><path d="M17 7.5h4" /><path d="M17 16.5h4" /></svg>
            <span className="truncate max-w-[110px]">Videogenerierung</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('video_generate', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <i data-lucide="twitter" className="w-3.5 h-3.5 shrink-0 text-blue-500"></i>
            <span className="truncate max-w-[110px]">X (Twitter) Live-Suche</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('x_search', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
            <span className="truncate max-w-[110px]">Kontext-Engine</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('context_engine', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-home w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="home"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
            <span className="truncate max-w-[110px]">Home Assistant (IoT)</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('home_assistant', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-music w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="music"><path d="M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19" /><circle cx="18" cy="16" r="3" /><circle cx="6" cy="19" r="3" /></svg>
            <span className="truncate max-w-[110px]">Spotify Mediensteuerung</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('spotify', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-message-circle w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="message-circle"><path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" /></svg>
            <span className="truncate max-w-[110px]">Discord Messenger</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('discord', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
            <span className="truncate max-w-[110px]">Discord Server-Admin</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('discord_admin', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-messages-square w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="messages-square"><path d="M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /><path d="M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1" /></svg>
            <span className="truncate max-w-[110px]">Yuanbao Integration</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('yuanbao', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-dashed opacity-60 cursor-not-allowed border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] transition select-none shadow-2xs max-w-full" title="Demo: keine Computer-Use-Runtime angebunden — Maus/Klick/Tastatur werden nicht ausgeführt.">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-monitor w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="monitor"><rect width={20} height={14} x="2" y="3" rx="2" /><line x1="8" x2="16" y1="21" y2="21" /><line x1="12" x2="12" y1="17" y2="21" /></svg>
            <span className="truncate max-w-[110px]">Desktop CUA-Automation (Demo) ⚠</span>
          </div>
          <span className="text-[9px] font-mono text-[var(--muted-foreground)] shrink-0" title="Demo: keine Computer-Use-Runtime angebunden — Maus/Klick/Tastatur werden nicht ausgeführt.">nicht verfügbar</span>
        </div><div className="prof-tool-pill-available group flex items-center justify-between gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:border-blue-500/60 cursor-pointer transition select-none shadow-2xs max-w-full" title="Klicken für Spezifikation &amp; Parameter">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-network w-3.5 h-3.5 shrink-0 text-blue-500" data-lucide-rendered="network"><rect x="16" y="16" width={6} height={6} rx="1" /><rect x="2" y="16" width={6} height={6} rx="1" /><rect x="9" y="2" width={6} height={6} rx="1" /><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" /><path d="M12 12V8" /></svg>
            <span className="truncate max-w-[110px]">A2A Inter-Agent Protokoll</span>
          </div>
          <button type="button" data-legacy-click="addToolToProfileById('a2a', event)" className="w-4 h-4 rounded hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center font-black text-xs shrink-0 cursor-pointer transition p-0 leading-none" title="Tool zuweisen">
            +
          </button>
        </div></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div id="agent-pane-chat" className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0 gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="text-xs font-mono font-bold text-[var(--muted-foreground)] shrink-0" data-i18n="view.agent_profiles.sitzung">Sitzung:</span>
                      <select id="agent-chat-session-select" data-legacy-change="loadAgentTabChatMessages(this.value)" className="flex-1 max-w-md bg-[var(--background)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] font-semibold focus:outline-none cursor-pointer shadow-2xs truncate"><option value="mc_20261204061401_custom_agent_1796364836712">Neuer Chat (07:14)</option></select>
                      <button type="button" data-legacy-click="renameCurrentAgentTabSession()" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs shrink-0" title="Aktuelle Sitzung umbenennen" data-i18n-title="view.agent_profiles.title_aktuelle_sitzung_umbenennen">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-pencil w-3.5 h-3.5" data-lucide-rendered="pencil"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" /></svg>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" data-legacy-click="createNewAgentChatSession()" className="px-3 py-1 rounded-lg text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0" title="Neue Chat-Sitzung mit diesem Agenten starten" data-i18n-title="view.agent_profiles.title_neue_chat_sitzung_mit_diesem_agenten">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
                        <span data-i18n="view.agent_profiles.neue_session">Neue Session</span>
                      </button>
                      <button type="button" data-legacy-click="jumpToMasterChatWithCurrentAgent()" className="px-2.5 py-1 rounded-lg text-xs font-mono transition flex items-center gap-1.5 cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0" title="Diesen Agenten in der Master-Konsole öffnen" data-i18n-title="view.agent_profiles.title_diesen_agenten_in_der_master_konsole">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3.5 h-3.5" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
                        <span className="hidden sm:inline" data-i18n="view.agent_profiles.master_konsole">Master-Konsole</span>
                      </button>
                    </div>
                  </div>
                  <div id="agent-tab-chat-messages" className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar bg-[var(--background)] border border-[var(--border)] rounded-xl my-2">
        <div className="h-full flex flex-col items-center justify-center p-6 text-center select-none space-y-4 my-auto">
          <div className="w-14 h-14 rounded-2xl border border-[var(--border)] overflow-hidden shadow-xs bg-[var(--secondary)] flex items-center justify-center">
            <img src="/static/avatars/avatar_001.jpg?v=20260913_rev4" className="w-full h-full object-cover" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" />
          </div>
          <div className="space-y-1">
            <h4 className="font-bold text-sm text-[var(--foreground)]">Neuer Spezialist</h4>
            <p className="text-xs text-[var(--muted-foreground)] max-w-md">Beschreibung der Kernkompetenzen und Aufgaben...</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 max-w-lg">
            <button type="button" data-legacy-click="insertAgentTabPromptTemplate('Was sind deine Kernkompetenzen und verfügbaren Werkzeuge?')" className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs">
              🛠️ Werkzeuge &amp; Skills
            </button>
            <button type="button" data-legacy-click="insertAgentTabPromptTemplate('Analysiere den aktuellen Projektstand und schlage nächste Schritte vor.')" className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs">
              📊 Status &amp; Empfehlungen
            </button>
            <button type="button" data-legacy-click="openSurePromptsModal('agent-tab')" className="text-[11px] font-mono px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs">
              ✨ Archon Prompt Studio
            </button>
          </div>
        </div>
      </div>
                  <div id="agent-tab-attachment-bar" className="px-2.5 py-1.5 bg-[var(--secondary)] border border-[var(--border)] rounded-lg mb-1 flex flex-wrap items-center justify-between gap-1.5 text-xs hidden">
                  </div>
                  <div className="shrink-0 pt-1">
                    <div id="agent-tab-input-card" className="border border-[var(--border)] rounded-xl p-2.5 bg-[var(--background)] shadow-xs focus-within:border-zinc-500 transition flex flex-col gap-2">
                      <input type="file" id="agent-tab-file-input" multiple data-legacy-change="handleAgentTabFileSelected(event)" className="hidden" accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts" />
                      <textarea id="agent-tab-chat-input" data-legacy-keydown="if(event.key==='Enter'&amp;&amp;!event.shiftKey){event.preventDefault();sendAgentTabChatMessage();}else if(event.key==='ArrowUp'&amp;&amp;!this.value.trim()){event.preventDefault();if(window.lastSentUserChatMessage){this.value=window.lastSentUserChatMessage;autoResizeAgentTabInput(this);}}" data-legacy-input="autoResizeAgentTabInput(this)" data-legacy-paste="handleAgentTabInputPaste(event)" placeholder="Nachricht an diesen Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)..." rows={2} style={{ maxHeight: '25vh', minHeight: '48px' }} className="w-full bg-transparent border-none p-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none resize-none font-sans leading-relaxed custom-scrollbar" data-i18n-placeholder="view.agent_profiles.placeholder_nachricht_an_diesen_agenten_ei"></textarea>
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border)]/40">
                        <div className="flex items-center gap-1 sm:gap-1.5">
                          <button type="button" id="agent-tab-attach-btn" data-legacy-click="document.getElementById('agent-tab-file-input').click()" className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer shadow-2xs" title="Datei anhängen (PDF, TXT, CSV, MD, Bild, Code)" data-i18n-title="view.agent_profiles.title_datei_anhaengen_pdf_txt_csv_md_bild">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
                          </button>
                          <button type="button" id="agent-tab-screen-capture-btn" data-legacy-click="captureScreenForAgentChat()" className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer shadow-2xs" title="Bildschirm- / Browser-Foto aufnehmen (Vision / Screenshot)" data-i18n-title="view.agent_profiles.title_bildschirm_browser_foto_aufnehmen_vi">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-camera w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="camera"><path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z" /><circle cx="12" cy="13" r="3" /></svg>
                          </button>
                          <button type="button" id="agent-tab-mic-btn" data-legacy-click="toggleAgentTabDictation()" className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer shadow-2xs" title="Spracheingabe / Diktat starten (Mikrofon)" data-i18n-title="view.agent_profiles.title_spracheingabe_diktat_starten_mikrofo">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg>
                          </button>
                          <button type="button" id="agent-tab-sureprompts-btn" data-legacy-click="openSurePromptsModal('agent-tab')" className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer shadow-2xs" title="Archon Prompt Studio (1.079 Vorlagen: Enterprise &amp; Fabric SOP)" data-i18n-title="view.agent_profiles.title_archon_prompt_studio_1_079_vorlagen">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
                          </button>
                          <button type="button" id="agent-tab-optimize-btn" data-legacy-click="optimizeMasterChatPrompt('agent-tab')" className="p-1.5 rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] bg-[var(--card)] transition shrink-0 cursor-pointer shadow-2xs" title="KI-Optimizer: Rohtext in professionellen 5-Felder-Prompt transformieren" data-i18n-title="view.agent_profiles.title_ki_optimizer_rohtext_in_professionel">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                          </button>
                        </div>
                        <button type="button" id="agent-tab-send-btn" data-legacy-click="sendAgentTabChatMessage()" className="px-4 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-xs" title="Nachricht senden (Enter)" data-i18n-title="view.agent_profiles.title_nachricht_senden_enter">
                          <span data-i18n="view.agent_profiles.senden">Senden</span>
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
                        </button>
                      </div>
                    </div>
                    <div id="agent-tab-chat-footer" className="mt-1.5 flex items-center justify-between text-[11px] font-mono px-1 text-[var(--muted-foreground)]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[var(--foreground)] text-[10px] uppercase tracking-wide" data-i18n="view.agent_profiles.provider">Provider:</span>
                        <div className="inline-flex items-center gap-1">
                          <select id="agent-tab-provider-select" data-legacy-change="onAgentTabProviderChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded px-1.5 py-0.5 text-[11px] text-[var(--foreground)] font-mono cursor-pointer focus:outline-none shadow-2xs">
                            <option value="openrouter" selected data-i18n="view.agent_profiles.openrouter">OpenRouter</option>
                            <option value="google" data-i18n="view.agent_profiles.google_ai_gemini">Google AI (Gemini)</option>
                            <option value="omniroute" data-i18n="view.agent_profiles.omniroute">OmniRoute</option>
                            <option value="groq" data-i18n="view.agent_profiles.groq">Groq</option>
                            <option value="openai" data-i18n="view.agent_profiles.openai">OpenAI</option>
                            <option value="nvidia" data-i18n="view.agent_profiles.nvidia_nim">NVIDIA NIM</option>
                          </select>
                          <button type="button" data-legacy-click="openPriceCatalogForAgentTab()" className="p-0.5 rounded bg-[var(--secondary)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-[var(--border)] cursor-pointer transition shrink-0 flex items-center justify-center shadow-2xs" title="Preise &amp; Modell-Katalog öffnen" data-i18n-title="view.agent_profiles.title_preise_modell_katalog_oeffnen">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-3.5 h-3.5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
                          </button>
                        </div>
                        <span className="font-semibold text-[var(--foreground)] text-[10px] uppercase tracking-wide ml-1" data-i18n="view.agent_profiles.modell">Modell:</span>
                        <div className="inline-flex items-center gap-1">
                          <select id="agent-tab-model-select" data-legacy-change="onAgentTabModelChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded px-1.5 py-0.5 text-[11px] text-[var(--foreground)] font-mono cursor-pointer focus:outline-none shadow-2xs max-w-[200px] truncate"><option value="deepseek/deepseek-v4-flash-0731">deepseek/deepseek-v4-flash-0731 (Aktuell)</option><option value="anthropic/claude-3.5-sonnet">anthropic/claude-3.5-sonnet</option><option value="anthropic/claude-3.7-sonnet">anthropic/claude-3.7-sonnet</option><option value="bytedance/seedream-4.5">bytedance/seedream-4.5</option><option value="deepseek/deepseek-chat">deepseek/deepseek-chat</option><option value="google/gemini-2.5-flash-image">google/gemini-2.5-flash-image</option><option value="google/gemini-3-pro-image">google/gemini-3-pro-image</option><option value="google/gemini-3.1-flash-image">google/gemini-3.1-flash-image</option><option value="google/gemini-3.1-flash-lite-image">google/gemini-3.1-flash-lite-image</option><option value="meta-llama/llama-3.3-70b-instruct">meta-llama/llama-3.3-70b-instruct</option><option value="openai/gpt-4o">openai/gpt-4o</option><option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option><option value="openai/gpt-image-2">openai/gpt-image-2</option><option value="openai/gpt-image-2.5-sunburst">openai/gpt-image-2.5-sunburst</option><option value="__CUSTOM__">+ Eigenes Modell manuell eingeben...</option></select>
                        </div>
                        <span id="agent-tab-model-cost" className="text-[9.5px] text-amber-500 font-mono font-bold ml-1.5 bg-amber-500/10 px-1.5 py-0.5 rounded hidden"></span>
                        <button type="button" id="agent-tab-refresh-prices-btn" data-legacy-click="refreshAgentTabPrices(this)" className="p-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-emerald-500 transition cursor-pointer shrink-0 ml-0.5" title="Tokenpreise jetzt live aktualisieren" data-i18n-title="view.agent_profiles.title_tokenpreise_jetzt_live_aktualisieren">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-cw w-3 h-3" data-lucide-rendered="rotate-cw"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg>
                        </button>
                      </div>
                        <span className="text-[var(--border)]">|</span>
                        <div className="flex items-center gap-1">
                          <span className="font-semibold text-[var(--foreground)] text-[10px] uppercase tracking-wide" data-i18n="view.agent_profiles.reasoning">🧠 Reasoning:</span>
                          <select id="agent-tab-reasoning-select" data-legacy-change="onAgentTabReasoningChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded px-1.5 py-0.5 text-[11px] text-[var(--foreground)] font-mono cursor-pointer focus:outline-none shadow-2xs" title="Denkzeit &amp; Reasoning-Budget steuern" data-i18n-title="view.agent_profiles.title_denkzeit_reasoning_budget_steuern">
                            <option value="off" data-i18n="view.agent_profiles.aus_0_tok_2">Aus (0 Tok)</option>
                            <option value="minimal" data-i18n="view.agent_profiles.minimal_1k_2">Minimal (~1k)</option>
                            <option value="low" data-i18n="view.agent_profiles.niedrig_2k_2">Niedrig (~2k)</option>
                            <option value="medium" selected data-i18n="view.agent_profiles.mittel_4k_2">Mittel (~4k)</option>
                            <option value="high" data-i18n="view.agent_profiles.hoch_8k_2">Hoch (~8k)</option>
                            <option value="max" data-i18n="view.agent_profiles.maximal_16k_2">Maximal (~16k)</option>
                          </select>
                        </div>
                        <span className="text-[var(--border)]">|</span>
                        <div className="flex items-center gap-1" title="SOUL.md Experten-Tiefe umschalten (Standard ~3k Zeichen | Pro ~6.8k Zeichen inkl. Skill-Blaupausen | Full-SOUL ~17k Zeichen inkl. 59-Agenten-Verzeichnis)" data-i18n-title="view.agent_profiles.title_soul_md_experten_tiefe_umschalten_st">
                          <span className="font-semibold text-[var(--foreground)] text-[10px] uppercase tracking-wide" data-i18n="view.agent_profiles.soul_2">🧬 SOUL:</span>
                          <div id="agent-tab-soul-mode-switch" className="flex items-center rounded border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10px] font-mono select-none shadow-2xs">
                            <button type="button" id="agent-chat-soul-btn-compact" data-legacy-click="switchGlobalOrAgentSoulMode('compact', false)" className="px-2 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer" data-i18n="view.agent_profiles.standard_3k">⚡ Standard (~3k)</button>
                            <button type="button" id="agent-chat-soul-btn-pro" data-legacy-click="switchGlobalOrAgentSoulMode('pro', false)" className="px-2 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer" data-i18n="view.agent_profiles.pro_6_8k">🎯 Pro (~6.8k)</button>
                            <button type="button" id="agent-chat-soul-btn-full" data-legacy-click="switchGlobalOrAgentSoulMode('full', false)" className="px-2 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer" data-i18n="view.agent_profiles.full_soul">🔥 Full-SOUL</button>
                          </div>
                        </div>
                        <span className="text-[var(--border)]">|</span>
                        <div id="agent-tab-mode-flat-switch" data-legacy-click="toggleAgentTabModeSwitch()" className="flex items-center rounded border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10px] font-mono select-none cursor-pointer transition-all shadow-2xs" title="Zwischen Direkt-Dialog und Mission umschalten" data-i18n-title="view.agent_profiles.title_zwischen_direkt_dialog_und_mission_u">
                          <span id="agent-tab-flat-direct" className="px-2 py-0.5 rounded font-bold transition-all bg-[var(--card)] text-[var(--foreground)] shadow-2xs cursor-pointer" data-i18n="view.agent_profiles.direkt">Direkt</span>
                          <span id="agent-tab-flat-mission" className="px-2 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer" data-i18n="view.agent_profiles.mission">Mission</span>
                        </div>
                      </div>
                      <div id="agent-tab-status-indicator" className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]" data-i18n="view.agent_profiles.online">Online</span>
                        <span id="agent-tab-chat-status" className="text-[10px]">Bereit</span>
                      </div>
                    </div>
                  </div>
                </div>
              <div id="agent-pane-botscreen" className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden relative hidden">
                <style>
                  #agent-pane-botscreen.botscreen-fullscreen-mode &#123;
                    position: fixed !important;
                    inset: 0 !important;
                    width: 100vw !important;
                    height: 100vh !important;
                    max-width: 100vw !important;
                    max-height: 100vh !important;
                    z-index: 9999 !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    border-radius: 0 !important;
                    background-color: #09090b !important;
                  &#125;
                  #agent-pane-botscreen.botscreen-fullscreen-mode .prof-panel-card &#123;
                    border-radius: 0 !important;
                    border: 0 !important;
                    padding: 0 !important;
                    height: 100vh !important;
                    max-height: 100vh !important;
                  &#125;
                  #agent-pane-botscreen.botscreen-fullscreen-mode #cadre-botscreen-topbar &#123;
                    padding-left: 1rem !important;
                    border-radius: 0 !important;
                    border-left: 0 !important;
                    border-right: 0 !important;
                    border-top: 0 !important;
                    background: #18181b !important;
                  &#125;
                  #agent-pane-botscreen.botscreen-fullscreen-mode #cadre-botscreen-viewport-wrap &#123;
                    border-radius: 0 !important;
                    margin: 0 !important;
                    border: 0 !important;
                  &#125;
                  #agent-pane-botscreen.botscreen-fullscreen-mode #cadre-botscreen-control-bar &#123;
                    position: fixed !important;
                    bottom: 1.5rem !important;
                    left: 50% !important;
                    transform: translateX(-50%) !important;
                    width: 92% !important;
                    max-width: 58rem !important;
                    z-index: 10000 !important;
                    background: rgba(9, 9, 11, 0.90) !important;
                    backdrop-filter: blur(16px) !important;
                    -webkit-backdrop-filter: blur(16px) !important;
                    border: 1px solid rgba(255, 255, 255, 0.18) !important;
                    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.8) !important;
                    border-radius: 1.25rem !important;
                  &#125;
                </style>
                <div className="prof-panel-card p-3 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
                  <div id="cadre-botscreen-topbar" className="p-2.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-between gap-3 shrink-0 text-xs pl-28 sm:pl-32 transition-all">
                    <div className="flex-1 flex items-center gap-2 bg-[var(--background)] px-3 py-1.5 rounded-lg border border-[var(--border)] shadow-2xs">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-globe w-4 h-4 text-sky-500 shrink-0" data-lucide-rendered="globe"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg>
                      <input type="text" id="cadre-botscreen-url" placeholder="Webadresse eingeben (z. B. https://stepstone.de oder https://linkedin.com)..." value="https://karriere.portal.internal" className="flex-1 bg-transparent text-xs text-[var(--foreground)] font-mono outline-none placeholder:text-[var(--muted-foreground)]" data-legacy-keydown="if(event.key==='Enter') navigateCadreBotScreen()" data-i18n-placeholder="view.agent_profiles.placeholder_webadresse_eingeben_z_b_https" />
                      <button type="button" data-legacy-click="navigateCadreBotScreen()" className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-mono font-bold text-[11px] transition cursor-pointer flex items-center gap-1">
                        <span data-i18n="view.agent_profiles.oeffnen">Öffnen</span> <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-right w-3 h-3" data-lucide-rendered="arrow-right"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" id="btn-cadre-botscreen-a11y" data-legacy-click="toggleCadreBotScreenA11y()" className="px-2 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-mono text-[11px] flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="a11y Observation Pruning: Filtert 80-90% DOM-Müll heraus und spart Tokens" data-i18n-title="view.agent_profiles.title_a11y_observation_pruning_filtert_80">
                        <span id="dot-botscreen-a11y" className="w-2 h-2 rounded-full bg-emerald-500"></span>
                        <span className="font-bold">a11y Pruning</span>
                        <span id="badge-botscreen-a11y" className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/30 text-emerald-300 font-bold">-85%</span>
                      </button>
                      <span id="botscreen-display-status" data-i18n="view.agent_profiles.botscreen_display_nicht_verbunden" className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-zinc-500/15 text-zinc-500 dark:text-zinc-300 font-bold border border-zinc-500/30 flex items-center gap-1.5">Display: nicht verbunden</span>
                      <button type="button" data-legacy-click="refreshCadreBotScreen()" className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--background)] text-[var(--foreground)] transition cursor-pointer" title="Bildschirm neu laden" data-i18n-title="view.agent_profiles.title_bildschirm_neu_laden">
                        <i data-lucide="rotate-right" className="w-3.5 h-3.5 text-zinc-400"></i>
                      </button>
                      <button type="button" id="btn-cadre-botscreen-fullscreen" data-legacy-click="toggleCadreBotScreenFullscreen()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Vollbildmodus aktivieren/deaktivieren (Esc zum Beenden)" data-i18n-title="view.agent_profiles.title_vollbildmodus_aktivieren_deaktiviere">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="icon-botscreen-fullscreen" className="lucide lucide-maximize-2 w-3.5 h-3.5 text-sky-500" data-lucide-rendered="maximize-2"><path d="M15 3h6v6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /><path d="M9 21H3v-6" /></svg>
                        <span id="label-botscreen-fullscreen" className="hidden sm:inline" data-i18n="view.agent_profiles.vollbild">Vollbild</span>
                      </button>
                    </div>
                  </div>
                  <div id="cadre-botscreen-viewport-wrap" className="flex-1 min-h-0 bg-black rounded-xl border border-zinc-800 overflow-hidden relative flex flex-col my-2">
                    <div className="w-full h-full flex flex-col bg-zinc-950 overflow-hidden relative">
                      <div id="botscreen-simulation-notice" data-i18n="view.agent_profiles.botscreen_simulierte_ansicht" className="px-3 py-1.5 text-[10px] font-mono font-bold bg-amber-100 text-amber-900 border-b border-amber-300">SIMULIERTE ANSICHT — keine Live-Daten. Status wird erst nach bestätigter API-Antwort angezeigt.</div>
                      <div className="h-7 bg-zinc-900 border-b border-zinc-800 px-3 flex items-center justify-between text-[10.5px] text-zinc-400 select-none shrink-0 font-mono">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                          <span id="cadre-botscreen-title" data-i18n="view.agent_profiles.botscreen_kein_live_zustand" className="ml-2 text-zinc-300 truncate">Kein Live-Zustand bestätigt</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span id="cadre-botscreen-mode-pill" data-i18n="view.agent_profiles.botscreen_modus_nicht_verbunden" className="text-[9.5px] px-1.5 py-0.2 rounded bg-zinc-700/40 text-zinc-300 font-bold">Modus: nicht verbunden</span>
                        </div>
                      </div>
                      <div className="flex-1 relative overflow-auto bg-slate-100 dark:bg-zinc-900 p-6 flex flex-col items-center justify-center cursor-default select-none" id="cadre-botscreen-canvas">
                        <div id="botscreen-agent-cursor" className="absolute z-30 pointer-events-none transition-all duration-300 ease-out hidden" style={{ left: '50%', top: '50%' }}>
                          <div className="relative flex items-center">
                            <svg className="w-7 h-7 text-purple-400 drop-shadow-[0_2px_10px_rgba(168,85,247,0.85)] filter" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M4 0l16 12-7 2-4 9-2-1 3-8-6-2v-12z" />
                            </svg>
                            <span id="botscreen-cursor-ripple" className="hidden absolute -top-2 -left-2 w-9 h-9 rounded-full bg-purple-500/50 animate-ping"></span>
                            <span id="botscreen-cursor-badge" className="ml-1.5 px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-purple-600 text-white shadow-lg border border-purple-400/40 whitespace-nowrap" data-i18n="view.agent_profiles.default">🤖 Default</span>
                          </div>
                        </div>
                        <div className="w-full max-w-lg p-6 rounded-2xl bg-white text-zinc-900 shadow-2xl border border-zinc-200 space-y-4 font-sans pointer-events-auto">
                          <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-md">
                                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-briefcase w-4 h-4" data-lucide-rendered="briefcase"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /><rect width={20} height={14} x="2" y="6" rx="2" /></svg>
                              </div>
                              <div>
                                <h4 className="font-bold text-sm text-zinc-900 leading-tight">Bewerbungs- &amp; Karriereportal</h4>
                                <span id="botscreen-session-user" data-i18n="view.agent_profiles.botscreen_keine_live_sitzung" className="text-[11px] text-zinc-500">Keine Live-Sitzung bestätigt</span>
                              </div>
                            </div>
                            <span id="botscreen-session-state" data-i18n="view.agent_profiles.botscreen_nicht_verbunden" className="px-2 py-0.5 rounded text-[10px] bg-zinc-100 text-zinc-600 font-bold font-mono">Nicht verbunden</span>
                          </div>
                          <div className="space-y-2 text-xs">
                            <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 flex items-center justify-between">
                              <span id="botscreen-applications" data-i18n="view.agent_profiles.botscreen_keine_live_daten" className="font-medium text-zinc-700">Keine Live-Daten</span>
                              <span id="botscreen-applications-unchecked" className="font-mono font-bold text-zinc-500">–</span>
                            </div>
                            <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 flex items-center justify-between">
                              <span className="font-medium text-zinc-700">Initiativ-Bewerbungen &amp; Matchmaking</span>
                              <span id="botscreen-matchmaking-state" data-i18n="view.agent_profiles.botscreen_keine_daten" className="font-mono font-bold text-zinc-500">Keine Daten</span>
                            </div>
                          </div>
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2 font-mono">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-alert w-4 h-4 text-amber-600 shrink-0" data-lucide-rendered="shield-alert"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>
                            <span>Logge dich hier ein. Sobald du fertig bist, autorisiere unten den Agenten und gib ihm den Arbeitsauftrag.</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div id="cadre-botscreen-control-bar" className="p-2.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] flex flex-col gap-2 shrink-0 transition-all">
                    <div id="cadre-botscreen-pbd-banner" className="hidden p-2 rounded-lg bg-rose-950/60 border border-rose-500/50 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-rose-200">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                        <span className="font-bold" data-i18n="view.agent_profiles.pbd_aufnahme_aktiv">🔴 PbD-Aufnahme aktiv:</span>
                        <span id="pbd-banner-status" className="text-zinc-300" data-i18n="view.agent_profiles.bediene_den_bildschirm_aktionen_werden_gel">Bediene den Bildschirm. Aktionen werden gelernt.</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input type="text" id="pbd-step-commentary" placeholder="Sprach-/Absichts-Kommentar anheften..." className="w-64 px-2 py-1 rounded bg-black/70 border border-rose-500/40 text-xs text-white placeholder:text-zinc-500 outline-none" data-legacy-keydown="if(event.key==='Enter') addPbDCommentary()" data-i18n-placeholder="view.agent_profiles.placeholder_sprach_absichts_kommentar_anhe" />
                        <button type="button" data-legacy-click="addPbDCommentary()" className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer" data-i18n="view.agent_profiles.kommentieren">Kommentieren</button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono">
                      <div className="flex items-center gap-2 flex-wrap">
                        <button type="button" id="btn-cadre-botscreen-auth" data-legacy-click="toggleBotScreenAgentAuthorization()" className="px-3.5 py-1.5 rounded-lg font-bold text-xs font-mono flex items-center gap-2 transition cursor-pointer shadow-xs bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700">
                          <span id="cadre-botscreen-auth-dot" className="w-2 h-2 rounded-full bg-zinc-500"></span>
                          <span id="cadre-botscreen-auth-label" data-i18n="view.agent_profiles.dein_zugriff_agent_wartet">👤 Dein Zugriff (Agent wartet)</span>
                        </button>
                        <button type="button" id="btn-cadre-botscreen-record" data-legacy-click="toggleBotScreenPbDRecording()" className="px-3 py-1.5 rounded-lg border border-purple-500/50 bg-purple-950/40 hover:bg-purple-900/60 text-purple-200 font-mono font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs" title="Programming by Demonstration: Zeige dem Agenten den Ablauf durch Vormachen, damit er ihn als Skill lernt" data-i18n-title="view.agent_profiles.title_programming_by_demonstration_zeige_d">
                          <span id="dot-botscreen-record" className="w-2 h-2 rounded-full bg-rose-500"></span>
                          <span id="label-botscreen-record">Vormachen &amp; Aufnehmen</span>
                          <span id="badge-botscreen-record-count" className="hidden px-1.5 py-0.2 rounded bg-rose-600 text-white text-[9.5px]">0 Steps</span>
                        </button>
                        <button type="button" id="btn-cadre-botscreen-abort" data-legacy-click="emergencyAbortBotScreen()" className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer" title="Notfall-Abbruch: Stoppt alle Aktionen und entzieht dem Agenten sofort die Kontrolle" data-i18n-title="view.agent_profiles.title_notfall_abbruch_stoppt_alle_aktionen">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-octagon-alert w-3.5 h-3.5" data-lucide-rendered="octagon-alert"><path d="M12 16h.01" /><path d="M12 8v4" /><path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" /></svg>
                          <span data-i18n="view.agent_profiles.notfall_stopp">Notfall-Stopp</span>
                        </button>
                        <button type="button" data-legacy-click="testCadreAgentCursor()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-mono text-[10.5px] flex items-center gap-1 transition cursor-pointer" title="Mauszeiger-Demonstration starten" data-i18n-title="view.agent_profiles.title_mauszeiger_demonstration_starten">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mouse-pointer w-3 h-3 text-purple-400" data-lucide-rendered="mouse-pointer"><path d="M12.586 12.586 19 19" /><path d="M3.688 3.037a.497.497 0 0 0-.651.651l6.5 15.999a.501.501 0 0 0 .947-.062l1.569-6.083a2 2 0 0 1 1.448-1.479l6.124-1.579a.5.5 0 0 0 .063-.947z" /></svg>
                          <span data-i18n="view.agent_profiles.zeiger_demo">Zeiger-Demo</span>
                        </button>
                      </div>
                      <span className="text-[10px] text-[var(--muted-foreground)] hidden md:inline" data-i18n="view.agent_profiles.berechtigte_steuerer_robert_default_micha">Berechtigte Steuerer: Robert, default, Micha</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input type="text" id="cadre-botscreen-prompt" placeholder="Weise den Agenten an... (z. B. 'Prüfe alle 12 Bewerbungen, filtere nach Senior Coder und fasse sie zusammen')" className="flex-1 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] font-sans placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500" data-legacy-keydown="if(event.key==='Enter') sendCadreBotScreenInstruction()" data-i18n-placeholder="view.agent_profiles.placeholder_weise_den_agenten_an_z_b_pruef" />
                      <button type="button" data-legacy-click="sendCadreBotScreenInstruction()" id="btn-cadre-botscreen-send" className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
                        <span data-i18n="view.agent_profiles.instruieren">Instruieren</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div id="agent-pane-soul" className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0 gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dna w-4 h-4 text-purple-500 shrink-0" data-lucide-rendered="dna"><path d="m10 16 1.5 1.5" /><path d="m14 8-1.5-1.5" /><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993" /><path d="m16.5 10.5 1 1" /><path d="m17 6-2.891-2.891" /><path d="M2 15c6.667-6 13.333 0 20-6" /><path d="m20 9 .891.891" /><path d="M3.109 14.109 4 15" /><path d="m6.5 12.5 1 1" /><path d="m7 18 2.891 2.891" /><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993" /></svg>
                      <span className="text-xs font-mono font-bold text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.soul_md_direktiven_system_prompt">SOUL.md Direktiven &amp; System-Prompt</span>
                      <code id="prof-soul-path-label" className="text-[10px] font-mono text-[var(--muted-foreground)] px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)] truncate">~/.hermes/profiles/custom_agent_1796364836712/SOUL.md</code>
                      <span id="prof-soul-char-badge" className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 shrink-0">~2.200 Zeichen</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <div className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10.5px] font-mono select-none shadow-2xs" title="Zwischen Standard (~3.100 Zeichen), Pro (~6.800 Zeichen inkl. SKILL.md-Volltexten &amp; Tool-Matrix) und Full-SOUL (~17.200 Zeichen inkl. 59-Agenten-Verzeichnis) wechseln" data-i18n-title="view.agent_profiles.title_zwischen_standard_3_100_zeichen_pro">
                        <button type="button" id="prof-soul-mode-btn-compact" data-legacy-click="switchGlobalOrAgentSoulMode('compact', true)" className="px-2.5 py-0.5 rounded-md font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer" data-i18n="view.agent_profiles.standard_3k">⚡ Standard (~3k)</button>
                        <button type="button" id="prof-soul-mode-btn-pro" data-legacy-click="switchGlobalOrAgentSoulMode('pro', true)" className="px-2.5 py-0.5 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer" data-i18n="view.agent_profiles.pro_skills_6_8k">🎯 Pro / Skills+ (~6.8k)</button>
                        <button type="button" id="prof-soul-mode-btn-full" data-legacy-click="switchGlobalOrAgentSoulMode('full', true)" className="px-2.5 py-0.5 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer" data-i18n="view.agent_profiles.full_soul_17k">🔥 Full-SOUL (~17k)</button>
                      </div>
                      <span id="prof-soul-save-status" className="text-[10px] font-mono text-[var(--muted-foreground)]">Standard / Neu</span>
                      <button type="button" data-legacy-click="copyInlineSoulMarkdown(this)" className="px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] flex items-center gap-1.5" title="SOUL.md in Zwischenablage kopieren" data-i18n-title="view.agent_profiles.title_soul_md_in_zwischenablage_kopieren">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                        <span data-i18n="view.agent_profiles.kopieren">Kopieren</span>
                      </button>
                      <button type="button" data-legacy-click="loadInlineSoulMarkdown()" className="px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]" title="Neu aus Datei laden" data-i18n="view.agent_profiles.neu_laden" data-i18n-title="view.agent_profiles.title_neu_aus_datei_laden">↺ Neu laden</button>
                      <button type="button" data-legacy-click="saveInlineSoulMarkdown()" className="px-3.5 py-1 rounded-lg text-xs font-mono font-bold transition cursor-pointer shadow-xs bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950" data-i18n="view.agent_profiles.soul_md_separat_speichern">💾 SOUL.md separat speichern</button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 my-2 relative group">
                    <textarea id="prof-soul-inline-editor" className="w-full h-full bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 pr-12 text-xs text-[var(--foreground)] font-mono leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar shadow-inner" placeholder="Lade SOUL.md Direktiven..." data-i18n-placeholder="view.agent_profiles.placeholder_lade_soul_md_direktiven"></textarea>
                    <button type="button" data-legacy-click="copyInlineSoulMarkdown(this)" className="absolute top-2.5 right-3 p-1.5 rounded-lg bg-[var(--card)]/90 hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shadow-xs transition opacity-70 group-hover:opacity-100 flex items-center gap-1 text-[11px] font-mono cursor-pointer z-10" title="Text dieses Feldes kopieren" data-i18n-title="view.agent_profiles.title_text_dieses_feldes_kopieren">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                    </button>
                  </div>
                  <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] flex items-center justify-between shrink-0 pt-1">
                    <span data-i18n="view.agent_profiles.definiert_die_identitaet_fach_instruktione">Definiert die Identität, Fach-Instruktionen, Denkweise und System-SOPs dieses Agenten.</span>
                    <span className="text-[10px]" data-i18n="view.agent_profiles.wird_auch_automatisch_beim_globalen_speich">Wird auch automatisch beim globalen Speichern gesichert.</span>
                  </div>
                </div>
              </div>
              <div id="agent-pane-personalakte" className="hidden flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clipboard-list w-4 h-4 text-[#EF233C] shrink-0" data-lucide-rendered="clipboard-list"><rect width={8} height={4} x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" /></svg>
                      <span className="text-xs font-mono font-bold text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.digitale_personalakte_obsidian_vault">Digitale Personalakte (Obsidian Vault)</span>
                      <code id="pa-inline-path" className="text-[10px] font-mono text-[var(--muted-foreground)] px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)] truncate">00_HR_Agenten/Personalakten/agent.md</code>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center p-0.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)]">
                        <button type="button" id="btn-pa-inline-dossier" data-legacy-click="toggleInlinePersonalakteView('dossier')" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] shadow-2xs cursor-pointer" data-i18n="view.agent_profiles.dossier">Dossier</button>
                        <button type="button" id="btn-pa-inline-raw" data-legacy-click="toggleInlinePersonalakteView('raw')" className="px-2 py-0.5 rounded text-[10px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] bg-transparent cursor-pointer" data-i18n="view.agent_profiles.markdown">Markdown</button>
                      </div>
                      <span id="pa-inline-save-status" className="text-[10px] font-mono text-[var(--muted-foreground)]">Synchronisiert</span>
                      <button type="button" data-legacy-click="copyInlinePersonalakteMarkdown(this)" className="px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] flex items-center gap-1.5" title="Personalakte kopieren" data-i18n-title="view.agent_profiles.title_personalakte_kopieren">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                        <span data-i18n="view.agent_profiles.kopieren">Kopieren</span>
                      </button>
                      <button type="button" data-legacy-click="saveInlinePersonalakteMarkdown()" className="px-3.5 py-1 rounded-lg text-xs font-mono font-bold transition cursor-pointer shadow-xs bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950" data-i18n="view.agent_profiles.personalakte_speichern">💾 Personalakte speichern</button>
                    </div>
                  </div>
                  <div id="pa-inline-dossier-view" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar my-2 space-y-3 pr-1">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                        <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.persoenlicher_name">Persönlicher Name</span>
                        <div id="pa-inline-person-name" className="text-xs font-bold text-[var(--foreground)]">Alexander Richter</div>
                      </div>
                      <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                        <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.stellenbeschreibung">Stellenbeschreibung</span>
                        <div id="pa-inline-role-name" className="text-xs font-bold text-[var(--foreground)]">Executive Decision Architect</div>
                      </div>
                      <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                        <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.direkter_supervisor_lead">Direkter Supervisor / Lead</span>
                        <div id="pa-inline-supervisor" className="text-xs font-bold text-[var(--foreground)]">[[Alex Rivera (Owner / CEO)]]</div>
                      </div>
                    </div>
                    <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-1 shadow-2xs">
                      <div className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-target w-4 h-4 text-[#EF233C]" data-lucide-rendered="target"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg>
                        <h4 className="font-bold text-xs uppercase tracking-wide text-[var(--foreground)]" data-i18n="view.agent_profiles.kernauftrag_taetigkeitsfeld">Kernauftrag &amp; Tätigkeitsfeld</h4>
                      </div>
                      <p id="pa-inline-desc" className="text-xs text-[var(--muted-foreground)] leading-relaxed" data-i18n="view.agent_profiles.trifft_hochkomplexe_strategische_unternehm">Trifft hochkomplexe strategische Unternehmensentscheidungen, führt Risiko- und Trade-Off-Analysen durch und strukturiert Entscheidungsvorlagen für die Geschäftsführung.</p>
                    </div>
                    <div id="pa-sop-callout" className="pa-sop-box p-3.5 rounded-xl shadow-xs space-y-1.5" style={{ backgroundColor: '#ffffff', border: '2px solid #EF233C', color: '#000000' }}>
                      <div className="flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-circle w-4 h-4 shrink-0" style={{ color: '#EF233C', stroke: '#EF233C' }} data-lucide-rendered="alert-circle"><circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" /></svg>
                        <h4 className="font-bold text-xs uppercase tracking-wide" style={{ color: '#000000' }} data-i18n="view.agent_profiles.operative_leitlinie_sop">Operative Leitlinie (SOP)</h4>
                      </div>
                      <p id="pa-inline-sop" className="text-xs leading-relaxed font-semibold" style={{ color: '#000000' }} data-i18n="view.agent_profiles.arbeitet_eigenstaendig_faktenbasiert_und_e">Arbeitet eigenständig, faktenbasiert und ergebnisorientiert. Trifft keine vagen Annahmen, liefert konkrete Handlungsempfehlungen und dokumentiert alle wesentlichen Entscheidungen im Obsidian-Vault.</p>
                    </div>
                    <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3 shadow-2xs">
                      <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                        <div className="flex items-center gap-2">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-award w-4 h-4 text-amber-500" data-lucide-rendered="award"><path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" /><circle cx="12" cy="8" r="6" /></svg>
                          <h4 className="font-bold text-xs uppercase tracking-wide text-[var(--foreground)]" data-i18n="view.agent_profiles.agent_scorecard_leistungsmetriken">Agent-Scorecard &amp; Leistungsmetriken</h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <span id="pa-scorecard-status" className="px-2 py-0.5 rounded text-[9.5px] font-mono bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 font-bold">Live Telemetrie</span>
                          <button type="button" data-legacy-click="refreshAgentScorecard()" className="p-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" title="Scorecard aktualisieren" data-i18n-title="view.agent_profiles.title_scorecard_aktualisieren">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.erfolgsquote">Erfolgsquote</span>
                            <span className="text-emerald-500">🎯</span>
                          </span>
                          <div id="pa-kpi-success" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">--%</div>
                          <span id="pa-kpi-success-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">0 Reviews</span>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.token_effizienz">Token-Effizienz</span>
                            <span className="text-blue-500">🪙</span>
                          </span>
                          <div id="pa-kpi-tokens" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">--k</div>
                          <span id="pa-kpi-tokens-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">$0.00 / Task</span>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.durchlaufzeit">Durchlaufzeit</span>
                            <span className="text-purple-500">⏱️</span>
                          </span>
                          <div id="pa-kpi-speed" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">--m</div>
                          <span id="pa-kpi-speed-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate" data-i18n="view.agent_profiles.start_bis_done">Ø Start-bis-Done</span>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.feedback">Feedback</span>
                            <span className="text-amber-500">👍</span>
                          </span>
                          <div id="pa-kpi-feedback" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">--%</div>
                          <span id="pa-kpi-feedback-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate">0 Ratings</span>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.autonomie">Autonomie</span>
                            <span className="text-indigo-500">🤖</span>
                          </span>
                          <div id="pa-kpi-autonomy" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">--%</div>
                          <span id="pa-kpi-autonomy-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate" data-i18n="view.agent_profiles.first_pass_rate">First-Pass Rate</span>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between shadow-2xs">
                          <span className="text-[9px] font-mono uppercase text-[var(--muted-foreground)] font-bold flex items-center justify-between">
                            <span data-i18n="view.agent_profiles.erkenntnisse">Erkenntnisse</span>
                            <span className="text-yellow-500">💡</span>
                          </span>
                          <div id="pa-kpi-learnings" className="text-sm font-black font-mono text-[var(--foreground)] mt-1">0</div>
                          <span id="pa-kpi-learnings-sub" className="text-[9px] font-mono text-[var(--muted-foreground)] truncate" data-i18n="view.agent_profiles.learnings">Learnings</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5 shadow-2xs">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-[var(--muted-foreground)] uppercase">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-kanban w-3.5 h-3.5 text-blue-500" data-lucide-rendered="folder-kanban"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" /><path d="M8 10v4" /><path d="M12 10v2" /><path d="M16 10v6" /></svg>
                            <span data-i18n="view.agent_profiles.beteiligte_projekte_obsidian_sphaeren">Beteiligte Projekte (Obsidian Sphären)</span>
                          </div>
                          <div id="pa-scorecard-projects" className="flex flex-wrap gap-1 text-[10px] font-mono min-h-[24px]">
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5 shadow-2xs">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-[var(--muted-foreground)] uppercase">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle-2 w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="check-circle-2"><circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" /></svg>
                            <span data-i18n="view.agent_profiles.letzte_meilensteine_kanban">Letzte Meilensteine (Kanban)</span>
                          </div>
                          <div id="pa-scorecard-milestones" className="space-y-1 text-[10px] font-mono min-h-[24px]">
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user-check w-4 h-4 text-indigo-500" data-lucide-rendered="user-check"><path d="m16 11 2 2 4-4" /><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>
                          <h4 className="font-bold text-xs uppercase tracking-wide text-[var(--foreground)]" data-i18n="view.agent_profiles.operator_beurteilung_arbeitsanweisungen">Operator-Beurteilung &amp; Arbeitsanweisungen</h4>
                        </div>
                        <button type="button" data-legacy-click="saveOperatorNotes()" className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer shadow-2xs flex items-center gap-1">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
                          <span data-i18n="view.agent_profiles.beurteilung_sichern">Beurteilung sichern</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-[var(--muted-foreground)] leading-relaxed" data-i18n="view.agent_profiles.manuelle_beurteilung_staerken_schwaechen_u">Manuelle Beurteilung, Stärken, Schwächen und operative Leitplanken für diesen Agenten. Wird persistent gespeichert und in die Obsidian-Personalakte synchronisiert.</p>
                      <textarea id="pa-operator-notes" rows={3} className="w-full p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] focus:ring-1 focus:ring-indigo-500 focus:outline-none custom-scrollbar leading-relaxed" placeholder="z.B. Sehr präzise bei Code-Analysen. Bei Architekturfragen stets Rücksprache mit Robert halten..." data-i18n-placeholder="view.agent_profiles.placeholder_z_b_sehr_praezise_bei_code_ana"></textarea>
                    </div>
                    <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
                        <div className="flex items-center gap-2">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-check-2 w-4 h-4 text-emerald-500" data-lucide-rendered="file-check-2"><path d="M10.5 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v6" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="m14 20 2 2 4-4" /></svg>
                          <h4 className="font-bold text-xs uppercase tracking-wide text-[var(--foreground)]" data-i18n="view.agent_profiles.dokumentierte_personalakte_einsatzhistorie">Dokumentierte Personalakte &amp; Einsatzhistorie (Obsidian)</h4>
                        </div>
                        <span id="pa-inline-sync-badge" className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">Synchronisiert</span>
                      </div>
                      <div id="pa-inline-rendered-markdown" className="select-text text-xs leading-relaxed max-w-none prose dark:prose-invert">
                      </div>
                    </div>
                  </div>
                  <div id="pa-inline-raw-view" className="hidden flex-1 min-h-0 my-2 relative group">
                    <textarea id="pa-inline-raw-markdown" className="w-full h-full bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 pr-12 text-xs text-[var(--foreground)] font-mono leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar shadow-inner" placeholder="Lade Obsidian Personalakte..." data-i18n-placeholder="view.agent_profiles.placeholder_lade_obsidian_personalakte"></textarea>
                    <button type="button" data-legacy-click="copyInlinePersonalakteMarkdown(this)" className="absolute top-2.5 right-3 p-1.5 rounded-lg bg-[var(--card)]/90 hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shadow-xs transition opacity-70 group-hover:opacity-100 flex items-center gap-1 text-[11px] font-mono cursor-pointer z-10" title="Text dieses Feldes kopieren" data-i18n-title="view.agent_profiles.title_text_dieses_feldes_kopieren">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                    </button>
                  </div>
                  <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] flex items-center justify-between shrink-0 pt-1">
                    <span data-i18n="view.agent_profiles.synchronisiert_mit_dem_lokalen_obsidian_hr">Synchronisiert mit dem lokalen Obsidian HR-Vault (`./obsidian_vault\00_HR_Agenten\Personalakten\`).</span>
                    <span className="text-[10px]" data-i18n="view.agent_profiles.zwei_wege_sync_aktiv">Zwei-Wege-Sync aktiv</span>
                  </div>
                </div>
              </div>
              <div id="agent-pane-operations" className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0">
                    <div className="flex items-center gap-2">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-kanban w-4 h-4 text-indigo-500" data-lucide-rendered="kanban"><path d="M5 3v14" /><path d="M12 3v8" /><path d="M19 3v18" /></svg>
                      <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="view.agent_profiles.operations_task_disposition">Operations &amp; Task-Disposition</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" data-legacy-click="openNewTaskModal('todo', currentSelectedProfileId)" className="px-3 py-1 rounded-lg text-xs font-mono font-semibold transition cursor-pointer shadow-xs bg-[var(--primary)] hover:opacity-90 text-[var(--primary-foreground)] flex items-center gap-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
                        <span data-i18n="view.agent_profiles.aufgabe_zuweisen">+ Aufgabe zuweisen</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 my-2 shrink-0">
                    <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.disposition_status">Disposition Status</span>
                      <div id="operations-pane-status" className="text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Bereit im Agenten-Netzwerk</div>
                    </div>
                    <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.orchestrierung">Orchestrierung</span>
                      <div className="text-xs font-bold text-[var(--foreground)]" data-i18n="view.agent_profiles.hermes_core_task_engine">Hermes Core Task Engine</div>
                    </div>
                    <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-0.5 shadow-2xs">
                      <span className="text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.netzwerk_anbindung">Netzwerk-Anbindung</span>
                      <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400" data-i18n="view.agent_profiles.archon_mesh_online">Archon Mesh / Online</div>
                    </div>
                  </div>
                  <div className="prof-box-card p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] flex-1 min-h-0 flex flex-col justify-between space-y-1.5 shadow-xs">
                    <div className="flex items-center justify-between pb-1 border-b border-[var(--border)] shrink-0">
                      <h4 className="text-xs font-bold font-mono uppercase text-[var(--foreground)]" data-i18n="view.agent_profiles.zugewiesene_aufgaben_workflows">Zugewiesene Aufgaben &amp; Workflows</h4>
                      <span id="operations-tasks-count" className="text-xs font-mono text-[var(--muted-foreground)]">0 aktive Tasks</span>
                    </div>
                    <div id="operations-assigned-tasks-list" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 bg-[var(--background)] border border-[var(--border)] rounded-lg space-y-2 shadow-2xs"><div className="p-3 text-center text-xs text-[var(--muted-foreground)] font-mono">Keine aktiven Aufgaben zugewiesen. Klicke auf '+ Aufgabe zuweisen', um einen Task im Operations Center zu starten.</div></div>
                  </div>
                  <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] pt-1 shrink-0" data-i18n="view.agent_profiles.ermoeglicht_die_kontinuierliche_zuordnung">Ermöglicht die kontinuierliche Zuordnung von autonomen Teilaufgaben an den Agenten über das Operations Control Center.</div>
                </div>
              </div>
              <div id="agent-pane-marketplace" className="hidden flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                <div className="prof-panel-card p-3 pt-12 flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[var(--card)] border-0 rounded-2xl shadow-xs">
                  <div className="space-y-2 flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
                      <div className="grid grid-cols-2 gap-1 w-full p-1 rounded-xl bg-[var(--secondary)] border border-[var(--border)] shadow-xs">
                        <button type="button" id="tab-market-talent" data-legacy-click="switchMarketplaceTab('talent')" className="py-1 px-2 rounded-lg text-xs font-bold font-mono transition text-center cursor-pointer shadow-xs bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]" data-i18n="view.agent_profiles.talent_marktplatz_rollen_vorlagen">Talent-Marktplatz (Rollen &amp; Vorlagen)</button>
                        <button type="button" id="tab-market-skill" data-legacy-click="switchMarketplaceTab('skill')" className="py-1 px-2 rounded-lg text-xs font-medium font-mono transition text-center cursor-pointer bg-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent" data-i18n="view.agent_profiles.skill_marktplatz_module_mcp">Skill-Marktplatz (Module &amp; MCP)</button>
                      </div>
                    </div>
                    <div id="market-tab-content-talent" className="space-y-2 flex-1 min-h-0 flex flex-col overflow-hidden">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.katalog_quelle">Katalog-Quelle</label>
                          <select id="market-source-select" data-legacy-change="onMarketplaceSourceSelectChange()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                            <option value="fabric" selected data-i18n="view.agent_profiles.daniel_miessler_fabric_255_patterns">Daniel Miessler Fabric (255 Patterns)</option>
                            <option value="crewai" data-i18n="view.agent_profiles.crewai_business_roles_51_rollen">CrewAI Business Roles (51 Rollen)</option>
                            <option value="personas" data-i18n="view.agent_profiles.professional_persona_hub_2_090_experten">Professional Persona Hub (2.090+ Experten)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.vorlage_suchen_filtern">Vorlage suchen &amp; filtern</label>
                          <div className="relative">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2 top-2 text-black dark:text-white pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                            <input type="text" id="market-search-input" data-legacy-input="toggleClearBtn('market-search-input'); onMarketplaceSearchInput()" placeholder="Vorlagen durchsuchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-6 pr-6 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none font-medium shadow-2xs" data-i18n-placeholder="view.agent_profiles.placeholder_vorlagen_durchsuchen" />
                            <button id="market-search-input-clear" data-legacy-click="clearSearchInput('market-search-input', () =&gt; loadMarketplaceTemplates())" className="hidden absolute right-1.5 top-1.5 text-black dark:text-white hover:opacity-75 text-[10px] font-bold cursor-pointer" title="Suche zurücksetzen" data-i18n-title="view.agent_profiles.title_suche_zuruecksetzen">✕</button>
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.ausgewaehlte_vorlage">Ausgewählte Vorlage</label>
                        <select id="market-template-select" data-legacy-change="onMarketplaceTemplateSelectChange()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                        </select>
                      </div>
                      <div className="space-y-0.5 flex-1 min-h-0 flex flex-col">
                        <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold shrink-0" data-i18n="view.agent_profiles.vorlagen_vorschau">Vorlagen-Vorschau</label>
                        <textarea id="market-template-preview" readOnly className="w-full flex-1 min-h-[90px] bg-[var(--background)] border border-[var(--border)] rounded-xl p-2.5 text-[11px] text-[var(--foreground)] font-mono leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar cursor-default shadow-2xs" placeholder="Wähle eine Vorlage zur Vorschau..." data-i18n-placeholder="view.agent_profiles.placeholder_waehle_eine_vorlage_zur_vorsch"></textarea>
                      </div>
                      <div className="pt-1 shrink-0">
                        <button data-legacy-click="recruitSelectedMarketplaceTemplate()" className="w-full py-2 px-3 rounded-xl hover:bg-[var(--secondary)] font-bold text-xs font-mono transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs bg-[var(--card)] text-[var(--foreground)] border border-zinc-900 dark:border-zinc-100">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="view.agent_profiles.vorlage_in_diesen_agenten_importieren">⚡ Vorlage in diesen Agenten importieren</span>
                        </button>
                      </div>
                    </div>
                    <div id="market-tab-content-skill" className="hidden space-y-2 flex-1 min-h-0 flex flex-col overflow-hidden">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.skill_quelle">Skill-Quelle</label>
                          <select id="skill-market-source-select" data-legacy-change="onSkillMarketSourceSelectChange()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                            <option value="hermes_skills" selected data-i18n="view.agent_profiles.hermes_skills_hermes_skills">Hermes Skills (~/.hermes/skills)</option>
                            <option value="gemini_skills" data-i18n="view.agent_profiles.gemini_skills_sh_catalog_420_skills">Gemini &amp; Skills.sh Catalog (420+ Skills)</option>
                            <option value="science_plugins" data-i18n="view.agent_profiles.science_mcp_plugins_41_skills">Science &amp; MCP Plugins (41 Skills)</option>
                            <option value="deutsch_fachskills" data-i18n="view.agent_profiles.deutsche_fach_skills_74_module">Deutsche Fach-Skills (74 Module)</option>
                            <option value="realestate_skills" data-i18n="view.agent_profiles.german_real_estate_law_pack">German Real Estate &amp; Law Pack</option>
                            <option value="mcp_tools" data-i18n="view.agent_profiles.model_context_protocol_mcp_registry">Model Context Protocol MCP Registry</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.skill_suchen_filtern">Skill suchen &amp; filtern</label>
                          <div className="relative">
                            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2 top-2 text-black dark:text-white pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                            <input type="text" id="skill-market-search-input" data-legacy-input="toggleClearBtn('skill-market-search-input'); onSkillMarketSearchInput()" placeholder="Skills durchsuchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-6 pr-6 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none font-medium shadow-2xs" data-i18n-placeholder="view.agent_profiles.placeholder_skills_durchsuchen" />
                            <button id="skill-market-search-input-clear" data-legacy-click="clearSearchInput('skill-market-search-input', () =&gt; loadSkillMarketplaceItems())" className="hidden absolute right-1.5 top-1.5 text-black dark:text-white hover:opacity-75 text-[10px] font-bold cursor-pointer" title="Suche zurücksetzen" data-i18n-title="view.agent_profiles.title_suche_zuruecksetzen">✕</button>
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.skill_auswaehlen">Skill auswählen</label>
                        <select id="skill-market-item-select" data-legacy-change="onSkillMarketItemSelectChange()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                        </select>
                      </div>
                      <div className="space-y-0.5 flex-1 min-h-0 flex flex-col">
                        <label className="block text-[10px] font-mono uppercase text-[var(--foreground)] font-bold shrink-0" data-i18n="view.agent_profiles.skill_spezifikation">Skill-Spezifikation</label>
                        <textarea id="skill-market-preview" readOnly className="w-full flex-1 min-h-[90px] bg-[var(--background)] border border-[var(--border)] rounded-xl p-2.5 text-[11px] text-[var(--foreground)] font-mono leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar cursor-default shadow-2xs" placeholder="Wähle einen Skill zur Vorschau..." data-i18n-placeholder="view.agent_profiles.placeholder_waehle_einen_skill_zur_vorscha"></textarea>
                      </div>
                      <div className="pt-1 shrink-0">
                        <button data-legacy-click="assignSelectedMarketplaceSkillToProfile()" className="w-full py-2 px-3 rounded-xl hover:bg-[var(--secondary)] font-bold text-xs font-mono transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs bg-[var(--card)] text-[var(--foreground)] border border-zinc-900 dark:border-zinc-100">
                          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-globe w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="globe"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg> <span data-i18n="view.agent_profiles.skill_diesem_agenten_zuweisen">⚡ Skill diesem Agenten zuweisen</span>
                        </button>
                      </div>
                    </div>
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
