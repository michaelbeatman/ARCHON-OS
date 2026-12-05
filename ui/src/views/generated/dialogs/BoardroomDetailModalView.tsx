// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function BoardroomDetailModalView() {
  return (
    <>
<div id="boardroom-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="boardroom-detail-modal-heading-gv1js">
          <div className="w-full max-w-2xl max-h-[85vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
              <div>
                <h4 data-i18n="ui.boardroom.detail_title" className="text-sm font-bold font-mono text-[var(--foreground)] uppercase tracking-wider" id="boardroom-detail-modal-heading-gv1js">DEBATTEN-DETAILS &amp; ERGEBNIS</h4>
                <p id="boardroom-detail-meta" className="text-[10px] text-[var(--muted-foreground)] font-mono mt-0.5">Datum · Framework · Runden</p>
              </div>
              <button type="button" data-legacy-click="closeBoardroomDetailModal()" className="w-7 h-7 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer transition" aria-label="Close">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 custom-scrollbar">
              <div className="space-y-1.5">
                <label data-i18n="ui.boardroom.detail_task" className="text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]">Aufgabenstellung &amp; Kontext</label>
                <div id="boardroom-detail-task" className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--foreground)] leading-relaxed font-sans whitespace-pre-wrap font-medium">
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold text-amber-500 flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-award w-3.5 h-3.5" data-lucide-rendered="award"><path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" /><circle cx="12" cy="8" r="6" /></svg> <span data-i18n="ui.boardroom.detail_synthesis">Finale Synthese &amp; Konsens-Ergebnis</span>
                </label>
                <div id="boardroom-detail-synthesis" className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs text-[var(--foreground)] leading-relaxed font-sans whitespace-pre-wrap font-medium">
                </div>
              </div>
            </div>
            <div className="p-3.5 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between shrink-0">
              <span data-i18n="ui.boardroom.archive_note" className="text-[10px] font-mono text-[var(--muted-foreground)]">Vollständiger Dialogverlauf archiviert</span>
              <div className="flex items-center gap-2">
                <button data-i18n-title="ui.boardroom.export_debate_title" type="button" data-legacy-click="exportCurrentViewingDebate()" className="px-3.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition" title="Debatte als Markdown herunterladen">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> <span data-i18n="ui.boardroom.export">Exportieren</span>
                </button>
                <button type="button" data-legacy-click="openTranscriptFromDetailModal()" className="px-3.5 py-1.5 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-mono font-bold hover:opacity-90 transition flex items-center gap-1.5 shadow-xs cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg> <span data-i18n="ui.boardroom.view_transcript">Vollständiges Transkript ansehen</span>
                </button>
                <button data-i18n="ui.common.close" type="button" data-legacy-click="closeBoardroomDetailModal()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-bold cursor-pointer transition">Schließen</button>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}
