// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function McKpiModalView() {
  return (
    <>
<div id="mc-kpi-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="mc-kpi-modal-title">
        <div className="shadcn-card w-[640px] max-w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl font-sans">
          <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between bg-[var(--secondary)]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full inline-block bg-zinc-400"></span>
              <h3 data-i18n="ui.artifact.detail_title" id="mc-kpi-modal-title" className="text-xs font-semibold font-mono text-[var(--foreground)] uppercase">Telemetrie Detail</h3>
            </div>
            <button data-legacy-click="closeKpiDetailModal()" className="p-1 rounded hover:bg-[var(--accent-shadcn)] text-[var(--foreground)] opacity-70 hover:opacity-100 cursor-pointer">
              ✕
            </button>
          </div>
          <div className="p-5 overflow-y-auto flex-1 font-mono text-xs text-[var(--foreground)] leading-relaxed bg-[var(--card)]" id="mc-kpi-modal-body">
          </div>
          <div className="px-5 py-2.5 border-t border-[var(--border)] flex items-center justify-between bg-[var(--secondary)] text-[11px] font-mono shadcn-muted">
            <span data-i18n="ui.artifact.detail_footer" id="mc-kpi-modal-footer">Archon OS Telemetrie &amp; Governance</span>
            <button data-i18n="ui.common.close" data-legacy-click="closeKpiDetailModal()" className="shadcn-btn-outline px-3 py-1 cursor-pointer">Schließen</button>
          </div>
        </div>
      </div>
    </>
  );
}
