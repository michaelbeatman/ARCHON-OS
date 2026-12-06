export function SettingsMemoryTab() {
  return (
    <>
          <div id="settings-tab-memory" className="hidden space-y-4 text-xs p-1">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-purple-500 font-bold text-lg">🧠</span>
                  <div>
                    <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.plugins.adaptives_gedaechtnis_erfahrungs_lernen_pi">Adaptives Gedächtnis &amp; Erfahrungs-Lernen (Pillar 4)</h4>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.verwaltet_langzeitwissen_mit_relevanz_scor">Verwaltet Langzeitwissen mit Relevanz-Scoring, zeitlichem Zerfall (Decay) und synchronisiert Learnings zwischen Archon OS, Hermes und Obsidian.</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" id="setting-memory-enabled" className="sr-only peer" data-legacy-change="onMemoryToggleChanged(this.checked)" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-800 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100"></div>
                  <span className="ml-2.5 text-xs font-mono font-bold text-[var(--foreground)]" id="setting-memory-toggle-label">Aktiv</span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="border border-[var(--border)] rounded-lg p-2.5 bg-[var(--background)] flex flex-col justify-between">
                <span className="text-[10px] uppercase font-mono text-[var(--muted-foreground)] font-bold" data-i18n="settings.plugins.lerneinheiten">Lerneinheiten</span>
                <span id="memory-stat-learnings" className="text-lg font-bold font-mono text-[var(--foreground)] mt-1">--</span>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.in_agentic_memory_db">in agentic_memory.db</span>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-2.5 bg-[var(--background)] flex flex-col justify-between">
                <span className="text-[10px] uppercase font-mono text-[var(--muted-foreground)] font-bold" data-i18n="settings.plugins.chat_turns">Chat-Turns</span>
                <span id="memory-stat-convs" className="text-lg font-bold font-mono text-[var(--foreground)] mt-1">--</span>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.historische_eintraege">historische Einträge</span>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-2.5 bg-[var(--background)] flex flex-col justify-between">
                <span className="text-[10px] uppercase font-mono text-[var(--muted-foreground)] font-bold" data-i18n="settings.plugins.obsidian_vault">Obsidian Vault</span>
                <span id="memory-stat-vault" className="text-lg font-bold font-mono text-[var(--foreground)] mt-1">--</span>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.notizen_synchronisiert">Notizen synchronisiert</span>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-2.5 bg-[var(--background)] flex flex-col justify-between">
                <span className="text-[10px] uppercase font-mono text-[var(--muted-foreground)] font-bold" data-i18n="settings.plugins.veraltete_notizen">Veraltete Notizen</span>
                <span id="memory-stat-stale" className="text-lg font-bold font-mono text-[var(--foreground)] mt-1">--</span>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.score_0_1_bereit_fuer_eviction">Score &lt; 0.1 (bereit für Eviction)</span>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.lern_schleife_feedback_injektion">Lern-Schleife &amp; Feedback-Injektion</h5>
              <div className="space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-memory-autolearn" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.automatisches_lernen_aus_interaktionen">Automatisches Lernen aus Interaktionen</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.speichert_nach_aufgaben_und_nutzer_korrekt">Speichert nach Aufgaben und Nutzer-Korrekturen automatisch Lektionen (Was hat geklappt, was schlug fehl, was soll anders gemacht werden).</p>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-memory-apply-lessons" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.lektionen_vor_neuen_aufgaben_einspeisen">Lektionen vor neuen Aufgaben einspeisen</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.durchsucht_vor_neuen_tasks_die_wissensbasi">Durchsucht vor neuen Tasks die Wissensbasis und gibt dem Agenten relevante frühere Fehler und Verhaltensregeln als Präambel mit.</p>
                  </div>
                </label>
                <div className="flex items-center justify-between pt-1 border-t border-[var(--border)]">
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.maximale_anzahl_injizierter_lektionen">Maximale Anzahl injizierter Lektionen</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.begrenzt_die_anzahl_alter_hinweise_pro_pro">Begrenzt die Anzahl alter Hinweise pro Prompt, um Kontextfenster zu schonen.</p>
                  </div>
                  <input type="number" id="setting-memory-max-lessons" min="1" max="10" value="3" className="w-16 bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] text-center focus:outline-none" />
                </div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.zerfallsrate_lru_k_bereinigung_pillar_4">Zerfallsrate &amp; LRU-K Bereinigung (Pillar 4)</h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.halbwertzeit_der_relevanz_tage">Halbwertzeit der Relevanz (Tage)</label>
                  <input type="number" id="setting-memory-halflife" min="1" max="90" value="14" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.nach_dieser_zeitspanne_halbiert_sich_der_r">Nach dieser Zeitspanne halbiert sich der Relevanz-Score einer ungenutzten Notiz.</p>
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.eviction_schwellenwert">Eviction-Schwellenwert</label>
                  <input type="number" id="setting-memory-threshold" step="0.05" min="0.01" max="0.5" value="0.1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                  <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.notizen_mit_relevanz_unterhalb_dieses_wert">Notizen mit Relevanz unterhalb dieses Werts gelten als verblasst.</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-[var(--border)]">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-memory-auto-evict" className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.automatisches_bereinigen_auto_eviction">Automatisches Bereinigen (Auto-Eviction)</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.loescht_verblasste_notizen_automatisch_wen">Löscht verblasste Notizen automatisch, wenn die Datenbank wächst.</p>
                  </div>
                </label>
                <button type="button" data-legacy-click="evictStaleMemoryNow()" className="px-3 py-1.5 rounded bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] border border-[var(--border)] font-bold text-xs transition cursor-pointer flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg> <span data-i18n="settings.plugins.veraltete_notizen_bereinigen">Veraltete Notizen bereinigen</span>
                </button>
              </div>
              <div id="memory-evict-result" className="text-[11px] pt-1"></div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.obsidian_konsolidierung_second_brain">Obsidian-Konsolidierung (Second Brain)</h5>
              <div className="space-y-2">
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.obsidian_vault_pfad">Obsidian Vault Pfad</label>
                  <input type="text" id="setting-memory-vault" value="./obsidian_vault" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" id="setting-memory-daily" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                    <div>
                      <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.taegliche_konsolidierung">Tägliche Konsolidierung</span>
                      <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.fasst_chats_automatisch_zusammen_und_speic">Fasst Chats automatisch zusammen und speichert sie unter memories/ als .md-Notiz.</p>
                    </div>
                  </label>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.rueckblick_fenster">Rückblick-Fenster</span>
                    <div className="flex items-center gap-1">
                      <input type="number" id="setting-memory-hours" min="1" max="168" value="24" className="w-16 bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 font-mono text-xs text-[var(--foreground)] text-center focus:outline-none" />
                      <span className="text-[var(--muted-foreground)] text-[11px]" data-i18n="settings.plugins.std">Std.</span>
                    </div>
                  </div>
                </div>
                <div className="pt-2 flex justify-end">
                  <button type="button" data-legacy-click="consolidateMemoryNow()" className="px-3.5 py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg> <span data-i18n="settings.plugins.jetzt_nach_obsidian_konsolidieren">Jetzt nach Obsidian konsolidieren</span>
                  </button>
                </div>
                <div id="memory-consolidate-result" className="text-[11px] pt-1"></div>
              </div>
            </div>
          </div>
    </>
  );
}

export default SettingsMemoryTab;
