// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ShowroomHtmlModalView() {
  return (
    <>
<div id="showroom-html-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="showroom-html-modal-heading-3eok8">
    <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-xl p-5 w-[92vw] max-w-4xl h-[88vh] flex flex-col shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-code w-4 h-4 text-blue-500" data-lucide-rendered="file-code"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 12.5 8 15l2 2.5" /><path d="m14 12.5 2 2.5-2 2.5" /></svg>
          <h3 data-i18n="view.showroom.modal_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]" id="showroom-html-modal-heading-3eok8">HTML VORSCHAU &amp; WORD-EXPORT</h3>
        </div>
        <button data-legacy-click="closeShowroomHtmlModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex items-center justify-between py-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 my-2 rounded">
        <span data-i18n="view.showroom.modal_sub" className="text-[11px] font-mono text-[var(--muted-foreground)]">Formatiertes HTML für Microsoft Word &amp; Outlook</span>
        <div className="flex items-center gap-2">
          <button data-legacy-click="copyHtmlForWord()" className="px-3 py-1.5 rounded text-xs font-mono font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 flex items-center gap-1.5 transition cursor-pointer shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clipboard-copy w-3.5 h-3.5" data-lucide-rendered="clipboard-copy"><rect width={8} height={4} x="8" y="2" rx="1" ry="1" /><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" /><path d="M16 4h2a2 2 0 0 1 2 2v4" /><path d="M21 14H11" /><path d="m15 10-4 4 4 4" /></svg>
            <span data-i18n="view.showroom.action_copy_word">In Zwischenablage (Word-kompatibel) kopieren</span>
          </button>
          <button data-legacy-click="downloadHtmlFile()" className="px-2.5 py-1.5 rounded text-xs font-mono font-medium border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] flex items-center gap-1 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg>
            <span data-i18n="view.showroom.action_save_html">HTML speichern</span>
          </button>
        </div>
      </div>
      <div id="showroom-html-preview-body" className="flex-1 overflow-y-auto p-4 rounded border border-[var(--border)] bg-white text-zinc-900 font-sans text-sm leading-normal select-text custom-scrollbar">
      </div>
      <div id="showroom-html-toast" className="hidden mt-2 p-1.5 rounded text-xs font-mono bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-center"></div>
    </div>
  </div>
    </>
  );
}
