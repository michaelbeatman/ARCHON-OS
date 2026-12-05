// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ErpBankImportModalView() {
  return (
    <>
<div id="erp-bank-import-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="erp-bank-import-modal-heading-iuv50">
    <div className="w-full max-w-3xl max-h-[90vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-landmark w-4 h-4 text-sky-500" data-lucide-rendered="landmark"><path d="M10 18v-7" /><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z" /><path d="M14 18v-7" /><path d="M18 18v-7" /><path d="M3 22h18" /><path d="M6 18v-7" /></svg>
          <h3 data-i18n="view.operations_erp.bank_modal_title" className="text-sm font-bold text-[var(--foreground)]" id="erp-bank-import-modal-heading-iuv50">Bankkonten-Import &amp; OPOS-Zahlungsabgleich</h3>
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
    </>
  );
}
