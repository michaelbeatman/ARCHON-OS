// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ModalAttachVaultDocView() {
  return (
    <>
<div id="modal-attach-vault-doc" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" data-legacy-click="if(event.target === this) closeAttachVaultModal()" aria-hidden="true" aria-labelledby="modal-attach-vault-doc-heading-jni3p">
  <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[80vh] overflow-hidden" data-legacy-click="event.stopPropagation()">
    <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between bg-[var(--background)]/60">
      <h3 className="font-mono font-bold text-sm text-[var(--foreground)]" data-i18n="ui.vault.attach_doc_title" id="modal-attach-vault-doc-heading-jni3p">Dokument aus Wissensbibliothek verknüpfen</h3>
      <button type="button" data-legacy-click="closeAttachVaultModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-1 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
      </button>
    </div>
    <div id="vault-docs-attach-list" className="p-4 overflow-y-auto space-y-2 custom-scrollbar flex-1 text-xs"></div>
  </div>
</div>
    </>
  );
}
