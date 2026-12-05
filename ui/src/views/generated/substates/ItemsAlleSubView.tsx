// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ItemsAlleSubView() {
  return (
    <>
<div id="view-items" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="items-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 id="items-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Artikel &amp; Leistungen — Gesamtkatalog</h2>
          <button type="button" data-legacy-click="openContextHelp('items')" title="Hilfe zu Artikel &amp; Leistungen" data-i18n-title="view.items.title_help" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="erp-items-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">5 von 5 Artikeln</span>
        </div>
        <p id="items-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Dienstleistungen, Pauschalen, SaaS-Lizenzen &amp; Produkte inkl. VK/EK-Margenkalkulation und Lieferantenzuordnung</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="items-subtab-btn-all" data-legacy-click="setItemsTypeFilter('all')" className="items-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/overview.png" alt="Alle" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="items-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none" data-i18n="view.items.tab_all">Alle</span>
      </button>
      <button type="button" id="items-subtab-btn-service" data-legacy-click="setItemsTypeFilter('service')" className="items-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/skills.png" alt="Services" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="items-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.items.tab_service">Zeit/Service</span>
      </button>
      <button type="button" id="items-subtab-btn-saas" data-legacy-click="setItemsTypeFilter('saas')" className="items-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/live.png" alt="SaaS" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="items-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.items.tab_saas">SaaS/Abo</span>
      </button>
      <button type="button" id="items-subtab-btn-product" data-legacy-click="setItemsTypeFilter('product')" className="items-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/endprodukte.png" alt="Produkte" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span className="items-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none" data-i18n="view.items.tab_products">Produkte</span>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full p-2 grid grid-cols-1 lg:grid-cols-12 gap-2 overflow-hidden">
    <div className="lg:col-span-7 h-full min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 flex flex-col gap-2.5 overflow-hidden shadow-xs">
      <div id="erp-items-mode-banner" className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between gap-2 text-[11px] font-mono shrink-0">
        <span id="erp-items-mode-label" className="font-bold text-emerald-700 dark:text-emerald-400" data-i18n="view.items.mode_label">Kategorie: Gesamtkatalog (Alle Typen)</span>
        <span id="erp-items-mode-kpi" className="text-[var(--muted-foreground)]">5 Positionen · Ø Marge 79.2% · Volumen 8720.00 €</span>
      </div>
      <div className="flex items-center justify-between gap-2 shrink-0">
        <input type="text" id="erp-items-search" data-legacy-input="onErpItemsSearchInput()" placeholder="Suche nach ART-1001, Bezeichnung, Kategorie..." data-i18n-placeholder="view.items.ph_search" className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500" />
        <button type="button" data-legacy-click="createNewErpItem()" className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
          <span data-i18n="view.items.new_item">Neuer Artikel</span>
        </button>
      </div>
      <div id="erp-items-list-container" className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
        <div data-legacy-click="selectErpItem('itm-01'); openErpItemDrawer('itm-01')" className="p-3 rounded-xl border border-emerald-500 bg-emerald-500/10 shadow-xs transition cursor-pointer flex items-center justify-between gap-3 group">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">ART-1001</span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">SaaS/Abo</span>
              <span className="text-xs font-bold text-[var(--foreground)] truncate">Archon OS Enterprise Node (Monatslizenz)</span>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">(Monat)</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Dedizierter Agentic-OS-Cluster inkl. 57 Expertenprofilen, OmniRoute-Gateway &amp; Security-Guard.</div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">Lieferant: Hetzner Cloud Infrastructure GmbH</span>
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
            <div className="text-xs font-mono font-black text-[var(--foreground)]">890.00 EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span></div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Marge: +745.00 € (83.7%)</div>
            <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">Öffnen (VARIO) →</span>
          </div>
        </div>
        <div data-legacy-click="selectErpItem('itm-02'); openErpItemDrawer('itm-02')" className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60 transition cursor-pointer flex items-center justify-between gap-3 group">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">ART-1002</span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">Pauschale</span>
              <span className="text-xs font-bold text-[var(--foreground)] truncate">Onboarding &amp; Custom RAG-Vault Integration</span>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">(Pauschal)</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Schlüsselfertige Einrichtung des Mandanten-Wissensspeichers, DSGVO-Rollenkonzept und Team-Einweisung.</div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
            <div className="text-xs font-mono font-black text-[var(--foreground)]">2400.00 EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span></div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Marge: +2000.00 € (83.3%)</div>
            <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">Öffnen (VARIO) →</span>
          </div>
        </div>
        <div data-legacy-click="selectErpItem('itm-03'); openErpItemDrawer('itm-03')" className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60 transition cursor-pointer flex items-center justify-between gap-3 group">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">ART-1003</span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">Zeit/Service</span>
              <span className="text-xs font-bold text-[var(--foreground)] truncate">Senior AI Solution Architect (Tagessatz)</span>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">(Tag)</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Architekturberatung, Prompt-Engineering nach ASD-STE100 und Custom-Skill-Entwicklung.</div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
            <div className="text-xs font-mono font-black text-[var(--foreground)]">1450.00 EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span></div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Marge: +1450.00 € (100%)</div>
            <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">Öffnen (VARIO) →</span>
          </div>
        </div>
        <div data-legacy-click="selectErpItem('itm-04'); openErpItemDrawer('itm-04')" className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60 transition cursor-pointer flex items-center justify-between gap-3 group">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">ART-1004</span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">Produkt/HW</span>
              <span className="text-xs font-bold text-[var(--foreground)] truncate">Archon Edge AI Appliance (Local Inference Box)</span>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">(Stk.)</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Vorkonfigurierter Edge-Server (64 GB Unified Memory, NVMe RAID) für 100% lokale Air-Gapped LLMs.</div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">Lieferant: AlpenCloud Swiss Systems AG</span>
              <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">Lagerbestand: 4 Stk.</span>
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
            <div className="text-xs font-mono font-black text-[var(--foreground)]">3490.00 EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span></div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Marge: +1340.00 € (38.4%)</div>
            <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">Öffnen (VARIO) →</span>
          </div>
        </div>
        <div data-legacy-click="selectErpItem('itm-05'); openErpItemDrawer('itm-05')" className="p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60 transition cursor-pointer flex items-center justify-between gap-3 group">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)]">ART-1005</span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">SaaS/Abo</span>
              <span className="text-xs font-bold text-[var(--foreground)] truncate">Archon Compliance &amp; EU AI-Act Shield (Abo)</span>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]">(Monat)</span>
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)] truncate mt-0.5">Laufende regulatorische Überwachung, Audit-Trail-Zertifizierung und ISO-13485/27001 Dossier-Generator.</div>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            </div>
          </div>
          <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
            <div className="text-xs font-mono font-black text-[var(--foreground)]">490.00 EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span></div>
            <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">Marge: +445.00 € (90.8%)</div>
            <span className="text-[10.5px] font-mono text-indigo-500 group-hover:underline font-semibold mt-0.5">Öffnen (VARIO) →</span>
          </div>
        </div>
      </div>
    </div>
    <div className="lg:col-span-5 h-full min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl p-4 flex flex-col gap-3 overflow-y-auto shadow-xs">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
        <div>
          <h3 id="erp-item-editor-title" className="text-sm font-black text-[var(--foreground)]" data-i18n="view.items.editor_title">Artikel-Details &amp; Kalkulation</h3>
          <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="view.items.editor_hint">Texte &amp; Preise werden direkt in Angebote/Rechnungen übernommen</p>
        </div>
        <button type="button" data-legacy-click="saveCurrentErpItem()" className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer shadow-xs">
          <span data-i18n="view.items.save">Speichern</span>
        </button>
      </div>
      <input type="hidden" id="erp-itm-id" value="itm-01" />
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_item_no">Artikel-Nr.</label>
          <input type="text" id="erp-itm-no" placeholder="Auto (ART-1001+)" data-i18n-placeholder="view.items.ph_item_no" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]" />
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_item_type">Artikel-Typ</label>
          <select id="erp-itm-type" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]">
            <option value="service" data-i18n="view.items.opt_type_service">Dienstleistung / Zeitsatz</option>
            <option value="flat_rate" data-i18n="view.items.opt_type_flat">Pauschale / Werkvertrag</option>
            <option value="saas" data-i18n="view.items.opt_type_saas">SaaS / Wiederkehrendes Abo</option>
            <option value="product" data-i18n="view.items.opt_type_product">Physisches Produkt / Hardware</option>
          </select>
        </div>
        <div className="col-span-2">
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_designation">Bezeichnung / Titel *</label>
          <input type="text" id="erp-itm-title" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-semibold text-[var(--foreground)]" />
        </div>
        <div className="col-span-2">
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_long_desc">Langbeschreibung (für Angebot &amp; Rechnung)</label>
          <textarea id="erp-itm-desc" rows={3} className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"></textarea>
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_category">Kategorie</label>
          <input type="text" id="erp-itm-category" placeholder="Consulting, SaaS, Hardware..." data-i18n-placeholder="view.items.ph_category" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]" />
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_unit_interval">Einheit &amp; Intervall</label>
          <div className="flex gap-1.5">
            <select id="erp-itm-unit" className="w-1/2 px-2 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]">
              <option value="Std." data-i18n="view.items.unit_hours">Std.</option>
              <option value="Tag" data-i18n="view.items.unit_day">Tag</option>
              <option value="Pauschal" data-i18n="view.items.unit_flat">Pauschal</option>
              <option value="Monat" data-i18n="view.items.unit_month">Monat</option>
              <option value="Stk." data-i18n="view.items.unit_pieces">Stk.</option>
            </select>
            <select id="erp-itm-interval" className="w-1/2 px-2 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]">
              <option value="one_off" data-i18n="view.items.interval_once">Einmalig</option>
              <option value="monthly" data-i18n="view.items.interval_monthly">Monatlich</option>
              <option value="yearly" data-i18n="view.items.interval_yearly">Jährlich</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_sales_price">VK-Preis Netto (EUR)</label>
          <input type="number" step="0.01" id="erp-itm-vk" data-legacy-input="updateLiveItemMargin()" value="0.00" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-mono font-bold text-[var(--foreground)]" />
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_purchase_price">EK-Preis Netto (EUR)</label>
          <input type="number" step="0.01" id="erp-itm-ek" data-legacy-input="updateLiveItemMargin()" value="0.00" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]" />
        </div>
        <div className="col-span-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 flex items-center justify-between">
          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300" data-i18n="view.items.margin_label">Kalkulierter Deckungsbeitrag (Marge):</span>
          <span id="erp-itm-margin-display" className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400">745.00 EUR (83.7%)</span>
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_vat_rate">USt-Satz (%)</label>
          <select id="erp-itm-tax" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]">
            <option value="19.0" data-i18n="view.items.opt_tax_19">19% Regelsteuersatz</option>
            <option value="7.0" data-i18n="view.items.opt_tax_7">7% Ermäßigt</option>
            <option value="0.0" data-i18n="view.items.opt_tax_0">0% Steuerfrei</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="view.items.field_supplier">Hauptlieferant (Kreditor)</label>
          <select id="erp-itm-supplier" className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"><option value="">-- Eigenleistung / Kein Lieferant --</option><option value="ent-hetzner">Hetzner Cloud Infrastructure GmbH (70001)</option><option value="ent-alpencloud">AlpenCloud Swiss Systems AG (70002)</option></select>
        </div>
        <div className="col-span-2 pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)] cursor-pointer">
            <input type="checkbox" id="erp-itm-track-inv" className="rounded" />
            <span data-i18n="view.items.track_inventory">Lagerbestand führen</span>
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="view.items.stock_label">Bestand:</span>
            <input type="number" step="1" id="erp-itm-stock" value="0" className="w-16 px-2 py-1 rounded-lg bg-[var(--secondary)] border border-[var(--border)] text-xs font-mono text-[var(--foreground)]" />
          </div>
        </div>
      </div>
    </div>
  </div>
  <div id="erp-item-drawer" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) closeErpItemDrawer()" className="hidden fixed inset-0 flex items-stretch justify-center px-4 md:px-8 font-sans overflow-hidden py-0 cursor-pointer archon-z-backdrop archon-modal-shade" aria-hidden="true" aria-labelledby="erp-item-drawer-title">
    <div data-legacy-click="event.stopPropagation()" className="w-full max-w-[1250px] h-screen max-h-screen border-x flex flex-col overflow-hidden shadow-2xl relative bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 cursor-default">
      <div className="h-20 px-6 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0 max-w-[320px] shrink-0">
          <div id="erp-item-drawer-icon" className="w-12 h-12 rounded-2xl overflow-hidden border-2 border-indigo-500/40 shadow-sm shrink-0 flex items-center justify-center bg-indigo-500/10 text-indigo-600 font-bold font-mono text-xl">
            📦
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 id="erp-item-drawer-title" className="text-base font-black tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                Artikelbezeichnung
              </h2>
              <span id="erp-item-drawer-type-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-600 border border-indigo-500/25 shrink-0">
                Service
              </span>
            </div>
            <p id="erp-item-drawer-no" className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
              Art-Nr: ART-1001
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 shrink-0">
          <button type="button" data-legacy-click="switchItemDrawerTab('stammdaten')" id="itm-tabbtn-stammdaten" className="itm-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-xs cursor-pointer">
            <span>📦</span>
            <span data-i18n="view.items.drawer_tab_master">Stammdaten</span>
          </button>
          <button type="button" data-legacy-click="switchItemDrawerTab('preise')" id="itm-tabbtn-preise" className="itm-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer">
            <span>💰</span>
            <span data-i18n="view.items.drawer_tab_prices">Preise &amp; Staffeln</span>
          </button>
          <button type="button" data-legacy-click="switchItemDrawerTab('bestand')" id="itm-tabbtn-bestand" className="itm-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer">
            <span>⚙️</span>
            <span data-i18n="view.items.drawer_tab_stock">Bestand &amp; Konditionen</span>
          </button>
          <button type="button" data-legacy-click="switchItemDrawerTab('historie')" id="itm-tabbtn-historie" className="itm-tab-btn px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer">
            <span>📊</span>
            <span data-i18n="view.items.drawer_tab_history">Verkaufshistorie</span>
          </button>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" data-legacy-click="closeErpItemDrawer()" className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700 transition cursor-pointer text-xl font-bold leading-none shadow-xs border border-zinc-200 dark:border-zinc-700" title="Schließen (Esc oder Klick außerhalb)" data-i18n-title="view.items.close_title">
            ✕
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        <div id="itm-view-stammdaten" className="itm-subview flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_item_no">Artikelnummer *</label>
              <input type="text" id="drw-itm-no" className="w-full px-3 py-2 border rounded-lg text-xs font-mono font-bold bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800" />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_item_type">Artikel-Typ</label>
              <select id="drw-itm-type" data-legacy-change="onItemTypeChange(this.value)" className="w-full px-3 py-2 border rounded-lg text-xs font-semibold bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800">
                <option value="service" data-i18n="view.items.drw_opt_type_service">💼 Dienstleistung / Zeitsatz</option>
                <option value="flat_rate" data-i18n="view.items.drw_opt_type_flat">📦 Pauschale / Werkvertrag</option>
                <option value="saas" data-i18n="view.items.drw_opt_type_saas">☁️ SaaS / Wiederkehrendes Abo</option>
                <option value="product" data-i18n="view.items.drw_opt_type_product">🏷️ Physisches Produkt / Hardware</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.field_ean">EAN / Barcode / GTIN</label>
              <input type="text" id="drw-itm-ean" placeholder="4260123456789" className="w-full px-3 py-2 border rounded-lg text-xs font-mono bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800" />
            </div>
            <div className="md:col-span-8">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_title">Bezeichnung / Artikeltitel *</label>
              <input type="text" id="drw-itm-title" placeholder="z. B. Senior AI Architecture Consulting" data-i18n-placeholder="view.items.ph_drw_title" className="w-full px-3 py-2 border rounded-lg text-sm font-bold bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800" />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_category">Warengruppe / Kategorie</label>
              <input type="text" id="drw-itm-category" placeholder="Consulting, Cloud, Lizenz..." data-i18n-placeholder="view.items.ph_drw_category" className="w-full px-3 py-2 border rounded-lg text-xs bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800" />
            </div>
            <div className="md:col-span-12">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_desc">Langbeschreibung (Belegtext für Angebote &amp; Rechnungen)</label>
              <textarea id="drw-itm-desc" rows={4} placeholder="Detaillierter Leistungsumfang, der automatisch in Angebote gedruckt wird..." data-i18n-placeholder="view.items.ph_drw_desc" className="w-full p-3 border rounded-lg text-xs leading-relaxed bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800 font-mono"></textarea>
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_unit">Einheit</label>
              <select id="drw-itm-unit" className="w-full px-3 py-2 border rounded-lg text-xs bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800">
                <option value="Std." data-i18n="view.items.drw_unit_hours">Stunde(n) (Std.)</option>
                <option value="Tag" data-i18n="view.items.drw_unit_days">Tag(e)</option>
                <option value="Pauschal" data-i18n="view.items.drw_unit_flat">Pauschale</option>
                <option value="Monat" data-i18n="view.items.drw_unit_months">Monat(e)</option>
                <option value="Jahr" data-i18n="view.items.drw_unit_years">Jahr(e)</option>
                <option value="Stk." data-i18n="view.items.drw_unit_pieces">Stück (Stk.)</option>
              </select>
            </div>
            <div className="md:col-span-6">
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-1.5" data-i18n="view.items.drw_field_interval">Abrechnungs-Intervall</label>
              <select id="drw-itm-interval" className="w-full px-3 py-2 border rounded-lg text-xs bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-800">
                <option value="one_off" data-i18n="view.items.drw_interval_once">Einmalige Leistung</option>
                <option value="monthly" data-i18n="view.items.drw_interval_monthly">Wiederkehrend Monatlich</option>
                <option value="yearly" data-i18n="view.items.drw_interval_yearly">Wiederkehrend Jährlich</option>
              </select>
            </div>
          </div>
        </div>
        <div id="itm-view-preise" className="itm-subview hidden flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400" data-i18n="view.items.drw_prices_title">Verkaufspreis &amp; Marge</h4>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_sales_price">Standard-VK Netto (€) *</label>
                <input type="number" step="0.01" id="drw-itm-vk" data-legacy-input="updateDrawerItemMargin()" className="w-full px-3 py-2 border rounded-lg text-sm font-mono font-bold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_purchase_price">Einkaufspreis Netto (€)</label>
                <input type="number" step="0.01" id="drw-itm-ek" data-legacy-input="updateDrawerItemMargin()" className="w-full px-3 py-2 border rounded-lg text-sm font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                <span className="block text-[10px] uppercase font-bold text-emerald-800 dark:text-emerald-300" data-i18n="view.items.drw_margin_label">Kalkulierter Rohertrag:</span>
                <span id="drw-itm-margin-text" className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400">0.00 € (0.0%)</span>
              </div>
            </div>
            <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400" data-i18n="view.items.drw_tax_title">Umsatzsteuer &amp; Fibu-Konto</h4>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_vat_rate">MwSt-Satz</label>
                <select id="drw-itm-tax" className="w-full px-3 py-2 border rounded-lg text-xs font-semibold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                  <option value="19.0" data-i18n="view.items.opt_tax_19">19% Regelsteuersatz</option>
                  <option value="7.0" data-i18n="view.items.opt_tax_7_full">7% Ermäßigter Satz</option>
                  <option value="0.0" data-i18n="view.items.opt_tax_0_full">0% Steuerbefreit (§ 4 UStG)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_account">Erlöskonto (SKR03 / SKR04)</label>
                <input type="text" id="drw-itm-account" placeholder="8400 (SKR03) / 4400 (SKR04)" className="w-full px-3 py-2 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
              </div>
            </div>
            <div className="p-4 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400" data-i18n="view.items.drw_scales_title">Mengen- &amp; Staffelpreise (VARIO)</h4>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                  <span data-i18n="view.items.scale_1">Ab 1 Stk. / Std.</span>
                  <span id="drw-scale-1" className="font-bold" data-i18n="view.items.scale_1_value">100 % (Basis)</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                  <span data-i18n="view.items.scale_5">Ab 5 Stk. / 10 Std.</span>
                  <span className="font-bold text-emerald-600" data-i18n="view.items.scale_5_value">- 5 % Rabatt</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                  <span data-i18n="view.items.scale_20">Ab 20 Stk. / Großkunde</span>
                  <span className="font-bold text-emerald-600" data-i18n="view.items.scale_20_value">- 15 % Rabatt</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="itm-view-bestand" className="itm-subview hidden flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-5 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                <span>📦</span><span data-i18n="view.items.drw_stock_title">Lagerbestand &amp; Disposition (VARIO)</span>
              </h4>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="drw-itm-track-inv" className="rounded w-4 h-4 text-indigo-600" />
                <label htmlFor="drw-itm-track-inv" className="text-xs font-bold text-zinc-900 dark:text-zinc-100" data-i18n="view.items.drw_track_inventory">Bestandsführung aktivieren</label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_stock">Physischer Bestand</label>
                  <input type="number" id="drw-itm-stock" placeholder="0" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono font-bold bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_min_stock">Meldebestand</label>
                  <input type="number" id="drw-itm-min-stock" placeholder="5" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_bin">Lagerort</label>
                  <input type="text" id="drw-itm-bin" placeholder="Regal A-04" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.field_supplier">Hauptlieferant (Kreditor)</label>
                <select id="drw-itm-supplier" className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                  <option value="" data-i18n="view.items.opt_no_supplier">-- Eigenleistung / Kein Lieferant --</option>
                </select>
              </div>
            </div>
            <div className="p-5 border rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                <span>☁️</span><span data-i18n="view.items.drw_saas_title">SaaS &amp; Service-Spezifika</span>
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_seats">User- / Seat-Limit</label>
                  <input type="number" id="drw-itm-seats" placeholder="Unbegrenzt" data-i18n-placeholder="view.items.ph_seats" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_cancel_months">Kündigungsfrist (Monate)</label>
                  <input type="number" id="drw-itm-cancel-months" placeholder="3" className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1" data-i18n="view.items.drw_field_seniority">Qualifikationslevel / Berater-Seniorität</label>
                <select id="drw-itm-seniority" className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700">
                  <option value="lead" data-i18n="view.items.opt_seniority_lead">Principal / Lead Architect</option>
                  <option value="senior" data-i18n="view.items.opt_seniority_senior">Senior Engineer / Consultant</option>
                  <option value="regular" data-i18n="view.items.opt_seniority_regular">Professional / Developer</option>
                </select>
              </div>
            </div>
          </div>
        </div>
        <div id="itm-view-historie" className="itm-subview hidden flex-1 min-h-0 flex flex-col p-6 overflow-hidden space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
            <h3 className="text-sm font-bold font-sans" data-i18n="view.items.history_title">Belegverwendung dieses Artikels</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600" data-i18n="view.items.history_badge">VARIO Absatzhistorie</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto border rounded-xl border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60">
            <table className="w-full text-left text-xs font-sans">
              <thead className="bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-mono text-[10px] uppercase sticky top-0">
                <tr>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_doc_no">Beleg-Nr.</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_type">Typ</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_customer">Kunde / Empfänger</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_qty">Menge</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_unit_price">Einzelpreis</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_total_net">Gesamt Netto</th>
                  <th className="py-2.5 px-3" data-i18n="view.items.th_date">Datum</th>
                </tr>
              </thead>
              <tbody id="drw-itm-history-tbody" className="divide-y divide-zinc-200 dark:divide-zinc-800 font-mono">
                <tr>
                  <td className="py-3 px-3 font-bold text-zinc-900 dark:text-zinc-100">ANG-2026-0842</td>
                  <td className="py-3 px-3"><span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700" data-i18n="view.items.doc_type_quote">Angebot</span></td>
                  <td className="py-3 px-3">Nordstern Digital AG</td>
                  <td className="py-3 px-3">10 Std.</td>
                  <td className="py-3 px-3">180,00 €</td>
                  <td className="py-3 px-3 font-bold">1.800,00 €</td>
                  <td className="py-3 px-3 text-zinc-500">24.10.2026</td>
                </tr>
                <tr>
                  <td className="py-3 px-3 font-bold text-zinc-900 dark:text-zinc-100">AB-2026-0199</td>
                  <td className="py-3 px-3"><span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700" data-i18n="view.items.doc_type_order">Auftrag</span></td>
                  <td className="py-3 px-3">Bormann Bioscience</td>
                  <td className="py-3 px-3">40 Std.</td>
                  <td className="py-3 px-3">180,00 €</td>
                  <td className="py-3 px-3 font-bold">7.200,00 €</td>
                  <td className="py-3 px-3 text-zinc-500">12.09.2026</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="p-4 border-t flex-shrink-0 flex justify-between items-center bg-zinc-50 dark:bg-zinc-800/50 border-zinc-200 dark:border-zinc-800">
        <button type="button" data-legacy-click="deleteCurrentErpItem()" className="p-2 rounded-xl text-rose-500 hover:text-rose-700 hover:bg-rose-500/10 transition cursor-pointer text-lg leading-none" title="Artikel archivieren / löschen" data-i18n-title="view.items.delete_title">
          🗑️
        </button>
        <div className="flex items-center gap-3">
          <button type="button" data-legacy-click="closeErpItemDrawer()" className="px-4 py-2 rounded-lg text-xs font-mono font-bold border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer">
            <span data-i18n="view.items.cancel">Abbrechen</span>
          </button>
          <button type="button" id="drw-btn-save-item" data-legacy-click="saveErpItemFromDrawer()" className="px-5 py-2 rounded-lg bg-zinc-900 hover:bg-black dark:bg-white dark:hover:bg-zinc-100 text-white dark:text-zinc-900 font-bold text-xs transition shadow-md flex items-center gap-2 cursor-pointer">
            <span>💾</span>
            <span data-i18n="view.items.save_item">Artikel speichern</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
