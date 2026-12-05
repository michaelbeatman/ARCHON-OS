// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function InboxDetailModalView() {
  return (
    <>
<div id="inbox-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="inbox-modal-title">
    <div className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-2 truncate">
          <span data-i18n="view.inbox.kind_event" id="inbox-modal-badge" className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]">EVENT</span>
          <h3 data-i18n="view.inbox.message_title" id="inbox-modal-title" className="text-xs font-bold font-mono uppercase text-[var(--foreground)] truncate">Nachricht</h3>
        </div>
        <button data-legacy-click="closeInboxModal()" className="p-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--card)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4 text-[var(--foreground)]" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex items-center justify-between px-5 py-2.5 border-b border-[var(--border)] bg-[var(--secondary)]/40 text-xs font-mono">
        <div id="inbox-modal-meta" className="text-[11px] text-[var(--muted-foreground)] truncate max-w-xs sm:max-w-md"></div>
        <div className="flex items-center gap-2">
          <div id="inbox-modal-color-picker" className="flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--background)]"></div>
          <button id="inbox-modal-pin-btn" data-legacy-click="toggleModalInboxPin()" data-i18n-title="view.inbox.pin_title" title="An Schwarzes Brett heften" className="p-1 rounded border border-[var(--border)] hover:bg-[var(--card)] text-xs cursor-pointer">📌</button>
          <div id="inbox-modal-view-toggle" className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[10px] shrink-0">
            <button data-i18n="view.inbox.view_formatted" id="inbox-modal-btn-formatted" data-legacy-click="setInboxModalViewMode('formatted')" className="px-2.5 py-1 rounded font-semibold bg-[var(--card)] text-[var(--foreground)] shadow-2xs transition cursor-pointer">Formatierte Ansicht</button>
            <button data-i18n="view.inbox.view_raw" id="inbox-modal-btn-raw" data-legacy-click="setInboxModalViewMode('raw')" className="px-2.5 py-1 rounded font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer">Rohdaten</button>
          </div>
        </div>
      </div>
      <div className="px-5 py-4 overflow-y-auto flex-1 text-xs space-y-3 custom-scrollbar bg-[var(--card)] min-h-[300px]">
        <div id="inbox-modal-formatted" className="space-y-3"></div>
        <pre id="inbox-modal-raw" className="hidden p-3.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/50 text-[var(--foreground)] font-mono text-xs whitespace-pre-wrap leading-relaxed m-0 select-text overflow-x-auto"></pre>
      </div>
      <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border)] bg-[var(--secondary)]/50">
        <div className="flex items-center gap-2">
          <button data-i18n="view.inbox.close" data-legacy-click="closeInboxModal()" className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium text-[var(--foreground)] transition cursor-pointer">Schliessen</button>
          <button data-legacy-click="convertModalInboxToTask()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium text-[var(--foreground)] transition cursor-pointer flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            <span data-i18n="view.inbox.create_task">Task erstellen</span>
          </button>
        </div>
        <button id="inbox-modal-analyze-btn" className="px-4 py-1.5 rounded-lg text-xs font-mono font-bold text-white dark:text-zinc-950 flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 transition shadow-xs cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
          <span data-i18n="view.inbox.analyze_console">In Master Console analysieren</span>
        </button>
      </div>
    </div>
  </div>
    </>
  );
}
