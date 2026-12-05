// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ErpItemDrawerView() {
  return (
    <>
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
    </>
  );
}
