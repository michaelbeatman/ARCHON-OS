// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function SkillEditorModalView() {
  return (
    <>
<div id="skill-editor-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="skill-modal-title">
          <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-4xl h-[92vh] max-h-[92vh] flex flex-col shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block shadow-xs"></span>
                <h3 id="skill-modal-title" className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.skill_spezifikation_bearbeiten">Skill-Spezifikation bearbeiten</h3>
              </div>
              <button type="button" data-legacy-click="closeSkillDetailModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer p-1 rounded-lg transition" aria-label="Close">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
            <div className="space-y-3 flex-1 min-h-0 flex flex-col overflow-hidden pr-1">
              <input type="hidden" id="skill-edit-id" value="" />
              <div className="grid grid-cols-2 gap-2.5 shrink-0">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.skill_name">Skill-Name</label>
                  <input type="text" id="skill-edit-name" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-bold focus:outline-none shadow-xs" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.kategorie">Kategorie</label>
                  <input type="text" id="skill-edit-category" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none shadow-xs" />
                </div>
              </div>
              <div className="shrink-0">
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.tags_schlagwoerter_kommagetrennt">Tags / Schlagwörter (kommagetrennt)</label>
                <input type="text" id="skill-edit-tags" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono focus:outline-none shadow-xs" placeholder="Architektur, Coding, Review" data-i18n-placeholder="view.agent_profiles.placeholder_architektur_coding_review" />
              </div>
              <div className="shrink-0">
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-0.5 font-bold" data-i18n="view.agent_profiles.kurzbeschreibung">Kurzbeschreibung</label>
                <input type="text" id="skill-edit-desc" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none shadow-xs" />
              </div>
              <div className="space-y-1 flex-1 min-h-0 flex flex-col">
                <div className="flex items-center justify-between shrink-0">
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold" data-i18n="view.agent_profiles.vollstaendige_spezifikation_skill_md_promp">Vollständige Spezifikation / SKILL.md Prompt</label>
                  <span className="text-[9px] font-mono text-[var(--muted-foreground)]" data-i18n="view.agent_profiles.markdown_instruktionen">Markdown / Instruktionen</span>
                </div>
                <textarea id="skill-edit-content" className="w-full flex-1 min-h-[200px] bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 text-xs text-[var(--foreground)] font-mono leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar shadow-xs"></textarea>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 shrink-0">
              <div className="flex items-center gap-2">
                <button type="button" data-legacy-click="closeSkillDetailModal()" className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--foreground)] hover:bg-[var(--secondary)] transition cursor-pointer" data-i18n="view.agent_profiles.abbrechen">Abbrechen</button>
                <button type="button" id="skill-modal-reset-btn" data-legacy-click="resetSkillDetailsToOriginal()" className="px-3.5 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3.5 h-3.5" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="view.agent_profiles.auf_original_zuruecksetzen">Auf Original zurücksetzen</span>
                </button>
              </div>
              <button type="button" data-legacy-click="saveSkillDetailsFromModal()" className="px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg> <span data-i18n="view.agent_profiles.skill_speichern">Skill speichern</span>
              </button>
            </div>
          </div>
        </div>
    </>
  );
}
