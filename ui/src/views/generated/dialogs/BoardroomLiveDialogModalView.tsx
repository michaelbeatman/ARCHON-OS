// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function BoardroomLiveDialogModalView() {
  return (
    <>
<div id="boardroom-live-dialog-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="boardroom-live-dialog-modal-heading-5hqkk">
          <div className="w-full max-w-3xl h-[85vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-3.5 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <div className="min-w-0">
                  <h4 data-i18n="ui.boardroom.live_running" className="text-xs font-bold font-mono text-[var(--foreground)] uppercase tracking-wider truncate" id="boardroom-live-dialog-modal-heading-5hqkk">LIVE DEBATTE LÄUFT</h4>
                  <p id="boardroom-dialog-subtitle" className="text-[10px] text-[var(--muted-foreground)] truncate max-w-md">Aufgabenstellung...</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button data-i18n-title="ui.boardroom.live_view_title" type="button" data-legacy-click="openLiveTabFromModal()" className="px-2.5 py-1 rounded-lg bg-indigo-500 text-white font-mono text-[11px] font-bold hover:bg-indigo-600 transition flex items-center gap-1 shadow-xs cursor-pointer" title="In Vollansicht der Live-Arena wechseln">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-maximize-2 w-3 h-3" data-lucide-rendered="maximize-2"><path d="M15 3h6v6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /><path d="M9 21H3v-6" /></svg> <span data-i18n="ui.boardroom.goto_live">Zur Live-Debatte wechseln</span>
                </button>
                <button type="button" data-legacy-click="closeBoardroomLiveModal()" className="w-7 h-7 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer transition" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                </button>
              </div>
            </div>
            <div id="boardroom-dialog-thread" className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 custom-scrollbar bg-[var(--background)]">
            </div>
            <div className="p-3 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between shrink-0">
              <span id="boardroom-dialog-status-text" className="text-[11px] font-mono text-[var(--muted-foreground)] font-medium">Debatte läuft...</span>
              <div className="flex items-center gap-2">
                <button data-i18n="ui.boardroom.stop" type="button" data-legacy-click="stopBoardroomDebate()" className="px-3 py-1 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-mono font-bold cursor-pointer transition">Stopp</button>
                <button data-i18n="ui.boardroom.background" type="button" data-legacy-click="closeBoardroomLiveModal()" className="px-3 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-mono font-bold hover:bg-[var(--secondary)] cursor-pointer transition">Im Hintergrund laufen lassen</button>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}
