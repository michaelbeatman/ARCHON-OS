// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function McArtifactModalView() {
  return (
    <>
<div id="mc-artifact-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="mc-artifact-modal-title">
        <div className="shadcn-card w-[720px] max-w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
          <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between bg-[var(--secondary)]">
            <div className="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-4 h-4 text-black dark:text-white" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
              <h3 data-i18n="ui.artifact.title" id="mc-artifact-modal-title" className="text-xs font-semibold font-mono text-[var(--foreground)] uppercase">Artefakt-Vorschau</h3>
            </div>
            <button data-legacy-click="closeMissionControlArtifactModal()" className="p-1 rounded hover:bg-[var(--accent-shadcn)] text-[var(--foreground)] opacity-70 hover:opacity-100 cursor-pointer">
              ✕
            </button>
          </div>
          <div data-i18n="ui.artifact.loading" className="p-5 overflow-y-auto flex-1 font-mono text-xs text-[var(--foreground)] whitespace-pre-wrap leading-relaxed bg-[var(--card)]" id="mc-artifact-modal-body">Lade Inhalt...</div>
          <div className="px-5 py-3 border-t border-[var(--border)] flex items-center justify-between bg-[var(--secondary)] text-[11px] font-mono shadcn-muted">
            <span id="mc-artifact-modal-path" className="truncate max-w-[400px]">/opt/data/obsidian/Projects/...</span>
            <button data-i18n="ui.common.close" data-legacy-click="closeMissionControlArtifactModal()" className="shadcn-btn-outline px-3 py-1 cursor-pointer">Schließen</button>
          </div>
        </div>
      </div>
    </>
  );
}
