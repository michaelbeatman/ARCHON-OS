export function SettingsFrameworksTab() {
  return (
    <>
        <div id="settings-tab-frameworks" className="hidden space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.frameworks.category_filter">1. Kategorie Filter</label>
              <select id="setting-framework-category-filter" data-legacy-change="filterFrameworkDropdownByCategory(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer">
                <option value="all" data-i18n="settings.frameworks.all_categories">Alle Kategorien (35 Methodiken)</option>
                <option value="1. Bisherige, Agile &amp; Innovation" data-i18n="settings.frameworks.cat_1">1. Bisherige, Agile &amp; Innovation</option>
                <option value="2. Ursachenanalyse, Logik &amp; Problem-Solving" data-i18n="settings.frameworks.cat_2">2. Ursachenanalyse, Logik &amp; Problem-Solving</option>
                <option value="3. Operations, Lean &amp; Qualität" data-i18n="settings.frameworks.cat_3">3. Operations, Lean &amp; Qualität</option>
                <option value="4. Strategie, Priorisierung &amp; Change" data-i18n="settings.frameworks.cat_4">4. Strategie, Priorisierung &amp; Change</option>
                <option value="5. Kognitive Entzerrung &amp; Kritisches Denken" data-i18n="settings.frameworks.cat_5">5. Kognitive Entzerrung &amp; Kritisches Denken</option>
                <option value="6. Systemdenken &amp; Komplexität" data-i18n="settings.frameworks.cat_6">6. Systemdenken &amp; Komplexität</option>
                <option value="7. Zukunftsforschung, Risiko &amp; Resilienz" data-i18n="settings.frameworks.cat_7">7. Zukunftsforschung, Risiko &amp; Resilienz</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.frameworks.load_framework">2. Framework Laden</label>
              <select id="setting-framework-select" data-legacy-change="loadFrameworkIntoSettingsEditor(this.value)" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer">
              </select>
            </div>
          </div>
          <hr className="border-[var(--border)]" />
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.frameworks.framework_name">Framework Name</label>
                <input type="text" id="setting-framework-name" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-md py-2 px-3 text-xs text-[var(--foreground)] focus:outline-none font-semibold" />
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.frameworks.category">Kategorie</label>
                <select id="setting-framework-category" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-md py-2 px-2 text-xs text-[var(--foreground)] focus:outline-none">
                  <option value="1. Bisherige, Agile &amp; Innovation" data-i18n="settings.frameworks.cat_1">1. Bisherige, Agile &amp; Innovation</option>
                  <option value="2. Ursachenanalyse, Logik &amp; Problem-Solving" data-i18n="settings.frameworks.cat_2">2. Ursachenanalyse, Logik &amp; Problem-Solving</option>
                  <option value="3. Operations, Lean &amp; Qualität" data-i18n="settings.frameworks.cat_3">3. Operations, Lean &amp; Qualität</option>
                  <option value="4. Strategie, Priorisierung &amp; Change" data-i18n="settings.frameworks.cat_4">4. Strategie, Priorisierung &amp; Change</option>
                  <option value="5. Kognitive Entzerrung &amp; Kritisches Denken" data-i18n="settings.frameworks.cat_5">5. Kognitive Entzerrung &amp; Kritisches Denken</option>
                  <option value="6. Systemdenken &amp; Komplexität" data-i18n="settings.frameworks.cat_6">6. Systemdenken &amp; Komplexität</option>
                  <option value="7. Zukunftsforschung, Risiko &amp; Resilienz" data-i18n="settings.frameworks.cat_7">7. Zukunftsforschung, Risiko &amp; Resilienz</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[10px] uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" data-i18n="settings.frameworks.instruction">System-Instruktion (Inhalt &amp; Phasen)</label>
              <textarea id="setting-framework-instruction" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg p-3.5 text-xs text-[var(--foreground)] h-[calc(88vh-360px)] min-h-[340px] focus:outline-none font-mono leading-relaxed" placeholder="Instruktion beschreiben..." data-i18n-placeholder="settings.frameworks.instruction_placeholder"></textarea>
            </div>
          </div>
          <div className="flex justify-between items-center pt-3 border-t border-[var(--border)]">
            <div className="flex gap-2">
              <button data-legacy-click="resetFrameworksToDefault()" className="px-2.5 py-1.5 rounded text-[10px] uppercase font-bold font-mono border border-[var(--border)] hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors text-orange-500" title="Auf alle 35 Standard-Methodiken zurücksetzen" data-i18n-title="settings.frameworks.reset_title" data-i18n="settings.frameworks.reset_btn">Reset (35 Base Frameworks)</button>
              <button data-legacy-click="deleteSelectedFrameworkFromSettings()" className="px-2.5 py-1.5 rounded text-[10px] uppercase font-bold font-mono border border-red-900/30 hover:bg-red-950/20 transition-colors text-red-500" title="Framework löschen" data-i18n-title="settings.frameworks.delete_title" data-i18n="settings.frameworks.delete_btn">Löschen</button>
            </div>
            <div className="flex gap-2">
              <button data-legacy-click="createNewFrameworkInSettings()" className="bg-[var(--background)] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[var(--foreground)] border border-[var(--border)] py-1.5 px-4 rounded text-xs transition font-semibold" data-i18n="settings.frameworks.new_btn">Neues Framework</button>
              <button data-legacy-click="saveFrameworkSettingsChanges()" className="bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 py-1.5 px-4 rounded text-xs hover:opacity-90 transition font-semibold shadow-sm" data-i18n="settings.frameworks.save_btn">Framework Speichern</button>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsFrameworksTab;
