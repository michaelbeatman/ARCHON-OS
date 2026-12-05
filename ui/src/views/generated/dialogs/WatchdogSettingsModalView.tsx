// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function WatchdogSettingsModalView() {
  return (
    <>
<div id="watchdog-settings-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="watchdog-settings-modal-heading-6hg3x">
  <div className="os-modal bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-xl flex flex-col shadow-2xl overflow-hidden transition-all duration-200 space-y-4 max-h-[90vh]">
    <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--foreground)]">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-4 h-4" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
        </div>
        <div>
          <h3 data-i18n="view.watchdog.modal_title" className="text-sm font-bold uppercase tracking-wider text-[var(--foreground)]" id="watchdog-settings-modal-heading-6hg3x">Watchdog-Optionen &amp; Filter</h3>
          <p data-i18n="view.watchdog.modal_sub" className="text-[11px] text-[var(--muted-foreground)]">Taktung, Prioritäts-Keywords &amp; Sammelkorb</p>
        </div>
      </div>
      <button data-legacy-click="closeWatchdogSettingsModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-1.5 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
      </button>
    </div>
    <div className="flex justify-between items-center border-t border-[var(--border)] pt-3 text-[11px] font-mono text-[var(--muted-foreground)]">
      <span data-i18n="view.watchdog.modal_footer">Archon OS • Autonome Kognition</span>
      <button data-i18n="view.watchdog.modal_save" data-legacy-click="saveAndCloseWatchdogSettingsModal()" className="px-4 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-semibold cursor-pointer shadow-xs">Speichern &amp; Schließen</button>
    </div>
  </div>
</div>
    </>
  );
}
