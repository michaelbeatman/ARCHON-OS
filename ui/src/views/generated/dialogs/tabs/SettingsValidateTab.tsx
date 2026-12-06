export function SettingsValidateTab() {
  return (
    <>
          <div id="settings-tab-validate" className="hidden space-y-4 text-xs p-1">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-cyan-500 font-bold text-lg">🔍</span>
                  <div>
                    <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.plugins.ai_quality_gate_halluzinations_pruefung">AI Quality Gate &amp; Halluzinations-Prüfung</h4>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.prueft_ki_generierungen_vor_freigabe_auf_a">Prüft KI-Generierungen vor Freigabe auf Ausflüchte, Scheinquellen und erfundene Versions-/Datumsangaben.</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" id="setting-validate-enabled" className="sr-only peer" data-legacy-change="onValidateToggleChanged(this.checked)" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-800 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100"></div>
                  <span className="ml-2.5 text-xs font-mono font-bold text-[var(--foreground)]" id="setting-validate-toggle-label">Aktiv</span>
                </label>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.validierungs_kriterien_schwellenwerte">Validierungs-Kriterien &amp; Schwellenwerte</h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.mindest_verlaesslichkeit_score_1_10">Mindest-Verlässlichkeit (Score 1-10)</span>
                    <input type="number" id="setting-validate-min-score" min="1" max="10" value="7" className="w-16 bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] text-center focus:outline-none" />
                  </div>
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.ausgaben_ab_score_7_gelten_als_verlaesslic">Ausgaben ab Score 7 gelten als verlässlich. Bei &lt; 4 gilt die Antwort als unzuverlässig.</p>
                  <div className="pt-2 border-t border-[var(--border)]">
                    <label className="block font-mono font-bold text-xs text-[var(--foreground)] mb-1" data-i18n="settings.plugins.aktion_bei_unterschreitung">Aktion bei Unterschreitung</label>
                    <select id="setting-validate-on-failure" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none cursor-pointer">
                      <option value="warn" selected data-i18n="settings.plugins.warnung_anzeigen_mit_caution_kennzeichnen">Warnung anzeigen (Mit 'CAUTION' kennzeichnen)</option>
                      <option value="redelegate" data-i18n="settings.plugins.re_delegation_erneut_mit_best_reasoning_mo">Re-Delegation (Erneut mit 'best-reasoning' Modell ausführen)</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" id="setting-validate-check-hallucination" checked className="rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.scheinquellen_ungenaue_phrasen_filtern">Scheinquellen &amp; ungenaue Phrasen filtern</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" id="setting-validate-check-cutoff" checked className="rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.wissens_cutoff_ausfluechte_ruegen_as_of_my">Wissens-Cutoff Ausflüchte rügen ('as of my knowledge...')</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" id="setting-validate-use-llm" className="rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.omniroute_llm_gegenpruefung_aktivieren_100">OmniRoute LLM-Gegenprüfung aktivieren (~100 Tokens)</span>
                  </label>
                </div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.live_quality_gate_test_sandbox">Live Quality Gate Test-Sandbox</h5>
              <div className="space-y-2">
                <input type="text" id="validate-test-task" placeholder="Ursprüngliche Aufgabe, z. B. 'Recherchiere die Release-Notes von Node v22'..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono text-[var(--foreground)] focus:outline-none" data-i18n-placeholder="settings.plugins.placeholder_urspruengliche_aufgabe_z_b_rec" />
                <textarea id="validate-test-result-input" rows={2} placeholder="Zu prüfende KI-Antwort hier einfügen, z. B. 'As of my cutoff date in May 2024, it is generally believed that Node v22.1.0...'..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded p-2 text-xs font-mono text-[var(--foreground)] focus:outline-none" data-i18n-placeholder="settings.plugins.placeholder_zu_pruefende_ki_antwort_hier_e"></textarea>
                <div className="flex items-center justify-between">
                  <button type="button" data-legacy-click="testOutputValidation()" className="px-3 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-check w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="check-check"><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></svg> <span data-i18n="settings.plugins.verlaesslichkeit_bewerten">Verlässlichkeit bewerten</span>
                  </button>
                  <div id="validate-test-result" className="text-xs font-mono"></div>
                </div>
              </div>
            </div>
          </div>
    </>
  );
}

export default SettingsValidateTab;
