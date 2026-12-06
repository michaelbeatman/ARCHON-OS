export function SettingsCostTab() {
  return (
    <>
          <div id="settings-tab-cost" className="hidden space-y-4 text-xs p-1">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="text-emerald-500 font-bold text-lg">💰</span>
                <div>
                  <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.plugins.cost_guard_token_budgetierung">Cost Guard &amp; Token-Budgetierung</h4>
                  <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.definiert_harte_schwellenwerte_fuer_kontex">Definiert harte Schwellenwerte für Kontextlängen, Historien-Nachrichten und Tages-Kostenlimits über alle Agenten.</p>
                </div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.budget_schwellenwerte_kontext_drosselung">Budget-Schwellenwerte &amp; Kontext-Drosselung</h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.max_kontext_tokens_fenstergroesse">Max. Kontext-Tokens (Fenstergröße)</label>
                  <input type="number" id="sysset-guard-max-context" value="32000" step="1000" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.uebersteigende_historie_wird_vor_dem_promp">Übersteigende Historie wird vor dem Prompting abgeschnitten.</p>
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.max_historie_nachrichten_turns">Max. Historie Nachrichten (Turns)</label>
                  <input type="number" id="sysset-guard-max-history" value="20" min="2" max="100" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.anzahl_chat_eintraege_im_promptfaehigen_sp">Anzahl Chat-Einträge im promptfähigen Speicher.</p>
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.taegliches_ausgabenlimit_usd_tag">Tägliches Ausgabenlimit (USD / Tag)</label>
                  <input type="number" id="sysset-guard-daily-budget" value="2.00" step="0.25" min="0.10" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.drosselt_llm_aufrufe_bei_ueberschreitung_d">Drosselt LLM-Aufrufe bei Überschreitung des Tagesbudgets.</p>
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.max_budget_pro_einzelaufgabe_usd">Max. Budget pro Einzelaufgabe (USD)</label>
                  <input type="number" id="sysset-guard-task-budget" value="0.50" step="0.05" min="0.05" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.unterbricht_ausufernde_subagenten_loops_re">Unterbricht ausufernde Subagenten-Loops rechtzeitig.</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.plugins.synchronisiert_mit_guardian_daemon">Synchronisiert mit Guardian Daemon.</span>
                <button type="button" data-legacy-click="saveGuardianSettings(event, 'sysset')" className="px-3.5 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.plugins.budget_speichern">Budget Speichern</span>
                </button>
              </div>
            </div>
          </div>
    </>
  );
}

export default SettingsCostTab;
