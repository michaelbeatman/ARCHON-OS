// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ModalLocalChangesView() {
  return (
    <>
<div id="modal-local-changes" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-local-changes-heading-mwnqe">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden" data-legacy-click="event.stopPropagation()">
              <div className="p-4 border-b border-[var(--border)] flex items-center justify-between bg-[var(--muted)]/20">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-code w-4 h-4" data-lucide-rendered="file-code"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 12.5 8 15l2 2.5" /><path d="m14 12.5 2 2.5-2 2.5" /></svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2" id="modal-local-changes-heading-mwnqe">
                      <span data-i18n="settings.update.local_changes_title">Ungespeicherte lokale Änderungen</span>
                      <span id="local-changes-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">0 Dateien</span>
                    </h3>
                    <p className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.update.local_changes_desc">Dateien mit lokalen Modifikationen gegenüber HEAD (origin/main)</p>
                  </div>
                </div>
                <button type="button" data-legacy-click="closeLocalChangesModal()" className="w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center transition cursor-pointer" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                </button>
              </div>
              <div className="p-3 border-b border-[var(--border)] bg-[var(--background)] flex items-center gap-2">
                <div className="relative flex-1">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input type="text" id="local-changes-search" data-legacy-input="filterLocalChangesList()" placeholder="Dateipfad oder Name filtern..." data-i18n-placeholder="settings.update.ph_local_changes_search" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400" />
                </div>
                <button type="button" data-legacy-click="refreshLocalChangesModal()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer" title="Neu laden" data-i18n-title="settings.update.reload_title" aria-label="Neu laden">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                </button>
              </div>
              <div id="local-changes-list" className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs divide-y divide-[var(--border)]/40 max-h-[50vh]">
              </div>
              <div className="p-3 border-t border-[var(--border)] bg-[var(--muted)]/20 flex items-center justify-between gap-3">
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  <span data-i18n="settings.update.tip_prefix">Tipp: Klicke auf</span> <i data-i18n="settings.update.tip_link">Jetzt zu GitHub pushen</i><span data-i18n="settings.update.tip_suffix">, um diese Änderungen zu sichern.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" data-legacy-click="closeLocalChangesModal()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-mono hover:bg-[var(--secondary)] transition cursor-pointer" data-i18n="common.close">Schließen</button>
                  <button type="button" data-legacy-click="closeLocalChangesModal(); pushChangesToGitHub();" className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload-cloud w-3.5 h-3.5" data-lucide-rendered="upload-cloud"><path d="M12 13v8" /><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m8 17 4-4 4 4" /></svg> <span data-i18n="settings.update.push_now_btn">Zu GitHub pushen</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
    </>
  );
}
