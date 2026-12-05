// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function AddressesAnsprechpartnerSubView() {
  return (
    <>
<div id="view-addresses" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="addresses-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 id="addresses-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-i18n="view.addresses.kontakte_crm_adressstamm" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Bericht — CRM Missionskontrolle</h2>
          <button type="button" data-legacy-click="openContextHelp('crm')" title="Hilfe zu Adressen &amp; CRM" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-i18n-title="view.addresses.title_hilfe_zu_adressen_crm" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="erp-addr-tenant-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 shrink-0" data-i18n="view.addresses.mandant_archon_systems">Mandant: archon-systems</span>
          <span id="erp-addr-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">5 von 5 Adressen</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1 shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span>SQLite Engine (WAL)</span>
          </span>
        </div>
        <p id="addresses-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1" data-i18n="view.addresses.vollstaendige_kontakt_crm_tabelle_high_per">Netzwerk-Analytics, Rollen- &amp; Status-Verteilung, Antwort-Raten &amp; Handlungsbedarfe</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="crm-tab-btn-kontakte" data-legacy-click="crmStudio.switchSubTab('kontakte')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" style={{ opacity: '0.75' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/overview.png" alt="Kontakte" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="view.addresses.kontakte">Kontakte</span>
      </button>
      <button type="button" id="crm-tab-btn-kunden" data-legacy-click="crmStudio.switchSubTab('kunden')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" style={{ opacity: '0.75' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/organisation.png" alt="Kunden" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="view.addresses.kunden">Kunden</span>
      </button>
      <button type="button" id="crm-tab-btn-lieferanten" data-legacy-click="crmStudio.switchSubTab('lieferanten')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" style={{ opacity: '0.75' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/marketplace.png" alt="Lieferanten" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="view.addresses.lieferanten">Lieferanten</span>
      </button>
      <button type="button" id="crm-tab-btn-nachrichten" data-legacy-click="crmStudio.switchSubTab('nachrichten')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" style={{ opacity: '0.75' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/chat.png" alt="Nachrichten" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="drawer.messages">Nachrichten</span>
      </button>
      <button type="button" id="crm-tab-btn-kalender" data-legacy-click="crmStudio.switchSubTab('kalender')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" style={{ opacity: '0.75' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/operations.png" alt="Kalender" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="view.addresses.kalender">Kalender</span>
      </button>
      <button type="button" id="crm-tab-btn-bericht" data-legacy-click="crmStudio.switchSubTab('bericht')" className="crm-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[58px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 active-cadre-tab" style={{ opacity: '1' }}>
        <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5 active-tile">
          <img src="/static/img/cadre_icons/berichte.png" alt="Bericht" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="crm-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-red-600 font-bold" data-i18n="view.addresses.bericht">Bericht</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full flex flex-col p-2 gap-2 overflow-hidden">
  <div id="crm-view-kontakte" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 shadow-xs hidden">
    <div className="flex items-center justify-between gap-2.5 flex-wrap shrink-0 pb-2 border-b border-[var(--border)]">
      <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
        <span id="crm-kontakte-hits-badge" className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-[var(--foreground)] text-xs font-mono font-bold shrink-0">
          2331 Treffer
        </span>
        <div className="relative min-w-[220px] max-w-sm flex-1">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">
            🔍
          </span>
          <input type="text" id="crm-search-input" data-legacy-input="crmStudio.onSearchInput(this.value)" placeholder="Suchbegriff oder filter..." className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500" data-i18n-placeholder="view.addresses.placeholder_suchbegriff_oder_filter" />
        </div>
        <select id="crm-filter-status" data-legacy-change="crmStudio.onStatusChange(this.value)" className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs font-medium text-[var(--foreground)] focus:outline-none cursor-pointer shrink-0">
          <option value="all" data-i18n="view.addresses.status_alle">Status (Alle)</option>
        </select>
        <select id="crm-filter-region" data-legacy-change="crmStudio.onRegionChange(this.value)" className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs font-medium text-[var(--foreground)] focus:outline-none cursor-pointer shrink-0">
          <option value="all" data-i18n="view.addresses.alle_regionen">Alle Regionen</option>
        </select>
        <button type="button" data-legacy-click="crmStudio.resetFilters()" className="p-1.5 rounded-xl bg-[var(--secondary)] hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 text-xs transition cursor-pointer" title="Filter zurücksetzen" data-i18n-title="view.addresses.title_filter_zuruecksetzen">
          🔄
        </button>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" data-legacy-click="crmStudio.createNewContact()" className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs">
          <span>+</span>
          <span data-i18n="view.addresses.neuer_kontakt">Neuer Kontakt</span>
        </button>
      </div>
    </div>
    <div className="flex-1 min-h-0 overflow-auto border border-[var(--border)] rounded-xl">
      <table className="w-full border-collapse text-left">
        <thead className="bg-slate-50 dark:bg-slate-900/80 sticky top-0 z-10 border-b border-[var(--border)] text-[11px] font-bold text-slate-500 uppercase tracking-wider select-none">
          <tr>
            <th className="p-2.5 w-8 text-center"><input type="checkbox" className="rounded border-slate-300" /></th>
            <th className="p-2.5 whitespace-nowrap text-emerald-600 dark:text-emerald-400">T <span data-i18n="view.addresses.th_name">NAME</span> ↑</th>
            <th className="p-2.5 whitespace-nowrap">T <span data-i18n="view.addresses.th_company">UNTERNEHMEN</span></th>
            <th className="p-2.5 whitespace-nowrap">T <span data-i18n="view.addresses.th_role">ROLLE / POSITION</span></th>
            <th className="p-2.5 w-10 text-center" data-i18n="view.addresses.foto">FOTO</th>
            <th className="p-2.5 whitespace-nowrap text-center" data-i18n="view.addresses.bewertung"># BEWERTUNG</th>
            <th className="p-2.5 whitespace-nowrap" data-i18n="view.addresses.status">≡ STATUS</th>
            <th className="p-2.5 whitespace-nowrap text-center" data-i18n="view.addresses.nachrichten">&#123;&#125; NACHRICHTEN</th>
            <th className="p-2.5 whitespace-nowrap" data-i18n="view.addresses.vernetzt">📅 VERNETZT</th>
            <th className="p-2.5 whitespace-nowrap">T <span data-i18n="view.addresses.th_next_step">NÄCHSTER SCHRITT</span></th>
            <th className="p-2.5 whitespace-nowrap text-right" data-i18n="view.addresses.aktionen">AKTIONEN</th>
          </tr>
        </thead>
        <tbody id="crm-kontakte-table-body" className="divide-y divide-[var(--border)] bg-[var(--card)]"><tr><td colSpan={11} className="text-center py-6 text-xs font-mono text-red-500">Fehler beim Laden der Kontakte: HTTP 401</td></tr></tbody>
      </table>
    </div>
    <div className="flex items-center justify-between gap-3 pt-2 shrink-0 border-t border-[var(--border)]">
      <div className="flex items-center gap-2 text-xs font-mono text-[var(--muted-foreground)]">
        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
        <span data-i18n="view.addresses.sqlite_wal_engine_direkter_db_zugriff">SQLite WAL Engine · Direkter DB-Zugriff</span>
      </div>
      <div id="crm-kontakte-pagination"></div>
    </div>
  </div>
  <div id="crm-view-kunden" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 shadow-xs hidden">
    <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-between text-xs font-mono text-sky-700 dark:text-sky-300 shrink-0">
      <span className="font-bold" data-i18n="view.addresses.kundenstamm_debitoren_10000_aktive_auftrag">Kundenstamm (Debitoren 10000+): Aktive Auftraggeber, Zahlungsziele &amp; Rechnungsbelege</span>
      <span data-i18n="view.addresses.gobd_datev_synchron">GoBD &amp; DATEV synchron</span>
    </div>
  </div>
  <div id="crm-view-lieferanten" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 shadow-xs hidden">
    <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs font-mono text-amber-700 dark:text-amber-300 shrink-0">
      <span className="font-bold" data-i18n="view.addresses.lieferantenstamm_kreditoren_70000_externe">Lieferantenstamm (Kreditoren 70000+): Externe Partner, SaaS-Tools &amp; Aufwandskonten</span>
      <span data-i18n="view.addresses.eingangsrechnungs_workflow">Eingangsrechnungs-Workflow</span>
    </div>
  </div>
  <div id="crm-view-nachrichten" className="flex-1 min-h-0 w-full flex flex-col gap-2.5 overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-xs hidden">
    <div className="flex flex-col gap-2.5 shrink-0 pb-3 border-b border-[var(--border)]">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[260px]">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-slate-400">🔍</span>
          <input type="text" data-legacy-input="crmStudio.onMsgSearchInput(this.value)" placeholder="Nachrichten durchsuchen (Name, Text...)" className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] focus:outline-none" data-i18n-placeholder="view.addresses.placeholder_nachrichten_durchsuchen_name_t" />
        </div>
        <select className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs font-medium text-[var(--foreground)]">
          <option value="newest" data-i18n="view.addresses.neueste_zuerst">Neueste zuerst</option>
          <option value="oldest" data-i18n="view.addresses.aelteste_zuerst">Älteste zuerst</option>
        </select>
        <div className="flex items-center bg-[var(--secondary)] p-0.5 rounded-xl border border-[var(--border)] text-xs font-semibold">
          <button type="button" id="crm-msg-dir-all" data-legacy-click="crmStudio.setMsgDirectionFilter('all')" className="crm-msg-dir-pill px-3 py-1 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 transition">
            <span data-i18n="view.addresses.alle">Alle (</span><span id="crm-msg-cnt-all">2229</span>)
          </button>
          <button type="button" id="crm-msg-dir-received" data-legacy-click="crmStudio.setMsgDirectionFilter('received')" className="crm-msg-dir-pill px-3 py-1 rounded-lg text-[var(--foreground)] transition">
            <span data-i18n="view.addresses.erhalten">📥 Erhalten (</span><span id="crm-msg-cnt-inbound">492</span>)
          </button>
          <button type="button" id="crm-msg-dir-sent" data-legacy-click="crmStudio.setMsgDirectionFilter('sent')" className="crm-msg-dir-pill px-3 py-1 rounded-lg text-[var(--foreground)] transition">
            <span data-i18n="view.addresses.gesendet">📤 Gesendet (</span><span id="crm-msg-cnt-outbound">1737</span>)
          </button>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        <button type="button" id="crm-msg-ch-all" data-legacy-click="crmStudio.setMsgChannelFilter('all')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-bold bg-indigo-600 text-white border border-indigo-600 transition" data-i18n="view.addresses.alle_2229">Alle (2229)</button>
        <button type="button" id="crm-msg-ch-linkedin" data-legacy-click="crmStudio.setMsgChannelFilter('linkedin')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:border-indigo-400 transition">
          <span data-i18n="view.addresses.linkedin">🔗 LinkedIn (</span><span id="crm-msg-cnt-linkedin">2220</span>)
        </button>
        <button type="button" id="crm-msg-ch-email" data-legacy-click="crmStudio.setMsgChannelFilter('email')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:border-indigo-400 transition">
          <span data-i18n="view.addresses.e_mail">✉️ E-Mail (</span><span id="crm-msg-cnt-email">3</span>)
        </button>
        <button type="button" id="crm-msg-ch-meeting" data-legacy-click="crmStudio.setMsgChannelFilter('meeting')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:border-indigo-400 transition">
          <span data-i18n="view.addresses.treffen">👥 Treffen (</span><span id="crm-msg-cnt-meeting">3</span>)
        </button>
        <button type="button" id="crm-msg-ch-audio" data-legacy-click="crmStudio.setMsgChannelFilter('audio')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:border-indigo-400 transition">
          <span data-i18n="view.addresses.audio_diktat">🎙️ Audio-Diktat (</span><span id="crm-msg-cnt-audio">0</span>)
        </button>
        <button type="button" id="crm-msg-ch-note" data-legacy-click="crmStudio.setMsgChannelFilter('note')" className="crm-msg-channel-pill px-3 py-1 rounded-full font-medium bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:border-indigo-400 transition">
          <span data-i18n="view.addresses.notiz">📝 Notiz (</span><span id="crm-msg-cnt-note">3</span>)
        </button>
      </div>
    </div>
    <div id="crm-messages-feed" className="flex-1 min-h-0 overflow-y-auto pr-1"><div className="p-6 text-center text-xs font-mono text-red-500">Fehler beim Laden: HTTP 401</div></div>
  </div>
  <div id="crm-view-kalender" className="flex-1 min-h-0 w-full flex flex-col gap-3 overflow-hidden bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 shadow-xs hidden">
    <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0">
      <div className="text-xs font-bold text-[var(--foreground)] flex items-center gap-2">
        <span>📅</span>
        <span data-i18n="view.addresses.terminuebersicht_google_kalender_sync_fris">Terminübersicht, Google-Kalender Sync &amp; Fristen</span>
      </div>
      <button type="button" data-legacy-click="crmStudio.loadCalendar()" className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-xs font-mono hover:bg-slate-200 dark:hover:bg-slate-700 transition" data-i18n="view.addresses.aktualisieren">Aktualisieren</button>
    </div>
    <div id="crm-calendar-container" className="flex-1 min-h-0 overflow-y-auto"><div className="p-6 text-center text-xs font-mono text-red-500">Fehler beim Laden des Kalenders: HTTP 401</div></div>
  </div>
  <div id="crm-view-bericht" className="flex-1 min-h-0 w-full overflow-y-auto p-1">
    <div id="crm-bericht-container" className="space-y-4"><div className="p-6 text-center text-xs font-mono text-red-500">Fehler beim Laden des Berichts: HTTP 401</div></div>
  </div>
  <div id="crm-contact-drawer" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) crmStudio.closeContactDrawer()" className="hidden fixed inset-0 flex items-stretch justify-center px-4 md:px-8 font-sans overflow-hidden py-0 cursor-pointer archon-z-backdrop archon-modal-shade" aria-hidden="true" aria-labelledby="crm-drawer-title">
    <div data-legacy-click="event.stopPropagation()" className="w-full max-w-[1350px] h-screen max-h-screen border-x flex flex-col overflow-hidden shadow-2xl relative bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 cursor-default">
      <div className="h-20 px-6 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0 max-w-[310px] shrink-0">
          <div id="crm-drawer-avatar-wrap" className="w-12 h-12 rounded-full overflow-hidden border-2 border-emerald-500/40 shadow-sm shrink-0 flex items-center justify-center bg-emerald-500/10 text-emerald-600 font-bold font-mono text-base">
            <img id="crm-drawer-avatar-img" src="" alt="Avatar" className="w-full h-full object-cover hidden" data-legacy-error="this.classList.add('hidden')" />
            <span id="crm-drawer-initials">??</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 id="crm-drawer-title" className="text-base font-black tracking-tight text-zinc-900 dark:text-zinc-100 truncate" data-i18n="view.addresses.kontaktname">Kontaktname</h2>
              <a id="crm-drawer-google-search" href="#" target="_blank" rel="noopener noreferrer" className="p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition" title="Auf Google suchen" data-i18n-title="view.addresses.title_auf_google_suchen">
                🔍
              </a>
            </div>
            <p id="crm-drawer-id" className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
              ID: -
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto overflow-y-hidden py-0.5 shrink-0 custom-scrollbar h-full">
          <button type="button" id="cd-tabbtn-uebersicht" data-legacy-click="crmStudio.switchDrawerTab('uebersicht')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Übersicht" data-i18n-title="view.addresses.title_uebersicht" style={{ opacity: '0.75' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
              <img src="/static/img/cadre_icons/contact_uebersicht.png" alt="Übersicht" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="drawer.overview">Übersicht</span>
          </button>
          <button type="button" id="cd-tabbtn-nachrichten" data-legacy-click="crmStudio.switchDrawerTab('nachrichten')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Nachrichten" data-i18n-title="view.addresses.title_nachrichten" style={{ opacity: '0.75' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
              <img src="/static/img/cadre_icons/contact_nachrichten.png" alt="Nachrichten" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="drawer.messages">Nachrichten</span>
          </button>
          <button type="button" id="cd-tabbtn-kaufmaennisch" data-legacy-click="crmStudio.switchDrawerTab('kaufmaennisch')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Kaufmännisch" data-i18n-title="view.addresses.title_kaufmaennisch" style={{ opacity: '0.75' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
              <img src="/static/img/cadre_icons/contact_kaufmaennisch.png" alt="Kaufmännisch" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="drawer.commercial">Kaufmännisch</span>
          </button>
          <button type="button" id="cd-tabbtn-vorgaenge" data-legacy-click="crmStudio.switchDrawerTab('vorgaenge')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Belege &amp; Vorgänge" data-i18n-title="view.addresses.title_belege_vorgaenge" style={{ opacity: '0.75' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
              <img src="/static/img/cadre_icons/contact_vorgaenge.png" alt="Belege &amp; Vorgänge" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-[var(--muted-foreground)] font-medium" data-i18n="drawer.receipts_ops">Belege &amp; Vorgänge</span>
          </button>
          <button type="button" id="cd-tabbtn-ansprechpartner" data-legacy-click="crmStudio.switchDrawerTab('ansprechpartner')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150 active-cadre-tab" title="Ansprechpartner" data-i18n-title="view.addresses.title_ansprechpartner" style={{ opacity: '1' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5 active-tile">
              <img src="/static/img/cadre_icons/contact_ansprechpartner.png" alt="Ansprechpartner" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none text-red-600 font-bold" data-i18n="drawer.contacts">Ansprechpartner</span>
          </button>
          <button type="button" id="cd-tabbtn-dsgvo" data-legacy-click="crmStudio.switchDrawerTab('dsgvo')" className="cd-header-tile flex flex-col items-center justify-between min-w-[54px] sm:min-w-[62px] h-[72px] py-1 px-1 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="DSGVO" data-i18n-title="view.addresses.title_dsgvo" style={{ opacity: '0.75' }}>
            <div className="tile-icon-wrap w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center mb-0.5">
              <img src="/static/img/cadre_icons/contact_dsgvo.png" alt="DSGVO" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
            </div>
            <span className="cd-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="drawer.gdpr">DSGVO</span>
          </button>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" data-legacy-click="crmStudio.closeContactDrawer()" className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700 transition cursor-pointer text-xl font-bold leading-none shadow-xs border border-zinc-200 dark:border-zinc-700" title="Schließen (Esc oder Klick außerhalb)" data-i18n-title="view.addresses.title_schliessen_esc_oder_klick_ausserhalb">
            ✕
          </button>
        </div>
      </div>
      <div id="crm-drawer-loading" className="flex-1 p-12 flex flex-col items-center justify-center text-xs font-mono text-slate-400 gap-2">
        <span className="animate-spin text-2xl">⏳</span>
        <span data-i18n="view.addresses.lade_kontaktdaten_nachrichtenverlauf">Lade Kontaktdaten &amp; Nachrichtenverlauf...</span>
      </div>
      <div id="cd-view-uebersicht" className="cd-subview flex-1 min-h-0 flex flex-row gap-6 p-6 overflow-hidden hidden" style={{ display: 'none', flexDirection: 'row', height: '100%', minHeight: '0px' }}>
        <div className="w-1/2 h-full min-h-0 min-w-0 overflow-y-auto pr-3 space-y-4" style={{ flex: '0 0 50%', maxWidth: '50%', width: '50%', height: '100%', minHeight: '0' }}>
          <div className="grid grid-cols-12 gap-4 items-start pb-1">
            <div className="col-span-8 space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.name">Name *</label>
                <input type="text" id="cd-name" placeholder="Vorname Nachname" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.unternehmen">Unternehmen</label>
                <input type="text" id="cd-unternehmen" placeholder="Firma GmbH" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.rolle_position">Rolle / Position</label>
                <input type="text" id="cd-rolle" placeholder="Position / Rolle" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" data-i18n-placeholder="view.addresses.placeholder_position_rolle" />
              </div>
            </div>
            <div className="col-span-4 flex flex-col items-center justify-start pt-1 space-y-2">
              <div className="w-[145px] h-[145px] rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 overflow-hidden flex flex-col items-center justify-center relative shadow-xs text-center p-2">
                <img id="cd-box-avatar-img" src="" alt="Profilfoto" className="w-full h-full object-cover hidden" data-legacy-error="this.classList.add('hidden')" />
                <div id="cd-box-avatar-placeholder" className="flex flex-col items-center justify-center text-zinc-400 gap-1 select-none">
                  <span className="text-2xl">🖼️</span>
                  <span className="text-[11px] font-mono leading-tight" data-i18n="view.addresses.kein_foto">Kein Foto</span>
                  <span className="text-[9px] font-mono text-emerald-600 dark:text-emerald-400" data-i18n="view.addresses.strg_v_zum_einfuegen">Strg+V zum Einfügen</span>
                </div>
              </div>
              <div id="crm-drawer-stars" className="flex items-center gap-1 py-1" data-rating="0"></div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.e_mail_adresse">E-Mail-Adresse</label>
              <input type="email" id="cd-email" placeholder="name@firma.de" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300" data-i18n="view.addresses.linkedin_profil_url">LinkedIn Profil URL</label>
                <a id="cd-linkedin-open-link" href="#" target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer">
                  <span>🔗</span><span data-i18n="view.addresses.oeffnen">Öffnen</span>
                </a>
              </div>
              <input type="url" id="cd-linkedin" placeholder="https://www.linkedin.com/in/..." className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.telefon_1_hauptnummer">Telefon 1 (Hauptnummer)</label>
              <input type="tel" id="cd-tel1" placeholder="+49 30 123456" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.region">Region</label>
              <input type="text" id="cd-region" placeholder="DACH / Berlin" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.telefon_2_zweitnummer">Telefon 2 (Zweitnummer)</label>
              <input type="tel" id="cd-tel2" placeholder="+49 170 123456" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300" data-i18n="view.addresses.webseite">Webseite</label>
                <a id="cd-webseite-open-link" href="#" target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer">
                  <span>🔗</span><span data-i18n="view.addresses.oeffnen">Öffnen</span>
                </a>
              </div>
              <input type="url" id="cd-webseite" placeholder="https://www.firma.de" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.status_pipeline_phase">Status (Pipeline-Phase)</label>
              <select id="cd-status" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition font-semibold">
                <option value="Vernetzt" data-i18n="view.addresses.vernetzt_2">🟡 Vernetzt</option>
                <option value="Erstnachricht" data-i18n="view.addresses.erstnachricht">Erstnachricht</option>
                <option value="Im Dialog" data-i18n="view.addresses.im_dialog">Im Dialog</option>
                <option value="Regelmäßiger Kontakt" data-i18n="view.addresses.regelmaessiger_kontakt">Regelmäßiger Kontakt</option>
                <option value="Interview" data-i18n="view.addresses.interview_vereinbart">Interview vereinbart</option>
                <option value="Parkposition" data-i18n="view.addresses.parkposition">Parkposition</option>
                <option value="Kunde" data-i18n="view.addresses.kunde_debitor">Kunde (Debitor)</option>
                <option value="Lieferant" data-i18n="view.addresses.lieferant_kreditor">Lieferant (Kreditor)</option>
                <option value="Kein_Interesse" data-i18n="view.addresses.kein_interesse">Kein Interesse</option>
                <option value="Irrelevant" data-i18n="view.addresses.irrelevant">Irrelevant</option>
                <option value="Gesperrt_1Jahr" data-i18n="view.addresses.gesperrt_1_jahr">Gesperrt (1 Jahr)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.rollen_zuordnung_mission_control">Rollen-Zuordnung (Mission Control)</label>
              <select id="cd-rollen-zuordnung" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition font-semibold">
                <option value="" data-i18n="view.addresses.automatisch_erkennen">(Automatisch erkennen)</option>
                <option value="Executive Search" data-i18n="view.addresses.executive_search">Executive Search</option>
                <option value="Recruiter / Headhunter" data-i18n="view.addresses.recruiter_headhunter">Recruiter / Headhunter</option>
                <option value="GF / Inhaber / CEO" data-i18n="view.addresses.gf_inhaber_ceo">GF / Inhaber / CEO</option>
                <option value="Entscheider / Führung" data-i18n="view.addresses.entscheider_fuehrung">Entscheider / Führung</option>
                <option value="Private Equity / Investor" data-i18n="view.addresses.private_equity_investor">Private Equity / Investor</option>
                <option value="Finance / CFO" data-i18n="view.addresses.finance_cfo">Finance / CFO</option>
                <option value="HR / Personal" data-i18n="view.addresses.hr_personal">HR / Personal</option>
                <option value="Consulting / Beratung" data-i18n="view.addresses.consulting_beratung">Consulting / Beratung</option>
                <option value="Quality / GMP" data-i18n="view.addresses.quality_gmp">Quality / GMP</option>
                <option value="Healthcare / Pharma" data-i18n="view.addresses.healthcare_pharma">Healthcare / Pharma</option>
                <option value="Interim / Freelance" data-i18n="view.addresses.interim_freelance">Interim / Freelance</option>
                <option value="Sonstige" data-i18n="view.addresses.sonstige">Sonstige</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.naechster_schritt">Nächster Schritt</label>
            <input type="text" id="cd-naechster-schritt" placeholder="zB Erstnachricht auf LinkedIn senden" className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" data-i18n-placeholder="view.addresses.placeholder_zb_erstnachricht_auf_linkedin" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.vernetzt_seit">Vernetzt seit</label>
              <input type="date" id="cd-vernetzt-am" className="w-full px-3 py-2 border rounded-lg text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition" />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.zurueckgezogen">Zurückgezogen</label>
              <input type="date" id="cd-zurueckgezogen" className="w-full px-3 py-2 border rounded-lg text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition" />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.naechster_termin">Nächster Termin</label>
              <input type="text" id="cd-naechster-termin" placeholder="tt.mm.jjjj --:--" className="w-full px-3 py-2 border rounded-lg text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition" data-i18n-placeholder="view.addresses.placeholder_tt_mm_jjjj" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.adresse_mehrzeilig">Adresse (Mehrzeilig)</label>
              <textarea id="cd-adresse" rows={3} placeholder="Musterstraße 123, 10115 Berlin, Deutschland" className="w-full p-2.5 border rounded-lg text-xs font-mono leading-relaxed bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition"></textarea>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.notizen_kommentar">Notizen &amp; Kommentar</label>
              <textarea id="cd-kommentar" rows={3} placeholder="Wichtige Notizen oder Gesprächsprotokoll..." className="w-full p-2.5 border rounded-lg text-xs font-mono leading-relaxed bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition" data-i18n-placeholder="view.addresses.placeholder_wichtige_notizen_oder_gespraec"></textarea>
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.tags_schlagwoerter">Tags / Schlagwörter</label>
            <div id="cd-tags-container" className="p-2 border rounded-lg transition min-h-[42px] flex flex-wrap items-center gap-1.5 bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus-within:border-emerald-500">
              <input type="text" id="cd-new-tag-input" placeholder="+ Tag..." className="flex-1 min-w-[120px] bg-transparent border-none outline-none text-xs font-mono py-1 px-1" data-legacy-keydown="if(event.key==='Enter'||event.key===','){event.preventDefault();crmStudio.addTagFromInput();}" data-i18n-placeholder="view.addresses.placeholder_tag" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.linkedin_ueberschrift">LinkedIn-Überschrift</label>
            <input type="text" id="cd-linkedin-header" placeholder="Consultant &amp; Co-Lead Private Equity..." className="w-full px-3 py-2 border rounded-lg text-sm bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 outline-none transition" />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.addresses.linkedin_info_mehrzeilig">LinkedIn Info (Mehrzeilig)</label>
            <textarea id="cd-linkedin-info" rows={4} placeholder="Aus LinkedIn kopierter Profiltext..." className="w-full p-2.5 border rounded-lg text-xs font-mono leading-relaxed bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 outline-none transition" data-i18n-placeholder="view.addresses.placeholder_aus_linkedin_kopierter_profilt"></textarea>
          </div>
        </div>
        <div className="w-1/2 h-full min-h-0 min-w-0 flex flex-col border-l border-zinc-200 dark:border-zinc-800 pl-6 overflow-hidden" style={{ flex: '0 0 50%', maxWidth: '50%', width: '50%', height: '100%', minHeight: '0', display: 'flex', flexDirection: 'column' }}>
          <div className="pb-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 mb-3 gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold font-sans" data-i18n="view.addresses.nachrichtenverlauf">Nachrichtenverlauf</h3>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button type="button" id="cd-mf-all" data-legacy-click="crmStudio.filterDrawerMessages('all')" className="px-3 py-1 rounded-full text-[11px] font-mono font-bold transition cursor-pointer shrink-0 bg-accent-main text-white border border-accent-main shadow-xs" data-i18n="view.addresses.alle_2">Alle</button>
              <button type="button" id="cd-mf-linkedin" data-legacy-click="crmStudio.filterDrawerMessages('linkedin')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.linkedin_2">LinkedIn</button>
              <button type="button" id="cd-mf-email" data-legacy-click="crmStudio.filterDrawerMessages('email')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.e_mail_2">E-Mail</button>
              <button type="button" id="cd-mf-meeting" data-legacy-click="crmStudio.filterDrawerMessages('meeting')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.treffen_2">Treffen</button>
              <button type="button" id="cd-mf-note" data-legacy-click="crmStudio.filterDrawerMessages('note')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.notizen">Notizen</button>
            </div>
          </div>
          <div id="crm-drawer-messages-list" className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-2 font-sans text-xs">
          </div>
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 shrink-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="crmStudio.promptAddNote()" className="py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0">
                <span>+</span>
                <span data-i18n="view.addresses.notiz_2">Notiz</span>
              </button>
              <button type="button" data-legacy-click="crmStudio.triggerAudioDictation()" title="Echte Audioaufnahme via Browser-Mikrofon; Transkript wird als Kontaktnotiz gespeichert." data-i18n-title="view.addresses.title_audioaufnahme_mikrofon" className="py-1.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0">
                <span>🎙️</span>
                <span data-i18n="view.addresses.audio_diktat_2">Audio-Diktat</span>
              </button>
              <button type="button" data-legacy-click="crmStudio.triggerMeetingDictation()" title="Echte Audioaufnahme via Browser-Mikrofon; Transkript wird als Kontaktnotiz gespeichert." data-i18n-title="view.addresses.title_audioaufnahme_mikrofon" className="py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0">
                <span>👥</span>
                <span data-i18n="view.addresses.meeting_diktat">Meeting-Diktat</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      <div id="cd-view-nachrichten" className="cd-subview hidden flex-1 min-h-0 flex flex-col p-6 overflow-hidden space-y-4" style={{ display: 'none' }}>
        <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0 gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold font-sans" data-i18n="view.addresses.vollstaendiger_kommunikationsverlauf">Vollständiger Kommunikationsverlauf</h3>
            <span id="cd-full-msg-count" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300" data-i18n="view.addresses.0_nachrichten">0 Nachrichten</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button type="button" data-legacy-click="crmStudio.filterDrawerMessages('all')" className="px-3 py-1 rounded-full text-[11px] font-mono font-bold transition cursor-pointer shrink-0 bg-accent-main text-white shadow-xs" data-i18n="view.addresses.alle_2">Alle</button>
            <button type="button" data-legacy-click="crmStudio.filterDrawerMessages('linkedin')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.linkedin_2">LinkedIn</button>
            <button type="button" data-legacy-click="crmStudio.filterDrawerMessages('email')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.e_mail_2">E-Mail</button>
            <button type="button" data-legacy-click="crmStudio.filterDrawerMessages('meeting')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.treffen_2">Treffen</button>
            <button type="button" data-legacy-click="crmStudio.filterDrawerMessages('note')" className="px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition cursor-pointer shrink-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200" data-i18n="view.addresses.notizen">Notizen</button>
          </div>
        </div>
        <div id="crm-drawer-full-messages-list" className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-2 font-sans text-xs">
        </div>
        <div className="p-3 border rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800 shrink-0 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold font-sans" data-i18n="view.addresses.neuen_eintrag_gespraechsprotokoll_erfassen">Neuen Eintrag / Gesprächsprotokoll erfassen:</span>
            <div className="flex items-center gap-1">
              <select id="cd-new-msg-channel" className="text-xs font-mono font-semibold px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900">
                <option value="note" data-i18n="view.addresses.interne_notiz">📝 Interne Notiz</option>
                <option value="linkedin" data-i18n="view.addresses.linkedin_nachricht">🔗 LinkedIn Nachricht</option>
                <option value="email" data-i18n="view.addresses.e_mail_3">✉️ E-Mail</option>
                <option value="meeting" data-i18n="view.addresses.meeting_protokoll">👥 Meeting-Protokoll</option>
                <option value="call" data-i18n="view.addresses.telefonat">📞 Telefonat</option>
              </select>
            </div>
          </div>
          <textarea id="cd-new-msg-text" rows={2} placeholder="Gesprächsinhalt, Notiz oder Nachrichtentext eingeben..." className="w-full p-2.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-800 outline-none focus:border-emerald-500" data-i18n-placeholder="view.addresses.placeholder_gespraechsinhalt_notiz_oder_na"></textarea>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="crmStudio.triggerAudioDictation()" className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60 text-xs font-bold hover:bg-rose-100 flex items-center gap-1 cursor-pointer">
                <span>🎙️</span><span data-i18n="view.addresses.audio_diktat_2">Audio-Diktat</span>
              </button>
              <button type="button" data-legacy-click="crmStudio.triggerMeetingDictation()" className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 text-xs font-bold hover:bg-blue-100 flex items-center gap-1 cursor-pointer">
                <span>👥</span><span data-i18n="view.addresses.meeting_diktat">Meeting-Diktat</span>
              </button>
            </div>
            <button type="button" data-legacy-click="crmStudio.sendComposerMessage()" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition flex items-center gap-1.5 cursor-pointer">
              <span data-i18n="view.addresses.senden_speichern">Senden / Speichern</span>
            </button>
          </div>
        </div>
      </div>
      <div id="cd-view-kaufmaennisch" className="cd-subview flex-1 min-h-0 overflow-y-auto p-6 space-y-6 hidden" style={{ display: 'none' }}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <span>💳</span><span data-i18n="view.addresses.zahlung_konditionen_vario">Zahlung &amp; Konditionen (VARIO)</span>
            </h4>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.debitor_nr">Debitor-Nr.</label>
                <input type="text" id="cd-debitor-nr" placeholder="D-10042" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.kreditor_nr">Kreditor-Nr.</label>
                <input type="text" id="cd-kreditor-nr" placeholder="K-70018" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.zahlungsart">Zahlungsart</label>
              <select id="cd-zahlungsart" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="Rechnung" data-i18n="view.addresses.rechnung_standard">Rechnung (Standard)</option>
                <option value="SEPA-Basislastschrift" data-i18n="view.addresses.sepa_basislastschrift">SEPA-Basislastschrift</option>
                <option value="SEPA-Firmenlastschrift" data-i18n="view.addresses.sepa_firmenlastschrift_b2b">SEPA-Firmenlastschrift B2B</option>
                <option value="Vorkasse" data-i18n="view.addresses.vorkasse">Vorkasse</option>
                <option value="Nachnahme" data-i18n="view.addresses.nachnahme">Nachnahme</option>
                <option value="Kreditkarte" data-i18n="view.addresses.kreditkarte">Kreditkarte</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.zahlungsziel">Zahlungsziel</label>
                <input type="number" id="cd-zahlungsziel-tage" placeholder="14" className="w-full px-2 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.skonto">Skonto %</label>
                <input type="number" step="0.1" id="cd-skonto-prozent" placeholder="2.0" className="w-full px-2 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.skonto_tage">Skonto Tage</label>
                <input type="number" id="cd-skonto-tage" placeholder="7" className="w-full px-2 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.kreditlimit">Kreditlimit (€)</label>
              <input type="number" id="cd-kreditlimit" placeholder="15000" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.preis_rabattgruppe">Preis- &amp; Rabattgruppe</label>
              <select id="cd-preisgruppe" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="Standard" data-i18n="view.addresses.standard_endkunde_einzelpreise">Standard (Endkunde / Einzelpreise)</option>
                <option value="Grosskunde A" data-i18n="view.addresses.grosskunde_a_10">Großkunde A (-10%)</option>
                <option value="B2B Fachhandel" data-i18n="view.addresses.b2b_fachhandel_20">B2B Fachhandel (-20%)</option>
                <option value="Konzernpartner" data-i18n="view.addresses.konzernpartner_rahmenvertrag">Konzernpartner / Rahmenvertrag</option>
              </select>
            </div>
          </div>
          <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
              <span>🏦</span><span data-i18n="view.addresses.bankverbindung_sepa">Bankverbindung &amp; SEPA</span>
            </h4>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.kreditinstitut_bankname">Kreditinstitut / Bankname</label>
              <input type="text" id="cd-bank-name" placeholder="Commerzbank Frankfurt" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.iban">IBAN</label>
              <input type="text" id="cd-iban" placeholder="DE89 3704 0044 0532 0130 00" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.bic">BIC</label>
              <input type="text" id="cd-bic" placeholder="COBADEFFXXX" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div className="p-2.5 border rounded-xl bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-700 text-xs space-y-1.5">
              <span className="font-bold text-[11px] text-zinc-700 dark:text-zinc-300" data-i18n="view.addresses.sepa_lastschriftmandat">SEPA-Lastschriftmandat:</span>
              <p className="text-[10px] text-zinc-500 font-mono"><span data-i18n="view.addresses.mandatsreferenz">Mandatsreferenz:</span> <span id="cd-sepa-ref" className="font-bold text-zinc-800 dark:text-zinc-200">SEPA-AUTOGEN</span></p>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-600 font-bold border border-emerald-500/20" data-i18n="view.addresses.aktiv">Aktiv</span>
            </div>
          </div>
          <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <span>⚖️</span><span data-i18n="view.addresses.steuern_e_rechnung">Steuern &amp; E-Rechnung</span>
            </h4>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.umsatzsteuer_id_ust_idnr">Umsatzsteuer-ID (USt-IdNr.)</label>
              <input type="text" id="cd-ust-id" placeholder="DE 123456789" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.steuernummer">Steuernummer</label>
              <input type="text" id="cd-steuernummer" placeholder="13/815/08152" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.steuergebiet">Steuergebiet</label>
              <select id="cd-steuergebiet" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="Inland (19%)" data-i18n="view.addresses.inland_regelsteuersatz_19_7">Inland (Regelsteuersatz 19% / 7%)</option>
                <option value="EU steuerfrei mit USt-Id" data-i18n="view.addresses.steuerfreie_innergem_lieferung_4_nr_1b_ust">Steuerfreie innergem. Lieferung (§ 4 Nr. 1b UStG)</option>
                <option value="Drittland steuerfrei" data-i18n="view.addresses.drittland_ausfuhrlieferung_steuerfrei">Drittland (Ausfuhrlieferung steuerfrei)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.leitweg_id_xrechnung_zugferd">Leitweg-ID (XRechnung / ZUGFeRD)</label>
              <input type="text" id="cd-leitweg-id" placeholder="04011000-12345-67" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
          </div>
        </div>
      </div>
      <div id="cd-view-vorgaenge" className="cd-subview flex-1 min-h-0 flex flex-col p-6 overflow-hidden space-y-4 hidden" style={{ display: 'none', flexDirection: 'column' }}>
        <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold font-sans" data-i18n="view.addresses.kaufmaennische_vorgaenge_belege">Kaufmännische Vorgänge &amp; Belege</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 border border-indigo-200" data-i18n="view.addresses.vario_belegfluss">VARIO Belegfluss</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" data-legacy-click="crmStudio.openNewDocBuilder('offer')" className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs transition shadow-xs cursor-pointer flex items-center gap-1.5">
              <span>+</span><span data-i18n="view.addresses.neues_angebot">Neues Angebot</span>
            </button>
            <button type="button" data-legacy-click="crmStudio.openNewDocBuilder('order')" className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-xs cursor-pointer flex items-center gap-1.5">
              <span>+</span><span data-i18n="view.addresses.neuer_auftrag">Neuer Auftrag</span>
            </button>
          </div>
        </div>
        <div id="cd-new-doc-panel" className="hidden p-4 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20 space-y-3 shrink-0 shadow-2xs">
          <div className="flex items-center justify-between">
            <h4 id="cd-new-doc-title" className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400" data-i18n="view.addresses.neues_angebot_kalkulieren">Neues Angebot kalkulieren</h4>
            <button type="button" data-legacy-click="crmStudio.toggleDocBuilder(false)" className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-sm">✕</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-zinc-500 mb-1" data-i18n="view.addresses.belegnummer">Belegnummer</label>
              <input type="text" id="cd-doc-number" className="w-full px-2.5 py-1.5 border rounded-lg font-mono font-bold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold text-zinc-500 mb-1" data-i18n="view.addresses.artikel_leistung_auswaehlen">Artikel / Leistung auswählen</label>
              <select id="cd-doc-item-select" data-legacy-change="crmStudio.onDocItemSelect()" className="w-full px-2.5 py-1.5 border rounded-lg bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="180" data-unit="Std." data-title="Senior AI Architecture Consulting">Senior AI Architecture Consulting (180,00 € / Std.)</option>
                <option value="4500" data-unit="Pauschal" data-title="Archon OS Enterprise Subscription">Archon OS Enterprise Subscription (4.500,00 € / Pauschal)</option>
                <option value="950" data-unit="Setup" data-title="Dedizierter Agenten-Cluster &amp; Setup">Dedizierter Agenten-Cluster &amp; Setup (950,00 € / Setup)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-zinc-500 mb-1" data-i18n="view.addresses.menge_einheit">Menge / Einheit</label>
              <div className="flex items-center gap-1.5">
                <input type="number" id="cd-doc-qty" value="10" data-legacy-input="crmStudio.calcDocTotals()" className="w-20 px-2 py-1.5 border rounded-lg font-mono text-center font-bold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                <span id="cd-doc-unit" className="text-zinc-500 font-mono text-xs">Std.</span>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-indigo-200/60 dark:border-indigo-800/60">
            <div className="text-xs font-mono">
              <span data-i18n="view.addresses.netto">Netto:</span> <strong id="cd-doc-sum-net">1.800,00 €</strong> <span data-i18n="view.addresses.brutto">· Brutto:</span> <strong id="cd-doc-sum-gross" className="text-indigo-600 dark:text-indigo-400">2.142,00 €</strong> <span data-i18n="view.addresses.inkl_19_ust">(inkl. 19% USt)</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="crmStudio.toggleDocBuilder(false)" className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs cursor-pointer" data-i18n="view.addresses.abbrechen">Abbrechen</button>
              <button type="button" data-legacy-click="crmStudio.submitNewDocument()" className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-1.5">
                <span>📄</span><span data-i18n="view.addresses.beleg_anlegen_din_pdf_oeffnen">Beleg anlegen &amp; DIN-PDF öffnen</span>
              </button>
            </div>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto border rounded-xl border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60">
          <table className="w-full text-left text-xs font-sans">
            <thead className="bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-mono text-[10px] uppercase sticky top-0">
              <tr>
                <th className="py-2.5 px-3" data-i18n="view.addresses.belegart">Belegart</th>
                <th className="py-2.5 px-3" data-i18n="view.addresses.beleg_nr">Beleg-Nr.</th>
                <th className="py-2.5 px-3" data-i18n="view.addresses.datum">Datum</th>
                <th className="py-2.5 px-3" data-i18n="view.addresses.netto_2">Netto</th>
                <th className="py-2.5 px-3" data-i18n="view.addresses.brutto_2">Brutto</th>
                <th className="py-2.5 px-3" data-i18n="view.addresses.status_2">Status</th>
                <th className="py-2.5 px-3 text-right" data-i18n="view.addresses.aktion">Aktion</th>
              </tr>
            </thead>
            <tbody id="cd-vorgaenge-tbody" className="divide-y divide-zinc-200 dark:divide-zinc-800 font-mono">
              <tr>
                <td className="py-3 px-3"><span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">Angebot</span></td>
                <td className="py-3 px-3 font-bold text-zinc-900 dark:text-zinc-100">ANG-2026-0842</td>
                <td className="py-3 px-3 text-zinc-500">24.10.2026</td>
                <td className="py-3 px-3">12.500,00 €</td>
                <td className="py-3 px-3 font-bold">14.875,00 €</td>
                <td className="py-3 px-3"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">In Prüfung</span></td>
                <td className="py-3 px-3 text-right"><button type="button" data-legacy-click="crmStudio.openDocumentPdf('ANG-2026-0842', 'offer', 12500, 'Nordstern Digital AG')" className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-bold text-xs cursor-pointer border border-emerald-200 dark:border-emerald-800 shadow-2xs">📄 DIN-PDF</button></td>
              </tr>
              <tr>
                <td className="py-3 px-3"><span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Auftrag</span></td>
                <td className="py-3 px-3 font-bold text-zinc-900 dark:text-zinc-100">AB-2026-0199</td>
                <td className="py-3 px-3 text-zinc-500">12.09.2026</td>
                <td className="py-3 px-3">34.000,00 €</td>
                <td className="py-3 px-3 font-bold">40.460,00 €</td>
                <td className="py-3 px-3"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Bestätigt</span></td>
                <td className="py-3 px-3 text-right"><button type="button" data-legacy-click="crmStudio.openDocumentPdf('AB-2026-0199', 'order_confirmation', 34000, 'Bormann Bioscience LLC')" className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-bold text-xs cursor-pointer border border-emerald-200 dark:border-emerald-800 shadow-2xs">📄 DIN-PDF</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div id="cd-view-ansprechpartner" className="cd-subview flex-1 min-h-0 overflow-y-auto p-6 space-y-6" style={{ display: 'block' }}>
        <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-bold font-sans" data-i18n="view.addresses.zusaetzliche_ansprechpartner_standorte">Zusätzliche Ansprechpartner &amp; Standorte</h3>
            <p className="text-xs text-zinc-500" data-i18n="view.addresses.mehrere_personen_und_abweichende_lieferans">Mehrere Personen und abweichende Lieferanschriften dieser Adresse erfassen</p>
          </div>
          <button type="button" data-legacy-click="crmStudio.promptAddContactPerson()" className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs transition shadow-xs cursor-pointer flex items-center gap-1.5">
            <span>+</span><span data-i18n="view.addresses.ansprechpartner_hinzufuegen">Ansprechpartner hinzufügen</span>
          </button>
        </div>
        <div id="cd-ansprechpartner-list" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">Dr. Markus Weimer</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-50 text-indigo-700 font-bold">Einkauf / CPO</span>
            </div>
            <p className="text-xs text-zinc-500 font-mono">m.weimer@bormann-bio.de</p>
            <p className="text-xs text-zinc-500 font-mono">+49 541 98765-22</p>
          </div>
          <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">Sabine Lindemann</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-50 text-emerald-700 font-bold">Buchhaltung / AP</span>
            </div>
            <p className="text-xs text-zinc-500 font-mono">finance@bormann-bio.de</p>
            <p className="text-xs text-zinc-500 font-mono">+49 541 98765-40</p>
          </div>
        </div>
      </div>
      <div id="cd-view-dsgvo" className="cd-subview hidden flex-1 min-h-0 overflow-y-auto p-6 space-y-6" style={{ display: 'none' }}>
        <div id="drw-dsgvo-banner" className="p-5 border rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 flex items-start gap-4">
          <span className="text-3xl" id="drw-dsgvo-banner-icon">🛡️</span>
          <div className="space-y-1 flex-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 id="drw-dsgvo-banner-title" className="text-sm font-bold text-emerald-900 dark:text-emerald-200" data-i18n="view.addresses.datenschutz_status_dsgvo_konform_verarbeit">Datenschutz-Status: DSGVO-Konform verarbeitet</h4>
              <span id="drw-dsgvo-badge" className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-600 text-white" data-i18n="view.addresses.rechtsgrundlage_validiert">Rechtsgrundlage validiert</span>
            </div>
            <p id="drw-dsgvo-banner-desc" className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed" data-i18n="view.addresses.die_verarbeitung_personenbezogener_daten_s">Die Verarbeitung personenbezogener Daten stützt sich auf die nachfolgend dokumentierte Rechtsgrundlage gem. Art. 6 DSGVO und berücksichtigt die aktiven Werbeeinwilligungen.</p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 border rounded-2xl bg-white dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4 shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
              <span>⚖️</span><span data-i18n="view.addresses.rechtsgrundlage_gem_art_6_dsgvo">Rechtsgrundlage gem. Art. 6 DSGVO</span>
            </h4>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.massgebliche_rechtsgrundlage">Maßgebliche Rechtsgrundlage</label>
              <select id="drw-dsgvo-legal-basis" data-legacy-change="crmStudio.onDsgvoChange()" className="w-full px-3 py-2 border rounded-lg text-xs font-semibold bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="art6_1_f" data-i18n="view.addresses.art_6_abs_1_lit_f_berechtigtes_interesse_b">Art. 6 Abs. 1 lit. f: Berechtigtes Interesse (B2B-Erstkontakt &amp; Direktmarketing)</option>
                <option value="art6_1_b" data-i18n="view.addresses.art_6_abs_1_lit_b_vertragserfuellung_vorve">Art. 6 Abs. 1 lit. b: Vertragserfüllung &amp; Vorvertragliche Maßnahmen</option>
                <option value="art6_1_a" data-i18n="view.addresses.art_6_abs_1_lit_a_ausdrueckliche_einwillig">Art. 6 Abs. 1 lit. a: Ausdrückliche Einwilligung (Opt-In)</option>
                <option value="art6_1_c" data-i18n="view.addresses.art_6_abs_1_lit_c_rechtliche_verpflichtung">Art. 6 Abs. 1 lit. c: Rechtliche Verpflichtung (z. B. HGB / AO)</option>
              </select>
            </div>
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 space-y-3">
              <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300" data-i18n="view.addresses.zulaessige_kontaktkanaele_art_7_dsgvo_7_uw">Zulässige Kontaktkanäle (Art. 7 DSGVO / § 7 UWG)</label>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input type="checkbox" id="drw-dsgvo-opt-email" className="rounded w-4 h-4 text-indigo-600" />
                  <span data-i18n="view.addresses.e_mail_kommunikation_geschaeftliche_korres">E-Mail-Kommunikation &amp; geschäftliche Korrespondenz gestattet</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input type="checkbox" id="drw-dsgvo-opt-phone" className="rounded w-4 h-4 text-indigo-600" />
                  <span data-i18n="view.addresses.telefonische_kontaktaufnahme_gestattet">Telefonische Kontaktaufnahme gestattet</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input type="checkbox" id="drw-dsgvo-opt-postal" className="rounded w-4 h-4 text-indigo-600" />
                  <span data-i18n="view.addresses.postalisches_direktmarketing_gestattet">Postalisches Direktmarketing gestattet</span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.opt_in_datum">Opt-In Datum</label>
                <input type="date" id="drw-dsgvo-opt-date" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.nachweis_quelle">Nachweis-Quelle</label>
                <input type="text" id="drw-dsgvo-opt-source" placeholder="z. B. LinkedIn Kontaktaufnahme" className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" data-i18n-placeholder="view.addresses.placeholder_z_b_linkedin_kontaktaufnahme" />
              </div>
            </div>
          </div>
          <div className="p-5 border rounded-2xl bg-white dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4 shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <span>⏱️</span><span data-i18n="view.addresses.aufbewahrungs_loeschfristen_gobd_hgb">Aufbewahrungs- &amp; Löschfristen (GoBD / HGB)</span>
            </h4>
            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.addresses.aufbewahrungskategorie">Aufbewahrungskategorie</label>
              <select id="drw-dsgvo-retention-category" className="w-full px-3 py-2 border rounded-lg text-xs font-semibold bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                <option value="commercial_10y" data-i18n="view.addresses.10_jahre_aufbewahrung_147_ao_257_hgb_buchu">8 Jahre Aufbewahrung (§ 147 Abs. 3 AO / § 257 Abs. 4 HGB – BEG IV Buchungsbelege &amp; Rechnungen)</option>
                <option value="general_3y" data-i18n="view.addresses.3_jahre_regelmaessige_verjaehrungsfrist_19">3 Jahre regelmäßige Verjährungsfrist (§ 195 BGB – Geschäftskorrespondenz)</option>
                <option value="applicant_6m" data-i18n="view.addresses.6_monate_nach_zweckfortfall_bewerberdaten">6 Monate nach Zweckfortfall (Bewerberdaten gem. AGG)</option>
                <option value="immediate" data-i18n="view.addresses.sofortige_loeschung_nach_zweckfortfall">Sofortige Löschung nach Zweckfortfall</option>
              </select>
            </div>
            <div className="p-4 border rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50 space-y-3">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <span>🛑</span><span data-i18n="view.addresses.werbewiderspruch_art_21_dsgvo">Werbewiderspruch (Art. 21 DSGVO)</span>
                </h5>
                <span id="drw-dsgvo-optout-pill" className="hidden px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white" data-i18n="view.addresses.gesperrt">Gesperrt</span>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                <input type="checkbox" id="drw-dsgvo-opt-out" data-legacy-change="crmStudio.onDsgvoChange()" className="rounded w-4 h-4 text-rose-600" />
                <span className="font-bold text-rose-700 dark:text-rose-400" data-i18n="view.addresses.kontakt_hat_werbewiderspruch_eingelegt_wer">Kontakt hat Werbewiderspruch eingelegt (Werbesperre)</span>
              </label>
              <div>
                <label className="block text-[10.5px] font-mono text-zinc-500 mb-1" data-i18n="view.addresses.widerspruchsdatum">Widerspruchsdatum</label>
                <input type="date" id="drw-dsgvo-opt-out-date" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button type="button" data-legacy-click="crmStudio.saveContactFromDrawer()" className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer">
                <span>💾</span><span data-i18n="view.addresses.dsgvo_status_speichern">DSGVO-Status speichern</span>
              </button>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-zinc-200 dark:border-zinc-800">
          <div className="p-5 border rounded-2xl bg-white dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="text-xl">📥</span>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-zinc-100" data-i18n="view.addresses.art_15_20_dsgvo_datenexport">Art. 15 &amp; 20 DSGVO: Datenexport</h4>
                <p className="text-[11px] text-zinc-500" data-i18n="view.addresses.auskunftsrecht_recht_auf_datenuebertragbar">Auskunftsrecht &amp; Recht auf Datenübertragbarkeit</p>
              </div>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed" data-i18n="view.addresses.generieren_sie_auf_anfrage_der_betroffenen">Generieren Sie auf Anfrage der betroffenen Person einen vollständigen, maschinenlesbaren JSON-Auszug aller hinterlegten Stammdaten, Kontaktkanäle, Nachrichten, Einwilligungen und Belege.</p>
            <button type="button" data-legacy-click="crmStudio.exportContactGdpr()" className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs transition shadow-xs flex items-center justify-center gap-2 cursor-pointer">
              <span>📥</span>
              <span data-i18n="view.addresses.personenbezogene_daten_als_json_exportiere">Personenbezogene Daten als JSON exportieren</span>
            </button>
          </div>
          <div className="p-5 border rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="text-xl">🗑️</span>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400" data-i18n="view.addresses.art_17_dsgvo_recht_auf_vergessenwerden">Art. 17 DSGVO: Recht auf Vergessenwerden</h4>
                <p className="text-[11px] text-rose-600 dark:text-rose-500" data-i18n="view.addresses.datenschutzkonforme_loeschung_anonymisieru">Datenschutzkonforme Löschung / Anonymisierung</p>
              </div>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed" data-i18n="view.addresses.unwiderrufliche_anonymisierung_aller_perso">Unwiderrufliche Anonymisierung aller personenbezogenen Kennungen (Name, Mail, Telefon, Notizen, Profilfoto). Gesetzliche steuerrechtliche Aufbewahrungsfristen (z. B. Beleg-Buchungen gem. § 147 AO) bleiben unberührt.</p>
            <button type="button" data-legacy-click="crmStudio.anonymizeContactGdpr()" className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition shadow-xs flex items-center justify-center gap-2 cursor-pointer">
              <span>🗑️</span>
              <span data-i18n="view.addresses.datensatz_gemaess_art_17_dsgvo_anonymisier">Datensatz gemäß Art. 17 DSGVO anonymisieren</span>
            </button>
          </div>
        </div>
      </div>
      <div className="p-4 border-t flex-shrink-0 flex justify-between items-center bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-1.5">
          <button type="button" data-legacy-click="crmStudio.deleteContactFromDrawer()" className="p-2 rounded-xl text-rose-500 hover:text-rose-700 hover:bg-rose-500/10 transition cursor-pointer text-lg leading-none" title="Kontakt löschen" data-i18n-title="view.addresses.title_kontakt_loeschen">
            🗑️
          </button>
          <button type="button" data-legacy-click="crmStudio.setDrawerRating(0)" className="p-2 rounded-xl text-amber-500 hover:text-amber-600 hover:bg-amber-500/10 transition cursor-pointer text-lg leading-none" title="Sterne-Bewertung auf 0 zurücksetzen" data-i18n-title="view.addresses.title_sterne_bewertung_auf_0_zuruecksetzen">
            🔄
          </button>
          <button type="button" disabled aria-disabled="true" className="p-2 rounded-xl text-slate-400 opacity-50 cursor-not-allowed text-lg leading-none" title="Formular-Layout-Editor derzeit nicht verfügbar" data-i18n-title="view.addresses.title_formular_layout_editor_derzeit_nicht_verfuegbar">
            ⚙️
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-legacy-click="crmStudio.scheduleFollowUp()" className="px-3.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 text-xs font-bold transition cursor-pointer flex items-center gap-1.5" title="Grünen CRM-Termin zum Nachfassen planen" data-i18n-title="view.addresses.title_gruenen_crm_termin_zum_nachfassen_pl">
            <span>📅</span>
            <span data-i18n="view.addresses.nachfassen_crm">Nachfassen (CRM)</span>
          </button>
          <button type="button" data-legacy-click="crmStudio.scheduleGoogleCalendar()" className="px-3.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 hover:bg-blue-100 text-xs font-bold transition cursor-pointer flex items-center gap-1.5" title="Google-Kalender-Termin eintragen" data-i18n-title="view.addresses.title_google_kalender_termin_eintragen">
            <span>📅</span>
            <span data-i18n="view.addresses.termin_google">Termin (Google)</span>
          </button>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" data-legacy-click="crmStudio.closeContactDrawer()" className="px-4 py-2 rounded-lg text-xs font-mono font-bold border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer" data-i18n="view.addresses.abbrechen">Abbrechen</button>
          <button type="button" id="cd-btn-save" data-legacy-click="crmStudio.saveContactFromDrawer()" className="px-5 py-2 rounded-lg bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs transition shadow-md flex items-center gap-2 cursor-pointer">
            <span>💾</span>
            <span data-i18n="view.addresses.speichern">Speichern</span>
          </button>
        </div>
      </div>
    </div>
  </div>
  </div>
</div>
    </>
  );
}
