// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ModalCreateInvoiceView() {
  return (
    <>
<div id="modal-create-invoice" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-create-invoice-heading-wkn3h">
    <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xl p-5 space-y-4">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2" id="modal-create-invoice-heading-wkn3h">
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
    </>
  );
}
