// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function OperationsErpAngeboteAbSubView() {
  return (
    <>
<div id="view-operations-erp" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="ops-erp-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 data-i18n="view.operations_erp.title" id="ops-erp-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Vorgänge &amp; Verträge — Angebote (ANG) &amp; Aufträge (AB)</h2>
          <button data-i18n-title="view.operations_erp.title_help" type="button" data-legacy-click="openContextHelp('operations_erp')" title="Hilfe zu Vorgänge &amp; Verträge" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="erp-ops-volume-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 shrink-0">Angebotsvolumen: 3290.00 EUR netto</span>
        </div>
        <p data-i18n="view.operations_erp.subtitle" id="ops-erp-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Nuclos-Belegfluss: Angebot kalkulieren -&gt; Auftrag bestätigen -&gt; 1-Klick-Wandlung in GoBD-Rechnung (RE)</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="ops-erp-subtab-btn-offers" data-legacy-click="switchErpOpsSubTab('offers')" className="ops-erp-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/berichte.png" alt="Angebote" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.operations_erp.tab_offers" className="ops-erp-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Angebote/AB</span>
      </button>
      <button type="button" id="ops-erp-subtab-btn-pipeline" data-legacy-click="switchErpOpsSubTab('pipeline')" className="ops-erp-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/kanban.png" alt="Pipeline" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.operations_erp.tab_pipeline" className="ops-erp-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Pipeline</span>
      </button>
      <button type="button" id="ops-erp-subtab-btn-contracts" data-legacy-click="switchErpOpsSubTab('contracts')" className="ops-erp-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/finance_contracts.png" alt="Verträge" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.operations_erp.tab_contracts" className="ops-erp-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Verträge</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full flex flex-col p-2 gap-2 overflow-hidden">
  <div id="ops-erp-view-offers" className="flex-1 min-h-0 w-full grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
    <div className="lg:col-span-7 h-full min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 flex flex-col gap-2.5 overflow-hidden shadow-xs">
      <div className="flex items-center justify-between gap-2 shrink-0">
        <span data-i18n="view.operations_erp.list_title" className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">Aktuelle Angebote (ANG) &amp; Aufträge (AB)</span>
        <div className="flex items-center gap-2">
          <button type="button" data-legacy-click="openErpBankImportModal()" className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] hover:bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-landmark w-3.5 h-3.5 text-sky-500" data-lucide-rendered="landmark"><path d="M10 18v-7" /><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z" /><path d="M14 18v-7" /><path d="M18 18v-7" /><path d="M3 22h18" /><path d="M6 18v-7" /></svg>
            <span data-i18n="view.operations_erp.action_bank_import">Bank-Import &amp; OPOS</span>
          </button>
          <button type="button" data-legacy-click="exportErpDatevCsv()" className="px-3 py-1.5 rounded-xl bg-[var(--secondary)] hover:bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-spreadsheet w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="file-spreadsheet"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M8 13h2" /><path d="M14 13h2" /><path d="M8 17h2" /><path d="M14 17h2" /></svg>
            <span data-i18n="view.operations_erp.action_export_datev">DATEV EXTF</span>
          </button>
          <button type="button" data-legacy-click="resetErpOfferBuilder()" className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            <span data-i18n="view.operations_erp.action_new_offer">Neues Angebot</span>
          </button>
        </div>
      </div>
      <div id="erp-offers-list-container" className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-600 border border-indigo-500/20">ANG-2026-0001</span>
              <span className="text-xs font-bold text-[var(--foreground)]">Nordstern Digital AG</span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)]">sent</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
              Datum: 2026-11-01 · 2 Position(en) · Netto: 3290.00 €
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <div className="text-xs font-mono font-black text-[var(--foreground)]">3915.10 EUR</div>
              <div className="text-[10px] font-mono text-[var(--muted-foreground)]">inkl. USt.</div>
            </div>
            <button type="button" data-legacy-click="convertErpDocToInvoice('doc-offer-01')" className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shadow-xs">1-Klick → Rechnung</button>
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">RE-2026-0001</span>
              <span className="text-xs font-bold text-[var(--foreground)]">Nordstern Digital AG</span>
              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)]">booked</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
              Datum: 2026-11-01 · 1 Position(en) · Netto: 1450.00 €
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <div className="text-xs font-mono font-black text-[var(--foreground)]">1725.50 EUR</div>
              <div className="text-[10px] font-mono text-[var(--muted-foreground)]">inkl. USt.</div>
            </div>
            <button type="button" data-legacy-click="previewErpDocumentInStudio('doc-inv-01')" className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold text-[var(--foreground)] cursor-pointer">Beleg-PDF / Druck</button>
                   <button type="button" data-legacy-click="if(typeof openDocumentInTemplateEditor==='function') openDocumentInTemplateEditor('doc-inv-01','invoice')" className="px-2.5 py-1.5 rounded-lg bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/30 text-[11px] font-bold text-violet-600 dark:text-violet-400 cursor-pointer">Beleg-Editor</button>
                   <button type="button" data-legacy-click="downloadErpXRechnungXml('doc-inv-01')" className="px-2.5 py-1.5 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 border border-sky-500/30 text-[11px] font-bold text-sky-600 dark:text-sky-400 cursor-pointer">XRechnung XML</button>
                   <button type="button" data-legacy-click="downloadErpZugferdPdf('doc-inv-01')" className="px-2.5 py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/30 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 cursor-pointer">ZUGFeRD PDF</button>
          </div>
        </div>
      </div>
    </div>
    <div className="lg:col-span-5 h-full min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3 overflow-y-auto shadow-xs">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
        <div>
          <h3 data-i18n="view.operations_erp.builder_title" className="text-sm font-black text-[var(--foreground)]">Vorgang / Angebot erstellen</h3>
          <p data-i18n="view.operations_erp.builder_sub" className="text-[11px] text-[var(--muted-foreground)]">Kunde &amp; Artikel aus dem Stamm wählen</p>
        </div>
        <button data-i18n="view.operations_erp.action_save_doc" type="button" data-legacy-click="submitErpOfferDocument()" className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer shadow-xs">Beleg speichern</button>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label data-i18n="view.operations_erp.label_doc_type" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Belegtyp</label>
          <select id="erp-doc-type" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)]">
            <option data-i18n="view.operations_erp.opt_offer" value="offer">Angebot (ANG)</option>
            <option data-i18n="view.operations_erp.opt_order" value="order">Auftragsbestätigung (AB)</option>
            <option data-i18n="view.operations_erp.opt_invoice" value="invoice">Direkt-Rechnung (RE)</option>
          </select>
        </div>
        <div>
          <label data-i18n="view.operations_erp.label_recipient" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Empfänger / Adresse *</label>
          <select id="erp-doc-entity-select" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)]"><option value="ent-nordstern">Nordstern Digital AG (Debitor 10001)</option><option value="ent-weber">Kanzlei Dr. Weber &amp; Partner mbB (Debitor 10002)</option><option value="ent-hetzner">Hetzner Cloud Infrastructure GmbH (Lead)</option><option value="ent-alpencloud">AlpenCloud Swiss Systems AG (Lead)</option><option value="ent-velox">Velox MedTech Solutions GmbH (Lead)</option></select>
        </div>
        <div className="col-span-2 pt-2 border-t border-[var(--border)]">
          <div className="flex items-center justify-between mb-1.5">
            <span data-i18n="view.operations_erp.label_positions" className="text-[10px] font-mono uppercase font-bold text-[var(--foreground)]">Belegpositionen (aus Artikelstamm)</span>
            <button data-i18n="view.operations_erp.action_add_position" type="button" data-legacy-click="addErpDocBuilderLine()" className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold cursor-pointer">+ Position</button>
          </div>
          <div id="erp-doc-lines-builder" className="space-y-2"><div className="grid grid-cols-12 gap-1.5 items-center erp-builder-line">
      <select className="col-span-7 px-2 py-1 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] erp-line-item-select">
        <option value="itm-01" data-price="890">ART-1001 · Archon OS Enterprise Node (Monatslizenz) (890 €)</option><option value="itm-02" data-price="2400">ART-1002 · Onboarding &amp; Custom RAG-Vault Integration (2400 €)</option><option value="itm-03" data-price="1450">ART-1003 · Senior AI Solution Architect (Tagessatz) (1450 €)</option><option value="itm-04" data-price="3490">ART-1004 · Archon Edge AI Appliance (Local Inference Box) (3490 €)</option><option value="itm-05" data-price="490">ART-1005 · Archon Compliance &amp; EU AI-Act Shield (Abo) (490 €)</option>
      </select>
      <input type="number" step="1" value="1" className="col-span-3 px-2 py-1 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)] erp-line-qty" placeholder="Menge" />
      <button type="button" data-legacy-click="this.parentElement.remove()" className="col-span-2 px-2 py-1 rounded-lg bg-rose-500/10 text-rose-600 text-xs font-bold cursor-pointer">✕</button>
    </div></div>
        </div>
        <div className="col-span-2">
          <label data-i18n="view.operations_erp.label_notes" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Beleg-Notiz / Konditionen</label>
          <textarea data-i18n-placeholder="view.operations_erp.ph_notes" id="erp-doc-notes" rows={2} placeholder="Angebot gültig für 30 Tage..." className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"></textarea>
        </div>
      </div>
    </div>
  </div>
  <div id="ops-erp-view-pipeline" className="hidden flex-1 min-h-0 w-full flex flex-col gap-3 overflow-y-auto p-1">
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 shrink-0">
      <div className="rounded-2xl bg-[var(--card)] border border-[var(--border)] p-3.5 shadow-xs">
        <div data-i18n="view.operations_erp.pipe_lead_title" className="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">Lead &amp; Discovery (10–25%)</div>
        <div data-i18n="view.operations_erp.pipe_lead_value" className="text-lg font-black text-[var(--foreground)] mt-1">Qualifizierung</div>
        <div data-i18n="view.operations_erp.pipe_lead_sub" className="text-xs text-[var(--muted-foreground)] mt-0.5">LinkedIn-Leads &amp; Erstgespräche</div>
      </div>
      <div className="rounded-2xl bg-[var(--card)] border border-[var(--border)] p-3.5 shadow-xs">
        <div data-i18n="view.operations_erp.pipe_proposal_title" className="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">Proposal / Angebot (50%)</div>
        <div id="erp-pipe-offers-count" className="text-lg font-black text-indigo-600 dark:text-indigo-400 mt-1">1 aktive Angebote</div>
        <div data-i18n="view.operations_erp.pipe_proposal_sub" className="text-xs text-[var(--muted-foreground)] mt-0.5">Automatisch aus ANG-Belegen</div>
      </div>
      <div className="rounded-2xl bg-[var(--card)] border border-[var(--border)] p-3.5 shadow-xs">
        <div data-i18n="view.operations_erp.pipe_won_title" className="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">Closed Won / Gebucht (100%)</div>
        <div id="erp-pipe-won-volume" className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">1725.50 EUR brutto</div>
        <div data-i18n="view.operations_erp.pipe_won_sub" className="text-xs text-[var(--muted-foreground)] mt-0.5">Realisierter Rechnungsumsatz</div>
      </div>
      <div className="rounded-2xl bg-[var(--card)] border border-[var(--border)] p-3.5 shadow-xs flex flex-col justify-between">
        <div data-i18n="view.operations_erp.pipe_quick_title" className="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">Schnell-Aktion</div>
        <button data-i18n="view.operations_erp.action_calc_offer" type="button" data-legacy-click="switchErpOpsSubTab('offers')" className="mt-2 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer">Angebot kalkulieren →</button>
      </div>
    </div>
    <div id="erp-pipeline-leads-list" className="flex-1 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 space-y-2 overflow-y-auto">
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-[var(--foreground)]">Nordstern Digital AG <span className="text-[10px] font-mono text-amber-500">★★★★★</span></div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Bestandskunde / Won (100%) · Hamburg · 2 Beleg(e)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-[var(--foreground)]">5640.60 EUR</span>
            <button type="button" data-legacy-click="setTab('addresses'); selectErpAddress('ent-nordstern');" className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold cursor-pointer">Akte öffnen</button>
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-[var(--foreground)]">Kanzlei Dr. Weber &amp; Partner mbB <span className="text-[10px] font-mono text-amber-500">★★★★★</span></div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Bestandskunde / Won (100%) · München · 0 Beleg(e)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-[var(--foreground)]">0.00 EUR</span>
            <button type="button" data-legacy-click="setTab('addresses'); selectErpAddress('ent-weber');" className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold cursor-pointer">Akte öffnen</button>
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-[var(--foreground)]">Hetzner Cloud Infrastructure GmbH <span className="text-[10px] font-mono text-amber-500">★★★★★</span></div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Infrastruktur-Partner · Gunzenhausen · 0 Beleg(e)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-[var(--foreground)]">0.00 EUR</span>
            <button type="button" data-legacy-click="setTab('addresses'); selectErpAddress('ent-hetzner');" className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold cursor-pointer">Akte öffnen</button>
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-[var(--foreground)]">AlpenCloud Swiss Systems AG <span className="text-[10px] font-mono text-amber-500">★★★★☆</span></div>
            <div className="text-[11px] text-[var(--muted-foreground)]">Infrastruktur-Partner · Zürich · 0 Beleg(e)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-[var(--foreground)]">0.00 EUR</span>
            <button type="button" data-legacy-click="setTab('addresses'); selectErpAddress('ent-alpencloud');" className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold cursor-pointer">Akte öffnen</button>
          </div>
        </div>
        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-bold text-[var(--foreground)]">Velox MedTech Solutions GmbH <span className="text-[10px] font-mono text-amber-500">★★★★☆</span></div>
            <div className="text-[11px] text-[var(--muted-foreground)]">LinkedIn Lead / Discovery (25%) · München · 0 Beleg(e)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-[var(--foreground)]">0.00 EUR</span>
            <button type="button" data-legacy-click="setTab('addresses'); selectErpAddress('ent-velox');" className="px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-[11px] font-semibold cursor-pointer">Akte öffnen</button>
          </div>
        </div>
      </div>
  </div>
  <div id="ops-erp-view-contracts" className="hidden flex-1 min-h-0 w-full bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3 overflow-y-auto">
    <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
      <div>
        <h3 data-i18n="view.operations_erp.contracts_title" className="text-sm font-black text-[var(--foreground)]">Vertrags- &amp; Fristenmanagement (SLA / Abo / NDA)</h3>
        <p data-i18n="view.operations_erp.contracts_sub" className="text-xs text-[var(--muted-foreground)]">Kündigungsfristen-Überwachung und direkte Dokumentenerstellung mit Adressen aus dem Stamm</p>
      </div>
      <button data-i18n="view.operations_erp.action_new_contract" type="button" data-legacy-click="setTab('corporate'); if(typeof switchCorporateSubTab==='function') switchCorporateSubTab('templates');" className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer">NDA / Vertrag im Studio erstellen</button>
    </div>
    <div id="erp-contracts-overview-box" className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span data-i18n="view.operations_erp.contract_1_title" className="text-xs font-bold text-[var(--foreground)]">Archon Enterprise Rahmenvertrag (SLA)</span>
          <span data-i18n="view.operations_erp.contract_status_active" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600">AKTIV</span>
        </div>
        <div data-i18n="view.operations_erp.contract_1_meta" className="text-xs text-[var(--muted-foreground)]">Partner: Nordstern Digital AG (Debitor 10001) · Laufzeit: 12 Monate · Kündigungsfrist: 30 Tage</div>
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span data-i18n="view.operations_erp.contract_2_title" className="text-xs font-bold text-[var(--foreground)]">Dedicated Server &amp; GPU Cluster Hosting</span>
          <span data-i18n="view.operations_erp.contract_supplier" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-500/10 text-sky-600">LIEFERANT</span>
        </div>
        <div data-i18n="view.operations_erp.contract_2_meta" className="text-xs text-[var(--muted-foreground)]">Partner: Hetzner Cloud Infrastructure GmbH (Kreditor 70001) · Abrechnung: Monatlich</div>
      </div>
    </div>
  </div>
  </div>
  <div id="erp-bank-import-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="erp-bank-import-modal-heading-oef5a">
    <div className="w-full max-w-3xl max-h-[90vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-landmark w-4 h-4 text-sky-500" data-lucide-rendered="landmark"><path d="M10 18v-7" /><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z" /><path d="M14 18v-7" /><path d="M18 18v-7" /><path d="M3 22h18" /><path d="M6 18v-7" /></svg>
          <h3 data-i18n="view.operations_erp.bank_modal_title" className="text-sm font-bold text-[var(--foreground)]" id="erp-bank-import-modal-heading-oef5a">Bankkonten-Import &amp; OPOS-Zahlungsabgleich</h3>
        </div>
        <button type="button" data-legacy-click="closeErpBankImportModal()" className="p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="p-4 flex-1 min-h-0 overflow-y-auto space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p data-i18n="view.operations_erp.bank_modal_desc" className="text-[11px] text-[var(--muted-foreground)]">Importiert ISO 20022 CAMT.053 (.xml), SWIFT MT940 (.sta) oder Bank-CSV und gleicht automatisch mit offenen Ausgangsrechnungen ab.</p>
          <label className="px-3 py-1.5 rounded-lg bg-[var(--secondary)] hover:bg-[var(--card)] border border-[var(--border)] text-xs font-bold cursor-pointer flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload w-3.5 h-3.5 text-sky-500" data-lucide-rendered="upload"><path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /></svg>
            <span data-i18n="view.operations_erp.bank_select_file">Datei laden (.xml / .sta / .csv)</span>
            <input type="file" id="erp-bank-file-input" accept=".xml,.sta,.txt,.csv" className="hidden" data-legacy-change="handleErpBankFileSelect(event)" />
          </label>
        </div>
        <textarea id="erp-bank-raw-input" rows={5} data-i18n-placeholder="view.operations_erp.bank_ph_content" placeholder="CAMT.053 XML, MT940 (:61:/:86:) oder CSV-Umsätze hier einfügen..." className="w-full p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] font-mono text-[11px] text-[var(--foreground)]"></textarea>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" id="erp-bank-auto-paid" />
            <span data-i18n="view.operations_erp.bank_auto_paid">Sichere Treffer (Konfidenz ≥ 90 %) automatisch als bezahlt verbuchen</span>
          </label>
          <button type="button" data-legacy-click="submitErpBankImport()" className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer">
            <span data-i18n="view.operations_erp.bank_run_import">Umsätze importieren &amp; abgleichen</span>
          </button>
        </div>
        <div id="erp-bank-import-summary" className="hidden p-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-mono"></div>
        <div className="border-t border-[var(--border)] pt-3">
          <div data-i18n="view.operations_erp.bank_tx_heading" className="text-[11px] font-mono font-bold uppercase text-[var(--muted-foreground)] mb-2">Importierte Bankumsätze &amp; OPOS-Zuordnung</div>
          <div id="erp-bank-tx-list" className="space-y-1.5 max-h-60 overflow-y-auto pr-1"></div>
        </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
