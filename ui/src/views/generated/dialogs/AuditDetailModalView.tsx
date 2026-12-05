// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function AuditDetailModalView() {
  return (
    <>
<div id="audit-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="audit-modal-title">
  <div className="w-full max-w-2xl bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
    <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--card)]">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-4 h-4" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
        </div>
        <div>
          <h3 id="audit-modal-title" className="text-sm font-bold font-mono text-[var(--foreground)]">Audit Block #--</h3>
          <p data-i18n="view.log_stream.audit_modal_proof" className="text-[11px] font-mono text-[var(--muted-foreground)]">Kryptografischer Revisionsnachweis (GoBD / ISO 27001)</p>
        </div>
      </div>
      <button data-legacy-click="closeAuditDetailModal()" className="w-7 h-7 rounded-lg hover:bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
      </button>
    </div>
    <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar text-xs font-mono">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-[var(--background)] border border-[var(--border)]">
        <div>
          <span data-i18n="view.log_stream.audit_modal_category" className="text-[10px] uppercase text-[var(--muted-foreground)] block">Kategorie</span>
          <span id="audit-modal-cat" className="font-bold text-[var(--foreground)] mt-0.5 inline-block px-1.5 py-0.5 rounded bg-[var(--secondary)]">--</span>
        </div>
        <div>
          <span data-i18n="view.log_stream.audit_modal_action" className="text-[10px] uppercase text-[var(--muted-foreground)] block">Aktion</span>
          <span id="audit-modal-action" className="font-bold text-[var(--foreground)] mt-0.5 block truncate">--</span>
        </div>
        <div>
          <span data-i18n="view.log_stream.audit_modal_initiator" className="text-[10px] uppercase text-[var(--muted-foreground)] block">Initiator</span>
          <span id="audit-modal-agent" className="font-bold text-sky-600 dark:text-sky-400 mt-0.5 block truncate">--</span>
        </div>
        <div>
          <span data-i18n="view.log_stream.audit_modal_timestamp" className="text-[10px] uppercase text-[var(--muted-foreground)] block">Zeitstempel</span>
          <span id="audit-modal-ts" className="font-semibold text-[var(--muted-foreground)] mt-0.5 block truncate">--</span>
        </div>
      </div>
      <div className="space-y-2">
        <label data-i18n="view.log_stream.audit_modal_prev_hash" className="text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wider block">Vorheriger Block-Hash (Link):</label>
        <div id="audit-modal-prev-hash" className="p-2.5 rounded-xl bg-[var(--background)] border border-[var(--border)] font-mono text-[11px] text-[var(--muted-foreground)] break-all select-all">--</div>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Signierter Block-Hash (SHA-256):
          </label>
          <button data-legacy-click="copyAuditModalHash()" className="text-[11px] text-sky-500 hover:text-sky-400 font-semibold flex items-center gap-1 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3 h-3" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> Kopieren
          </button>
        </div>
        <div id="audit-modal-current-hash" className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold break-all select-all">--</div>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label data-i18n="view.log_stream.audit_modal_payload" className="text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wider block">Transaktions-Nutzlast (Payload JSON):</label>
          <button data-legacy-click="copyAuditModalPayload()" className="text-[11px] text-sky-500 hover:text-sky-400 font-semibold flex items-center gap-1 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3 h-3" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> JSON kopieren
          </button>
        </div>
        <pre id="audit-modal-payload" className="p-3.5 rounded-xl bg-[var(--background)] border border-[var(--border)] font-mono text-[11.5px] leading-relaxed text-[var(--foreground)] overflow-x-auto max-h-56 select-text whitespace-pre-wrap break-all custom-scrollbar"></pre>
      </div>
    </div>
    <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--card)] flex items-center justify-between shrink-0">
      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono flex items-center gap-1.5">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-check w-3.5 h-3.5" data-lucide-rendered="check-check"><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></svg> Revisionssicher &amp; unveränderbar
      </span>
      <button data-i18n="view.log_stream.action_close" data-legacy-click="closeAuditDetailModal()" className="px-4 py-1.5 rounded-xl bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] font-mono text-xs font-bold transition cursor-pointer">Schließen</button>
    </div>
  </div>
</div>
    </>
  );
}
