// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function FinanceMahnwesenSubView() {
  return (
    <>
<div id="view-finance" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="finance-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 id="finance-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>
            <span data-i18n="view.finance.title">Rechnungswesen &amp; Belege</span>
          </h2>
          <button type="button" data-legacy-click="openContextHelp('finance')" title="Hilfe zu Finanzen &amp; Belegen" data-i18n-title="view.finance.title_help" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="finance-receipt-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">
            0 Belege
          </span>
          <span id="finance-total-amount-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0">
            0.00 EUR
          </span>
        </div>
        <p id="finance-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">
          <span data-i18n="view.finance.subtitle">Vision-OCR-Belegextraktion, Telegram-Postfach, Kostenkategorien &amp; Buchhaltungs-Freigabe</span>
        </p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="finance-subtab-btn-receipts" data-legacy-click="setFinanceSubTab('receipts')" className="finance-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Belege &amp; Quittungen" data-i18n-title="view.finance.tab_receipts_title">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/finance_receipts.png" alt="Belege" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="finance-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.finance.tab_receipts">Belege</span>
      </button>
      <button type="button" id="finance-subtab-btn-analytics" data-legacy-click="setFinanceSubTab('analytics')" className="finance-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Kostenanalysen &amp; BI" data-i18n-title="view.finance.tab_analytics_title">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/finance_analytics.png" alt="Analytics" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="finance-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.finance.tab_analytics">Analytics</span>
      </button>
      <button type="button" id="finance-subtab-btn-contracts" data-legacy-click="setFinanceSubTab('contracts')" className="finance-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Verträge &amp; E-Signaturen" data-i18n-title="view.finance.tab_contracts_title">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/finance_contracts.png" alt="Verträge" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="finance-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.finance.tab_contracts">Verträge</span>
      </button>
      <button type="button" id="finance-subtab-btn-dunning" data-legacy-click="setFinanceSubTab('dunning')" className="finance-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" title="Mahnwesen &amp; Offene Posten" data-i18n-title="view.finance.tab_dunning_title">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 active-tile">
          <img src="/static/img/cadre_icons/finance_dunning.png" alt="Mahnwesen" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="finance-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none" data-i18n="view.finance.tab_dunning">Mahnwesen</span>
      </button><button type="button" id="finance-subtab-btn-treasury" title="Treasury, Bankkonten, PayPal, Krypto-Wallets &amp; Zahlungsfreigaben" className="finance-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-legacy-click="setFinanceSubTab('treasury')">
      <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
        <img src="/static/img/cadre_icons/approvals.png?v=2026112047" alt="Treasury" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
      </div>
      <span className="finance-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Treasury</span>
    </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full flex flex-col p-2 gap-2 overflow-hidden">
  <div id="finance-view-receipts" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden hidden">
    <div className="p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 flex-1 min-w-[260px]">
        <div className="relative flex-1">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="finance-search-input" data-legacy-input="renderFinanceReceipts()" placeholder="Händler, Kategorie oder ID suchen..." data-i18n-placeholder="view.finance.ph_search" className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] text-xs focus:outline-hidden focus:ring-1 focus:ring-sky-500" />
        </div>
        <select id="finance-category-filter" data-legacy-change="renderFinanceReceipts()" className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs focus:outline-hidden">
          <option value="ALL" data-i18n="view.finance.opt_all_categories">Alle Kategorien</option>
          <option value="Bewirtung" data-i18n="view.finance.opt_cat_entertainment">Bewirtung</option>
          <option value="Tanken" data-i18n="view.finance.opt_cat_fuel">Tanken / KFZ</option>
          <option value="Reisekosten" data-i18n="view.finance.opt_cat_travel">Reisekosten</option>
          <option value="Software" data-i18n="view.finance.opt_cat_software">Software &amp; Cloud</option>
          <option value="IT-Hardware" data-i18n="view.finance.opt_cat_it">IT &amp; Hardware</option>
          <option value="Buero" data-i18n="view.finance.opt_cat_office">Büromaterial</option>
          <option value="Sonstiges" data-i18n="view.finance.opt_cat_misc">Sonstiges</option>
        </select>
        <select id="finance-status-filter" data-legacy-change="renderFinanceReceipts()" className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs focus:outline-hidden">
          <option value="ALL" data-i18n="view.finance.opt_all_status">Alle Status</option>
          <option value="pending_review" data-i18n="view.finance.opt_status_pending">Prüfung offen</option>
          <option value="approved" data-i18n="view.finance.opt_status_approved">Freigegeben</option>
          <option value="rejected" data-i18n="view.finance.opt_status_rejected">Abgelehnt</option>
        </select>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs transition">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload w-3.5 h-3.5" data-lucide-rendered="upload"><path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /></svg>
          <span data-i18n="view.finance.upload">Beleg hochladen</span>
          <input type="file" id="finance-file-upload-input" accept="image/*,.pdf" data-legacy-change="handleFinanceFileUpload(event)" className="hidden" />
        </label>
        <button data-legacy-click="loadFinanceReceipts()" title="Neu laden" data-i18n-title="view.finance.reload" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
        </button>
      </div>
    </div>
    <div className="flex-1 min-h-0 w-full flex flex-col md:flex-row gap-2 overflow-hidden">
      <div className="flex-1 min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
          <span data-i18n="view.finance.receipts_count">Erfasste Belege</span> (<span id="finance-filtered-count">0</span>)
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="view.finance.receipts_hint">Klick auf Zeile öffnet Beleg-Inspektor</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-[var(--card)] z-10 text-[10px] uppercase font-mono tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)]">
              <tr>
                <th className="py-2 px-3" data-i18n="view.finance.th_date">Datum</th>
                <th className="py-2 px-3" data-i18n="view.finance.th_merchant">Händler</th>
                <th className="py-2 px-3" data-i18n="view.finance.th_category">Kategorie</th>
                <th className="py-2 px-3 text-right" data-i18n="view.finance.th_gross">Brutto</th>
                <th className="py-2 px-3" data-i18n="view.finance.th_status">Status</th>
                <th className="py-2 px-3 text-center" data-i18n="view.finance.th_source">Quelle</th>
              </tr>
            </thead>
            <tbody id="finance-receipts-tbody" className="divide-y divide-[var(--border)] font-sans">
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  <span data-i18n="view.finance.loading_receipts">Lade Belege...</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div id="finance-detail-panel" className="w-full md:w-[420px] lg:w-[460px] shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 flex items-center justify-between">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5 text-sky-500" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
            <span className="text-xs font-bold text-[var(--foreground)] truncate" data-i18n="view.finance.inspector">Beleg-Inspektor</span>
          </div>
          <span id="finance-detail-status-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-500 border border-amber-500/20">
            Ausstehend
          </span>
        </div>
        <div id="finance-detail-empty" className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--muted-foreground)]">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-receipt w-10 h-10 text-[var(--muted-foreground)] opacity-40 mb-2" data-lucide-rendered="receipt"><path d="M12 17V7" /><path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" /><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" /></svg>
          <p className="font-semibold text-[var(--foreground)]" data-i18n="view.finance.no_receipt">Kein Beleg ausgewählt</p>
          <p className="text-[11px] mt-1" data-i18n="view.finance.no_receipt_hint">Wählen Sie links eine Zeile aus, um die Belegvorschau und OCR-Daten zu prüfen.</p>
        </div>
        <div id="finance-detail-content" className="hidden flex-1 min-h-0 flex flex-col overflow-y-auto custom-scrollbar p-3 space-y-3">
          <div className="w-full h-44 rounded-xl border border-[var(--border)] bg-black/10 dark:bg-black/30 overflow-hidden flex items-center justify-center relative group">
            <img id="finance-detail-img" src="" alt="Belegvorschau" className="w-full h-full object-contain" />
            <a id="finance-detail-img-link" href="#" target="_blank" className="absolute bottom-2 right-2 px-2 py-1 rounded bg-black/70 text-white text-[10px] font-mono flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg> <span data-i18n="view.finance.fullscreen">Vollbild</span>
            </a>
          </div>
          <div className="space-y-2 text-xs">
            <div>
              <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_merchant">Händler / Aussteller</label>
              <input type="text" id="finance-edit-merchant" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs mt-0.5" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_gross">Brutto (EUR)</label>
                <input type="number" step="0.01" id="finance-edit-amount" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono font-bold mt-0.5" />
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_vat">MwSt (EUR)</label>
                <input type="number" step="0.01" id="finance-edit-tax" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono mt-0.5" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_category">Kategorie</label>
                <select id="finance-edit-category" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs mt-0.5">
                  <option value="Bewirtung" data-i18n="view.finance.opt_cat_entertainment">Bewirtung</option>
                  <option value="Tanken" data-i18n="view.finance.opt_cat_fuel">Tanken / KFZ</option>
                  <option value="Reisekosten" data-i18n="view.finance.opt_cat_travel">Reisekosten</option>
                  <option value="Software" data-i18n="view.finance.opt_cat_software">Software &amp; Cloud</option>
                  <option value="IT-Hardware" data-i18n="view.finance.opt_cat_it">IT &amp; Hardware</option>
                  <option value="Buero" data-i18n="view.finance.opt_cat_office">Büromaterial</option>
                  <option value="Sonstiges" data-i18n="view.finance.opt_cat_misc">Sonstiges</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_payment">Zahlungsart</label>
                <input type="text" id="finance-edit-payment" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs mt-0.5" />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_date">Belegdatum</label>
              <input type="text" id="finance-edit-date" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono mt-0.5" />
            </div>
          </div>
          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
            <button data-legacy-click="approveCurrentReceipt()" className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-4 h-4" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="view.finance.approve">Freigeben</span>
            </button>
            <button data-legacy-click="saveCurrentReceiptEdits()" className="px-3 py-2 rounded-xl bg-[var(--secondary)] hover:bg-[var(--border)] text-[var(--foreground)] font-medium text-xs transition cursor-pointer">
              <span data-i18n="view.finance.save">Speichern</span>
            </button>
            <button data-legacy-click="rejectCurrentReceipt()" className="px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 font-medium text-xs transition cursor-pointer">
              <span data-i18n="view.finance.reject">Ablehnen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div id="finance-view-analytics" className="flex-1 min-h-0 w-full flex flex-col gap-3 overflow-y-auto custom-scrollbar p-1 hidden">
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
        <span className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.kpi_total">Gesamtausgaben (Erfasst)</span>
        <div id="finance-kpi-total" className="text-2xl font-black text-[var(--foreground)] mt-1">0.00 EUR</div>
        <span className="text-[11px] text-emerald-500 flex items-center gap-1 mt-1 font-medium">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trending-up w-3.5 h-3.5" data-lucide-rendered="trending-up"><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg> <span data-i18n="view.finance.kpi_total_hint">Alle erfassten Belege</span>
        </span>
      </div>
      <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
        <span className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.kpi_approved">Freigegebene Summe</span>
        <div id="finance-kpi-approved" className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">0.00 EUR</div>
        <span className="text-[11px] text-[var(--muted-foreground)] mt-1 block" data-i18n="view.finance.kpi_approved_hint">Bereit für Buchhaltungsexport</span>
      </div>
      <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
        <span className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.kpi_pending">Offene Belege</span>
        <div id="finance-kpi-pending" className="text-2xl font-black text-amber-500 mt-1">0</div>
        <span className="text-[11px] text-[var(--muted-foreground)] mt-1 block" data-i18n="view.finance.kpi_pending_hint">Warten auf Prüfung</span>
      </div>
    </div>
    <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-pie-chart w-5 h-5" data-lucide-rendered="pie-chart"><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z" /><path d="M21.21 15.89A10 10 0 1 1 8 2.83" /></svg>
        </div>
        <div>
          <h3 className="text-sm font-bold text-[var(--foreground)]" data-i18n="view.finance.metabase_title">Erweiterte Metabase BI Berichte</h3>
          <p className="text-xs text-[var(--muted-foreground)]" data-i18n="view.finance.metabase_desc">Vollständige Klick-Dashboards, monatliche Kostenkurven und Deckungsbeiträge.</p>
        </div>
      </div>
      <a href="http://localhost:3030" target="_blank" className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 transition">
        <span data-i18n="view.finance.metabase_open">Metabase öffnen</span>
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3.5 h-3.5" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
      </a>
    </div>
  </div>
  <div id="finance-view-contracts" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden hidden">
    <div className="p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex items-center justify-between text-xs">
      <div className="font-bold text-[var(--foreground)] flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-check-2 w-4 h-4 text-indigo-500" data-lucide-rendered="file-check-2"><path d="M10.5 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v6" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="m14 20 2 2 4-4" /></svg>
        <span data-i18n="view.finance.contracts_count">Verträge zur digitalen Signatur</span> (<span id="finance-contracts-count">0</span>)
      </div>
      <a href="http://localhost:3080" target="_blank" className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1 transition">
        <span data-i18n="view.finance.docuseal_console">DocuSeal Konsole</span>
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
      </a>
    </div>
    <div className="flex-1 min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-y-auto custom-scrollbar">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="sticky top-0 bg-[var(--card)] z-10 text-[10px] uppercase font-mono tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)]">
          <tr>
            <th className="py-2.5 px-3" data-i18n="view.finance.th_title">Titel</th>
            <th className="py-2.5 px-3" data-i18n="view.finance.th_signer">Unterzeichner</th>
            <th className="py-2.5 px-3" data-i18n="view.finance.th_email">E-Mail</th>
            <th className="py-2.5 px-3" data-i18n="view.finance.th_status">Status</th>
            <th className="py-2.5 px-3" data-i18n="view.finance.th_date">Datum</th>
            <th className="py-2.5 px-3 text-right" data-i18n="view.finance.th_signature">Signatur-Link</th>
          </tr>
        </thead>
        <tbody id="finance-contracts-tbody" className="divide-y divide-[var(--border)] font-sans">
          <tr>
            <td colSpan={6} className="py-8 text-center text-xs text-[var(--muted-foreground)]">
              <span data-i18n="view.finance.loading_contracts">Lade Verträge...</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <div id="finance-view-treasury" className="hidden flex-1 min-h-0 w-full flex flex-col gap-3 overflow-y-auto custom-scrollbar p-2"></div>
  <div id="finance-view-dunning" className="flex-1 min-h-0 w-full flex flex-col gap-2 overflow-hidden">
    <div className="p-2.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 flex-1 min-w-[240px]">
        <div className="relative flex-1">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="finance-dunning-search" data-legacy-input="renderDunningInvoices()" placeholder="Rechnung oder Kunde suchen..." data-i18n-placeholder="view.finance.ph_dunning_search" className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs focus:outline-hidden" />
        </div>
        <select id="finance-dunning-filter" data-legacy-change="renderDunningInvoices()" className="px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs focus:outline-hidden">
          <option value="ALL" data-i18n="view.finance.opt_all_invoices">Alle Rechnungen</option>
          <option value="overdue" data-i18n="view.finance.opt_overdue_only">Nur Überfällige</option>
          <option value="dunning_1" data-i18n="view.finance.opt_stage1">Stufe 1 (Erinnerung)</option>
          <option value="dunning_2" data-i18n="view.finance.opt_stage2">Stufe 2 (Mahnung)</option>
          <option value="dunning_3" data-i18n="view.finance.opt_stage3">Stufe 3 (Letzte Mahnung)</option>
          <option value="open" data-i18n="view.finance.opt_open">Offen (in Frist)</option>
          <option value="paid" data-i18n="view.finance.opt_paid">Bezahlt</option>
        </select>
      </div>
      <div className="flex items-center gap-2">
        <button data-legacy-click="openCreateInvoiceModal()" className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
          <span data-i18n="view.finance.new_invoice">Rechnung anlegen</span>
        </button>
        <button data-legacy-click="loadDunningInvoices()" title="Neu laden" data-i18n-title="view.finance.reload" className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
        </button>
      </div>
    </div>
    <div className="flex-1 min-h-0 w-full flex flex-col md:flex-row gap-2 overflow-hidden">
      <div className="flex-1 min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 flex items-center justify-between text-xs font-bold text-[var(--muted-foreground)]">
          <span data-i18n="view.finance.dunning_count">Ausgangsrechnungen</span> (<span id="finance-dunning-count">0</span>)
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="view.finance.dunning_hint">Klick zeigt Mahnentwurf</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-[var(--card)] z-10 text-[10px] uppercase font-mono tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)]">
              <tr>
                <th className="py-2.5 px-3" data-i18n="view.finance.th_invoice">Rechnung</th>
                <th className="py-2.5 px-3" data-i18n="view.finance.th_customer">Kunde</th>
                <th className="py-2.5 px-3" data-i18n="view.finance.th_due">Fälligkeit</th>
                <th className="py-2.5 px-3 text-right" data-i18n="view.finance.th_amount">Betrag</th>
                <th className="py-2.5 px-3" data-i18n="view.finance.th_status_stage">Status / Mahnstufe</th>
                <th className="py-2.5 px-3 text-right" data-i18n="view.finance.th_action">Aktion</th>
              </tr>
            </thead>
            <tbody id="finance-dunning-tbody" className="divide-y divide-[var(--border)] font-sans">
              <tr>
                <td colSpan={6} className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  <span data-i18n="view.finance.loading_invoices">Lade Rechnungsdaten...</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div id="finance-dunning-panel" className="w-full md:w-[420px] lg:w-[460px] shrink-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 flex items-center justify-between">
          <div className="flex items-center gap-1.5 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mail-warning w-3.5 h-3.5 text-amber-500" data-lucide-rendered="mail-warning"><path d="M22 10.5V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h12.5" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /><path d="M20 14v4" /><path d="M20 22v.01" /></svg>
            <span className="text-xs font-bold text-[var(--foreground)] truncate" data-i18n="view.finance.dunning_panel">Mahnungs-Entwurf &amp; Freigabe</span>
          </div>
          <span id="finance-dunning-stage-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-500/10 text-[var(--muted-foreground)] border border-[var(--border)]">
            Keine Auswahl
          </span>
        </div>
        <div id="finance-dunning-empty" className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--muted-foreground)]">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-clock w-10 h-10 text-[var(--muted-foreground)] opacity-40 mb-2" data-lucide-rendered="file-clock"><path d="M16 22h2a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v2.85" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M8 14v2.2l1.6 1" /><circle cx="8" cy="16" r="6" /></svg>
          <p className="font-semibold text-[var(--foreground)]" data-i18n="view.finance.dunning_empty">Keine Rechnung ausgewählt</p>
          <p className="text-[11px] mt-1" data-i18n="view.finance.dunning_empty_hint">Wählen Sie links eine überfällige Rechnung, um eine Zahlungserinnerung oder Mahnung zu generieren.</p>
        </div>
        <div id="finance-dunning-content" className="hidden flex-1 min-h-0 flex flex-col overflow-y-auto custom-scrollbar p-3 space-y-3">
          <div className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-1 text-xs">
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--muted-foreground)]" data-i18n="view.finance.dunning_invoice_no">Rechnungsnummer:</span>
              <span id="dunning-detail-invid" className="font-bold text-[var(--foreground)]">-</span>
            </div>
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--muted-foreground)]" data-i18n="view.finance.dunning_customer">Kunde:</span>
              <span id="dunning-detail-cust" className="font-bold text-[var(--foreground)]">-</span>
            </div>
            <div className="flex justify-between font-mono text-[11px]">
              <span className="text-[var(--muted-foreground)]" data-i18n="view.finance.dunning_overdue">Verzug:</span>
              <span id="dunning-detail-overdue" className="font-bold text-rose-500">-</span>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.dunning_stage_label">Mahnstufe wählen</label>
            <div className="grid grid-cols-3 gap-1.5">
              <button data-legacy-click="generateDraftForSelected(1)" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-amber-500 hover:text-amber-500 text-xs font-semibold text-center transition cursor-pointer">
                <span data-i18n="view.finance.stage1">Stufe 1</span><br /><span className="text-[9.5px] font-normal text-[var(--muted-foreground)]" data-i18n="view.finance.stage1_hint">Erinnerung (0€)</span>
              </button>
              <button data-legacy-click="generateDraftForSelected(2)" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-orange-500 hover:text-orange-500 text-xs font-semibold text-center transition cursor-pointer">
                <span data-i18n="view.finance.stage2">Stufe 2</span><br /><span className="text-[9.5px] font-normal text-[var(--muted-foreground)]" data-i18n="view.finance.stage2_hint">Mahnung (+5€)</span>
              </button>
              <button data-legacy-click="generateDraftForSelected(3)" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-rose-500 hover:text-rose-500 text-xs font-semibold text-center transition cursor-pointer">
                <span data-i18n="view.finance.stage3">Stufe 3</span><br /><span className="text-[9.5px] font-normal text-[var(--muted-foreground)]" data-i18n="view.finance.stage3_hint">Letzte (+10€)</span>
              </button>
            </div>
          </div>
          <div className="space-y-1 flex-1 flex flex-col">
            <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.draft_label">Entwurfsschreiben (Vorschau)</label>
            <textarea id="dunning-draft-textarea" rows={9} className="w-full p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono leading-relaxed focus:outline-hidden custom-scrollbar" placeholder="Hier erscheint der generierte Mahnentwurf..." data-i18n-placeholder="view.finance.ph_draft"></textarea>
          </div>
          <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
            <button data-legacy-click="approveCurrentDunningDraft()" id="btn-approve-dunning" className="flex-1 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-4 h-4" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg> <span data-i18n="view.finance.dunning_approve">Mahnung freigeben &amp; versenden</span>
            </button>
            <button data-legacy-click="markCurrentInvoicePaid()" className="px-3 py-2 rounded-xl bg-emerald-600/10 text-emerald-600 hover:bg-emerald-600/20 font-bold text-xs transition cursor-pointer">
              <span data-i18n="view.finance.mark_paid">Als bezahlt markieren</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div id="modal-create-invoice" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-create-invoice-heading-0q8i9">
    <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl p-5 space-y-4">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2" id="modal-create-invoice-heading-0q8i9">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-receipt w-4 h-4 text-sky-500" data-lucide-rendered="receipt"><path d="M12 17V7" /><path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" /><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" /></svg> <span data-i18n="view.finance.modal_title">Neue Ausgangsrechnung</span>
        </h3>
        <button data-legacy-click="closeCreateInvoiceModal()" className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="space-y-3 text-xs">
        <div>
          <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_customer">Kundenname / Firma</label>
          <input type="text" id="new-inv-customer" placeholder="z. B. Musterfirma GmbH" data-i18n-placeholder="view.finance.ph_customer" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs mt-0.5" />
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_email">E-Mail Adresse</label>
          <input type="email" id="new-inv-email" placeholder="buchhaltung@musterfirma.de" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs mt-0.5" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_net">Nettobetrag (EUR)</label>
            <input type="number" step="0.01" id="new-inv-amount" placeholder="1000.00" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono font-bold mt-0.5" />
          </div>
          <div>
            <label className="text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.finance.field_payment_terms">Zahlungsziel (Tage)</label>
            <input type="number" id="new-inv-days" value="14" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] text-xs font-mono mt-0.5" />
          </div>
        </div>
      </div>
      <div className="pt-3 border-t border-[var(--border)] flex justify-end gap-2">
        <button data-legacy-click="closeCreateInvoiceModal()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] cursor-pointer">
          <span data-i18n="view.finance.cancel">Abbrechen</span>
        </button>
        <button data-legacy-click="submitNewInvoice()" className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-xs cursor-pointer">
          <span data-i18n="view.finance.save_invoice">Rechnung speichern</span>
        </button>
      </div>
    </div>
  </div>
  </div>
</div>
    </>
  );
}
