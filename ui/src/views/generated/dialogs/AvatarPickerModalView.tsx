// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function AvatarPickerModalView() {
  return (
    <>
<div id="avatar-picker-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="avatar-picker-modal-heading-bvgdv">
          <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl p-6 w-full max-w-6xl h-[88vh] max-h-[88vh] flex flex-col shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block shadow-xs"></span>
                <h3 className="text-base font-bold uppercase tracking-wider font-mono truncate text-[var(--foreground)]" data-i18n="view.agent_profiles.avatar_bibliothek_174_portraets" id="avatar-picker-modal-heading-bvgdv">Avatar-Bibliothek (174 Porträts)</h3>
              </div>
              <button type="button" data-legacy-click="closeAvatarLibraryModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer p-1.5 rounded-lg transition" aria-label="Close">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-5 h-5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)] shrink-0 pb-1">
              <span data-i18n="view.agent_profiles.klicke_auf_ein_portraet_um_es_fuer_das_akt">Klicke auf ein Porträt, um es für das aktuelle Profil zu übernehmen:</span>
              <button type="button" data-legacy-click="handleDiceClick(null); closeAvatarLibraryModal();" className="px-3 py-1.5 rounded-xl bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shadow-xs text-xs font-bold font-mono transition flex items-center gap-1.5 cursor-pointer" data-i18n="view.agent_profiles.zufaellig_waehlen">🎲 Zufällig wählen</button>
            </div>
            <div id="avatar-color-filters" className="flex items-center gap-2 overflow-x-auto pb-1.5 shrink-0 text-xs font-mono">
            </div>
            <div id="avatar-library-grid" className="flex-1 overflow-y-auto p-4 rounded-xl bg-[var(--background)] border border-[var(--border)] grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 content-start custom-scrollbar">
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border)] pt-2.5 shrink-0">
              <span id="avatar-library-count-text" className="text-[11px] font-mono text-[var(--muted-foreground)]">174 Porträts verfügbar – farblich sortiert</span>
              <button type="button" data-legacy-click="closeAvatarLibraryModal()" className="px-4 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-bold text-[var(--foreground)] transition cursor-pointer shadow-xs" data-i18n="view.agent_profiles.schliessen">Schließen</button>
            </div>
          </div>
        </div>
    </>
  );
}
