export function SettingsKernelTab() {
  return (
    <>
        <div id="settings-tab-kernel" className="space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-600 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-5 h-5" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.kernel.hermes_agent_core_konfiguration">Hermes Agent Core Konfiguration</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.steuere_llm_routing_reasoning_tiefe_kontex">Steuere LLM-Routing, Reasoning-Tiefe, Kontextlimits und Ausführungsregeln.</p>
              </div>
            </div>
            <div className="flex items-center flex-wrap gap-2">
              <div className="flex items-center gap-1.5 bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1">
                <span className="text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]" data-i18n="settings.kernel.profil">Profil:</span>
                <select id="hermes-cfg-select" data-legacy-change="loadHermesFormSettings(this.value)" className="bg-transparent border-0 text-xs text-[var(--foreground)] font-mono font-bold focus:outline-none cursor-pointer max-w-xs truncate">
                  <option value="">Lade Profile...</option>
                </select>
              </div>
              <span id="hermes-yaml-status-badge" className="text-[10px] font-mono px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold">Synchronisiert</span>
              <button type="button" data-legacy-click="loadHermesFormSettings()" className="shadcn-btn-outline px-2.5 py-1 text-[11px] flex items-center gap-1 cursor-pointer" title="Konfiguration neu laden" data-i18n-title="settings.kernel.title_konfiguration_neu_laden">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3 text-black dark:text-white" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.kernel.neu_laden">Neu laden</span>
              </button>
            </div>
          </div>
          <div id="settings-soul-mode-card" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-dna w-5 h-5" data-lucide-rendered="dna"><path d="m10 16 1.5 1.5" /><path d="m14 8-1.5-1.5" /><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993" /><path d="m16.5 10.5 1 1" /><path d="m17 6-2.891-2.891" /><path d="M2 15c6.667-6 13.333 0 20-6" /><path d="m20 9 .891.891" /><path d="M3.109 14.109 4 15" /><path d="m6.5 12.5 1 1" /><path d="m7 18 2.891 2.891" /><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993" /></svg>
              </div>
              <div>
                <h4 className="font-extrabold text-sm tracking-tight text-[var(--foreground)] flex items-center gap-2 mb-1">
                  <span data-i18n="settings.kernel.soul_md_experten_tiefe_alle_59_agenten_pro">SOUL.md Experten-Tiefe (Alle 59 Agenten-Profile)</span>
                  <span id="settings-soul-mode-status-badge" className="hidden" aria-hidden="true">⚡ Standard aktiv (~3.100 Zeichen/Agent)</span>
                </h4>
                <p className="text-[11px] text-[var(--muted-foreground)]"><span data-i18n="settings.kernel.waehle_zwischen">Wähle zwischen</span> <strong data-i18n="settings.kernel.standard_3_100_zeichen">⚡ Standard (~3.100 Zeichen)</strong>, <strong data-i18n="settings.kernel.pro_skills_6_800_zeichen_inkl_skill_md_bla">🎯 Pro / Skills+ (~6.800 Zeichen inkl. SKILL.md-Blaupausen &amp; Tool-Matrix)</strong> <span data-i18n="settings.kernel.und">und</span> <strong data-i18n="settings.kernel.full_soul_17_200_zeichen_inkl_vollem_59_ag">🔥 Full-SOUL (~17.200 Zeichen inkl. vollem 59-Agenten-Verzeichnis)</strong><span data-i18n="settings.kernel.aenderungen_im_reiter_faehigkeiten_werden">. Änderungen im Reiter „Fähigkeiten“ werden automatisch mit der SOUL.md verdrahtet.</span></p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button type="button" id="settings-soul-btn-compact" data-legacy-click="switchGlobalOrAgentSoulMode('compact', true)" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 shadow-2xs" data-i18n="settings.kernel.standard_3_100_zeichen">⚡ Standard (~3.100 Zeichen)</button>
              <button type="button" id="settings-soul-btn-pro" data-legacy-click="switchGlobalOrAgentSoulMode('pro', true)" className="px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)]" data-i18n="settings.kernel.pro_skills_6_800_zeichen">🎯 Pro / Skills+ (~6.800 Zeichen)</button>
              <button type="button" id="settings-soul-btn-full" data-legacy-click="switchGlobalOrAgentSoulMode('full', true)" className="px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)]" data-i18n="settings.kernel.full_soul_17_200_zeichen">🔥 Full-SOUL (~17.200 Zeichen)</button>
            </div>
          </div>
          <div id="hermes-sec-1" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg> <span data-i18n="settings.kernel.1_standard_modell_provider_routing_model">1. Standard-Modell &amp; Provider-Routing (model)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.zentrales_ai_gehirn_fuer_autonome_auftraeg">Zentrales AI-Gehirn für autonome Aufträge</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="md:col-span-2">
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.standard_llm_modell">Standard LLM-Modell</label>
                <input type="text" id="hermes-cfg-model-default" placeholder="z-ai/glm-5.3" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500" data-i18n-placeholder="settings.kernel.placeholder_z_ai_glm_5_3" />
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <span className="text-[10px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.kernel.schnellauswahl">Schnellauswahl:</span>
                  <button type="button" data-legacy-click="setHermesQuickModel('z-ai/glm-5.3', 'openrouter')" className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 border border-[var(--border)] text-[10px] font-mono transition cursor-pointer" data-i18n="settings.kernel.glm_5_3">GLM-5.3</button>
                  <button type="button" data-legacy-click="setHermesQuickModel('google/gemini-2.5-flash', 'openrouter')" className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 border border-[var(--border)] text-[10px] font-mono transition cursor-pointer" data-i18n="settings.kernel.gemini_2_5_flash">Gemini 2.5 Flash</button>
                  <button type="button" data-legacy-click="setHermesQuickModel('anthropic/claude-3.5-sonnet', 'openrouter')" className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 border border-[var(--border)] text-[10px] font-mono transition cursor-pointer" data-i18n="settings.kernel.claude_3_5_sonnet">Claude 3.5 Sonnet</button>
                  <button type="button" data-legacy-click="setHermesQuickModel('meta-llama/llama-3.3-70b-instruct', 'openrouter')" className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 border border-[var(--border)] text-[10px] font-mono transition cursor-pointer" data-i18n="settings.kernel.llama_3_3_70b">Llama 3.3 70B</button>
                  <button type="button" data-legacy-click="setHermesQuickModel('auto/best-coding', 'omniroute')" className="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 border border-[var(--border)] text-[10px] font-mono transition cursor-pointer" data-i18n="settings.kernel.omniroute_best_coding">OmniRoute Best-Coding</button>
                </div>
              </div>
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.standard_provider">Standard Provider</label>
                <select id="hermes-cfg-model-provider" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer">
                  <option value="openrouter" data-i18n="settings.kernel.openrouter_empfohlen">OpenRouter (Empfohlen)</option>
                  <option value="omniroute" data-i18n="settings.kernel.omniroute_lokal_port_20128">OmniRoute (Lokal Port 20128)</option>
                  <option value="google" data-i18n="settings.kernel.google_gemini_direct">Google Gemini Direct</option>
                  <option value="groq" data-i18n="settings.kernel.groq_high_speed">Groq High-Speed</option>
                  <option value="local" data-i18n="settings.kernel.lokale_engine">Lokale Engine</option>
                </select>
                <div className="mt-2">
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-0.5" data-i18n="settings.kernel.custom_base_url_optional">Custom Base URL (Optional)</label>
                  <input type="text" id="hermes-cfg-base-url" placeholder="http://omniroute:20128/v1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1 text-[11px] text-[var(--foreground)] font-mono focus:outline-none" data-i18n-placeholder="settings.kernel.placeholder_http_omniroute_20128_v1" />
                </div>
              </div>
            </div>
          </div>
          <div id="hermes-sec-2" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-brain w-3.5 h-3.5 text-purple-500" data-lucide-rendered="brain"><path d="M12 18V5" /><path d="M15 13a4.17 4.17 0 01-3-4 4.17 4.17 0 01-3 4" /><path d="M17.707 6.294A3 3 0 1012 5a3 3 0 10-5.707 1.294" /><path d="M17.996 5.125a4 4 0 012.526 5.77" /><path d="M18 18a4 4 0 002-7.465" /><path d="M19.967 17.482a4 4 0 11-7.967.517 4 4 0 11-7.967-.517" /><path d="M6 18a4 4 0 01-2-7.465" /><path d="M6.004 5.125a4 4 0 00-2.526 5.77" /></svg> <span data-i18n="settings.kernel.2_agenten_ausfuehrung_thinking_runden_limi">2. Agenten-Ausführung, Thinking &amp; Runden-Limits (agent)</span>
              </h5>
              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9.5px] font-mono font-bold" data-i18n="settings.kernel.sync_mit_archon_concurrency_circuit_breake">⇄ Sync mit Archon Concurrency &amp; Circuit-Breaker</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.reasoning_effort">Reasoning Effort</label>
                <select id="hermes-cfg-reasoning-effort" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none cursor-pointer">
                  <option value="none" data-i18n="settings.kernel.none_off_0_tokens">None / Off (0 Tokens)</option>
                  <option value="off" data-i18n="settings.kernel.aus_kein_reasoning">Aus (Kein Reasoning)</option>
                  <option value="minimal" data-i18n="settings.kernel.minimal_1k_tokens">Minimal (~1k Tokens)</option>
                  <option value="low" data-i18n="settings.kernel.niedrig_2k_tokens">Niedrig (~2k Tokens)</option>
                  <option value="medium" data-i18n="settings.kernel.mittel_4k_tokens">Mittel (~4k Tokens)</option>
                  <option value="high" data-i18n="settings.kernel.hoch_8k_tokens">Hoch (~8k Tokens)</option>
                  <option value="max" data-i18n="settings.kernel.maximum_16k_tokens">Maximum (~16k Tokens)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_context_tokens">Max Context Tokens</label>
                <input type="number" id="hermes-cfg-max-context-tokens" min="4000" max="256000" step="1000" value="32000" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none" />
              </div>
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_history_messages">Max History Messages</label>
                <input type="number" id="hermes-cfg-max-history" min="5" max="200" step="1" value="20" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none" />
              </div>
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.task_timeout_sek">Task Timeout (Sek.) ⇄</label>
                <input type="number" id="hermes-cfg-task-timeout" min="10" max="600" step="5" value="60" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none" />
              </div>
              <div>
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_turns_zuege">Max Turns (Züge) ⇄</label>
                <input type="number" id="hermes-cfg-max-turns" min="5" max="200" step="5" value="60" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs text-[var(--foreground)] font-mono focus:outline-none" />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.abschluss_verifikation_erzwingen_verify_on">Abschluss-Verifikation erzwingen (verify_on_stop)</span>
                  <span className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.prueft_vor_beendigung_eines_tasks_automati">Prüft vor Beendigung eines Tasks automatisch, ob alle Ziele erfüllt wurden</span>
                </div>
                <input type="checkbox" id="hermes-cfg-verify-on-stop" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.ausfuehrliche_debug_ausgabe_verbose">Ausführliche Debug-Ausgabe (verbose)</span>
                  <span className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.gibt_interne_tool_argumente_und_system_tra">Gibt interne Tool-Argumente und System-Traces im Stream aus</span>
                </div>
                <input type="checkbox" id="hermes-cfg-verbose" className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
          </div>
          <div id="hermes-sec-3" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layout w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="layout"><rect width={18} height={18} x="3" y="3" rx="2" /><path d="M3 9h18" /><path d="M9 21V9" /></svg> <span data-i18n="settings.kernel.3_anzeige_streaming_benutzeroberflaeche_di">3. Anzeige, Streaming &amp; Benutzeroberfläche (display &amp; streaming)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.visuelle_transparenz_stream_modus_benachri">Visuelle Transparenz, Stream-Modus &amp; Benachrichtigungen</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.language">Systemsprache</label>
                <select id="hermes-cfg-language" data-legacy-change="window.archonI18n &amp;&amp; window.archonI18n.setLanguage(this.value)" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono font-medium shadow-xs">
                  <option value="de" data-i18n="settings.kernel.deutsch_de">🇩🇪 Deutsch (de)</option>
                  <option value="en" data-i18n="settings.kernel.english_en">🇺🇸 English (en)</option>
                  <option value="es" data-i18n="settings.kernel.espa_ol_es">🇪🇸 Español (es)</option>
                  <option value="fr" data-i18n="settings.kernel.fran_ais_fr">🇫🇷 Français (fr)</option>
                  <option value="pt" data-i18n="settings.kernel.portugu_s_pt">🇵🇹 Português (pt)</option>
                  <option value="ru" data-i18n="settings.kernel.ru">🇷🇺 Русский (ru)</option>
                  <option value="ja" data-i18n="settings.kernel.ja">🇯🇵 日本語 (ja)</option>
                  <option value="ko" data-i18n="settings.kernel.ko">🇰🇷 한국어 (ko)</option>
                  <option value="zh" data-i18n="settings.kernel.zh">🇨🇳 简体中文 (zh)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.bei_laufendem_task_busy_input_mode">Bei laufendem Task (busy_input_mode)</label>
                <select id="hermes-cfg-busy-input-mode" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono">
                  <option value="interrupt" data-i18n="settings.kernel.interrupt_sofort_dazwischenfunken">Interrupt (Sofort dazwischenfunken)</option>
                  <option value="queue" data-i18n="settings.kernel.queue_hinten_einreihen">Queue (Hinten einreihen)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.tool_fortschritt_tool_progress">Tool-Fortschritt (tool_progress)</label>
                <select id="hermes-cfg-tool-progress" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono">
                  <option value="all" data-i18n="settings.kernel.alle_schritte_anzeigen_all">Alle Schritte anzeigen (all)</option>
                  <option value="summary" data-i18n="settings.kernel.nur_zusammenfassung_summary">Nur Zusammenfassung (summary)</option>
                  <option value="off" data-i18n="settings.kernel.ausgeblendet_off">Ausgeblendet (off)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.hintergrund_meldungen">Hintergrund-Meldungen</label>
                <select id="hermes-cfg-bg-notifications" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono">
                  <option value="all" data-i18n="settings.kernel.alle_prozesse_all">Alle Prozesse (all)</option>
                  <option value="errors" data-i18n="settings.kernel.nur_bei_fehlern_errors">Nur bei Fehlern (errors)</option>
                  <option value="none" data-i18n="settings.kernel.stumm_none">Stumm (none)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.zeitstempel_format">Zeitstempel-Format</label>
                <input type="text" id="hermes-cfg-timestamp-format" value="%H:%M:%S" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.cli_skin">CLI Skin</label>
                <input type="text" id="hermes-cfg-skin" value="coffee-shop" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.hermes_dashboard_theme">Hermes Dashboard Theme</label>
                <input type="text" id="hermes-cfg-dashboard-theme" value="boring-light" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.cot_reasoning_einblenden">CoT-Reasoning einblenden</span>
                <input type="checkbox" id="hermes-cfg-reasoning-full" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.token_kosten_anzeige">Token- &amp; Kosten-Anzeige</span>
                <input type="checkbox" id="hermes-cfg-show-cost" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.zeitstempel_im_stream">Zeitstempel im Stream</span>
                <input type="checkbox" id="hermes-cfg-timestamps" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.signalton_bei_abschluss">Signalton bei Abschluss</span>
                <input type="checkbox" id="hermes-cfg-bell-complete" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.echtzeit_token_streaming">Echtzeit-Token-Streaming</span>
                <input type="checkbox" id="hermes-cfg-streaming" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.kompakt_ansicht_compact">Kompakt-Ansicht (compact)</span>
                <input type="checkbox" id="hermes-cfg-compact" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.zwischenmeldungen_interim">Zwischenmeldungen (interim)</span>
                <input type="checkbox" id="hermes-cfg-interim-msg" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.langlaeufer_warnung">Langläufer-Warnung</span>
                <input type="checkbox" id="hermes-cfg-long-running-notif" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.fortschritt_nach_lauf_ausblenden">Fortschritt nach Lauf ausblenden</span>
                <input type="checkbox" id="hermes-cfg-cleanup-progress" className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
          </div>
          <div id="hermes-sec-4" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-network w-3.5 h-3.5 text-sky-500" data-lucide-rendered="network"><rect x="16" y="16" width={6} height={6} rx="1" /><rect x="2" y="16" width={6} height={6} rx="1" /><rect x="9" y="2" width={6} height={6} rx="1" /><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" /><path d="M12 12V8" /></svg> <span data-i18n="settings.kernel.4_gateway_multiplexing_plattform_kanaele_g">4. Gateway, Multiplexing &amp; Plattform-Kanäle (gateway &amp; platforms)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.multi_profil_routing_externe_schnittstelle">Multi-Profil-Routing &amp; externe Schnittstellen</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.profil_multiplexing">Profil-Multiplexing</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.mehrere_agenten_profile_parallel_routen">Mehrere Agenten-Profile parallel routen</span>
                </div>
                <input type="checkbox" id="hermes-cfg-multiplex-profiles" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.agent_to_agent_a2a">Agent-to-Agent (A2A)</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.direkte_delegation_zwischen_rollen">Direkte Delegation zwischen Rollen</span>
                </div>
                <input type="checkbox" id="hermes-cfg-a2a-enabled" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.telegram_plattform_aktiv">Telegram-Plattform aktiv</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.mobiler_bot_kanal_in_hermes">Mobiler Bot-Kanal in Hermes</span>
                </div>
                <input type="checkbox" id="hermes-cfg-telegram-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.webhook_ingest_aktiv">Webhook-Ingest aktiv</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.externe_trigger_ueber_http_webhook">Externe Trigger über HTTP-Webhook</span>
                </div>
                <input type="checkbox" id="hermes-cfg-webhook-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.dedizierter_api_server">Dedizierter API-Server</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.openai_kompatibler_hermes_endpunkt">OpenAI-kompatibler Hermes-Endpunkt</span>
                </div>
                <input type="checkbox" id="hermes-cfg-api-server-enabled" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.kernel.sitzungen_pro_nutzer_buendeln">Sitzungen pro Nutzer bündeln</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.kernel.group_sessions_per_user">group_sessions_per_user</span>
                </div>
                <input type="checkbox" id="hermes-cfg-group-sessions" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
          </div>
          <div id="hermes-sec-5" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-3.5 h-3.5 text-amber-500" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg> <span data-i18n="settings.kernel.5_befehls_allowlist_code_execution_limits">5. Befehls-Allowlist &amp; Code-Execution Limits (command_allowlist &amp; code_execution)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.zero_trust_ausfuehrungsberechtigungen">Zero-Trust Ausführungsberechtigungen</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer hover:bg-[var(--secondary)] transition">
                <input type="checkbox" id="hermes-allow-heredoc" className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500" />
                <span className="text-xs font-mono font-medium text-[var(--foreground)]" data-i18n="settings.kernel.script_execution_via_heredoc">script execution via heredoc</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer hover:bg-[var(--secondary)] transition">
                <input type="checkbox" id="hermes-allow-execute-code" className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500" />
                <span className="text-xs font-mono font-medium text-[var(--foreground)]" data-i18n="settings.kernel.execute_code">execute_code</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer hover:bg-[var(--secondary)] transition">
                <input type="checkbox" id="hermes-allow-bash" className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500" />
                <span className="text-xs font-mono font-medium text-[var(--foreground)]" data-i18n="settings.kernel.terminal_bash">terminal_bash</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_tool_calls_pro_code_lauf_max_tool_call">Max. Tool-Calls pro Code-Lauf (max_tool_calls)</label>
                <input type="number" id="hermes-cfg-code-max-calls" min="5" max="500" value="50" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.code_execution_timeout_sekunden">Code-Execution Timeout (Sekunden)</label>
                <input type="number" id="hermes-cfg-code-timeout" min="10" max="1800" value="300" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-6" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-terminal w-3.5 h-3.5 text-cyan-500" data-lucide-rendered="terminal"><path d="M12 19h8" /><path d="m4 17 6-6-6-6" /></svg> <span data-i18n="settings.kernel.6_terminal_backend_container_ressourcen_te">6. Terminal-Backend &amp; Container-Ressourcen (terminal)</span>
              </h5>
              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9.5px] font-mono font-bold" data-i18n="settings.kernel.sync_mit_archon_docker_sandbox">⇄ Sync mit Archon Docker-Sandbox</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.terminal_backend">Terminal-Backend</label>
                <select id="hermes-cfg-term-backend" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono">
                  <option value="local" data-i18n="settings.kernel.lokal_im_container_local">Lokal im Container (local)</option>
                  <option value="docker" data-i18n="settings.kernel.isolierter_sub_container_docker">Isolierter Sub-Container (docker)</option>
                  <option value="ssh" data-i18n="settings.kernel.remote_ssh_host_ssh">Remote SSH-Host (ssh)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.home_modus_home_mode">Home-Modus (home_mode)</label>
                <select id="hermes-cfg-term-homemode" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono">
                  <option value="auto" data-i18n="settings.kernel.automatisch_auto">Automatisch (auto)</option>
                  <option value="isolated" data-i18n="settings.kernel.isoliertes_home_isolated">Isoliertes Home (isolated)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.arbeitsverzeichnis_cwd">Arbeitsverzeichnis (cwd)</label>
                <input type="text" id="hermes-cfg-term-cwd" value="." className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.befehls_timeout_sek">Befehls-Timeout (Sek.) ⇄</label>
                <input type="number" id="hermes-cfg-term-timeout" min="10" max="1800" value="180" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.container_cpu_kerne">Container CPU-Kerne ⇄</label>
                <input type="number" id="hermes-cfg-term-cpu" step="0.5" min="0.5" max="16" value="1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.container_ram_mb">Container RAM (MB)</label>
                <input type="number" id="hermes-cfg-term-ram" step="256" min="256" max="65536" value="5120" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.container_disk_mb">Container Disk (MB)</label>
                <input type="number" id="hermes-cfg-term-disk" step="1024" min="1024" max="512000" value="51200" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.container_lebensdauer_sek">Container-Lebensdauer (Sek.)</label>
                <input type="number" id="hermes-cfg-term-lifetime" min="30" max="86400" value="300" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.persistenter_container_zustand_container_p">Persistenter Container-Zustand (container_persistent)</span>
                <input type="checkbox" id="hermes-cfg-term-persistent" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.cwd_in_docker_workspace_mounten">CWD in Docker-Workspace mounten</span>
                <input type="checkbox" id="hermes-cfg-term-mount-cwd" className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
          </div>
          <div id="hermes-sec-7" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-alert w-3.5 h-3.5 text-rose-500" data-lucide-rendered="shield-alert"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg> <span data-i18n="settings.kernel.7_native_tool_loop_guardrails_tool_loop_gu">7. Native Tool-Loop-Guardrails (tool_loop_guardrails)</span>
              </h5>
              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9.5px] font-mono font-bold" data-i18n="settings.kernel.sync_mit_archon_loop_killer">⇄ Sync mit Archon Loop-Killer</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.schleifen_warnungen_an_agent_injizieren_wa">Schleifen-Warnungen an Agent injizieren (warnings_enabled) ⇄</span>
                <input type="checkbox" id="hermes-cfg-loop-warn-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.harter_zwangsabbruch_bei_endlosschleife_ha">Harter Zwangsabbruch bei Endlosschleife (hard_stop_enabled)</span>
                <input type="checkbox" id="hermes-cfg-loop-stop-enabled" className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.warn_exakter_fehler">Warn: Exakter Fehler</label>
                <input type="number" id="hermes-cfg-warn-exact" min="1" max="20" value="2" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.warn_gleiches_tool">Warn: Gleiches Tool</label>
                <input type="number" id="hermes-cfg-warn-same" min="1" max="20" value="3" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.warn_kein_fortschritt">Warn: Kein Fortschritt</label>
                <input type="number" id="hermes-cfg-warn-noprog" min="1" max="20" value="2" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-rose-500 font-bold mb-1" data-i18n="settings.kernel.stop_exakter_fehler">Stop: Exakter Fehler ⇄</label>
                <input type="number" id="hermes-cfg-stop-exact" min="2" max="30" value="5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-rose-500 font-bold mb-1" data-i18n="settings.kernel.stop_gleiches_tool">Stop: Gleiches Tool</label>
                <input type="number" id="hermes-cfg-stop-same" min="2" max="30" value="8" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9.5px] font-mono uppercase text-rose-500 font-bold mb-1" data-i18n="settings.kernel.stop_kein_fortschritt">Stop: Kein Fortschritt</label>
                <input type="number" id="hermes-cfg-stop-noprog" min="2" max="30" value="5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-8" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-Minimize-2 w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="Minimize-2"><path d="m14 10 7-7" /><path d="M20 10h-6V4" /><path d="m3 21 7-7" /><path d="M4 14h6v6" /></svg> <span data-i18n="settings.kernel.8_kontext_kompression_prompt_caching_compr">8. Kontext-Kompression &amp; Prompt-Caching (compression &amp; prompt_caching)</span>
              </h5>
              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9.5px] font-mono font-bold" data-i18n="settings.kernel.sync_mit_archon_context_compactor">⇄ Sync mit Archon Context-Compactor</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.automatische_kontext_kompression_aktiv">Automatische Kontext-Kompression aktiv ⇄</span>
                <input type="checkbox" id="hermes-cfg-comp-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.kontextfenster_fuer_gpt_5_4_codex_automati">Kontextfenster für GPT-5.4/Codex automatisch anheben</span>
                <input type="checkbox" id="hermes-cfg-comp-autoraise" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.ausloese_quote_0_1_0_9">Auslöse-Quote (0.1–0.9)</label>
                <input type="number" id="hermes-cfg-comp-threshold" step="0.05" min="0.1" max="0.95" value="0.5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.ziel_quote_target_ratio">Ziel-Quote (target_ratio)</label>
                <input type="number" id="hermes-cfg-comp-ratio" step="0.05" min="0.05" max="0.8" value="0.2" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.schuetze_letzte_n_turns">Schütze letzte N Turns ⇄</label>
                <input type="number" id="hermes-cfg-comp-last-n" min="1" max="100" value="20" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.schuetze_erste_n_turns">Schütze erste N Turns</label>
                <input type="number" id="hermes-cfg-comp-first-n" min="1" max="20" value="3" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.provider_prompt_cache_ttl">Provider Prompt-Cache TTL</label>
                <select id="hermes-cfg-prompt-cache-ttl" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="5m" data-i18n="settings.kernel.5_minuten_5m_standard">5 Minuten (5m – Standard)</option>
                  <option value="1h" data-i18n="settings.kernel.1_stunde_1h_extended">1 Stunde (1h – Extended)</option>
                  <option value="off" data-i18n="settings.kernel.deaktiviert_off">Deaktiviert (off)</option>
                </select>
              </div>
            </div>
            <div id="archon-context-compactor-settings" className="mt-3 pt-3 border-t border-[var(--border)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-[var(--foreground)]">Archon Context-Compactor (M99)</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[9.5px] font-mono font-bold">Dynamisches Fenster (128k / 200k / 1M · Fallback 32k)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span id="cc-cfg-save-status" className="text-[10.5px] font-mono text-[var(--muted-foreground)]"></span>
                  <button type="button" data-legacy-click="window.saveContextCompactorSettings &amp;&amp; window.saveContextCompactorSettings()" className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-mono font-bold transition cursor-pointer shadow-2xs">
                    Compactor speichern
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                  <span className="text-xs font-mono font-bold text-[var(--foreground)]">Compactor aktiv</span>
                  <input type="checkbox" id="cc-cfg-enabled" checked className="w-4 h-4 rounded text-emerald-600" />
                </label>
                <div>
                  <label htmlFor="cc-cfg-trigger-threshold" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Trigger-Schwelle (Tokens)</label>
                  <input type="number" id="cc-cfg-trigger-threshold" min="1000" max="1000000" step="1000" value="6000" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
                </div>
                <div>
                  <label htmlFor="cc-cfg-auto-compact-pct" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Auto-Compact ab (%)</label>
                  <input type="number" id="cc-cfg-auto-compact-pct" min="10" max="99" step="1" value="85" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
                </div>
                <div>
                  <label htmlFor="cc-cfg-keep-recent" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1">Letzte Turns behalten</label>
                  <input type="number" id="cc-cfg-keep-recent" min="1" max="100" step="1" value="4" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
                </div>
              </div>
            </div>
          </div>
          <div id="hermes-sec-9" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-database w-3.5 h-3.5 text-purple-500" data-lucide-rendered="database"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5V19A9 3 0 0 0 21 19V5" /><path d="M3 12A9 3 0 0 0 21 12" /></svg> <span data-i18n="settings.kernel.9_hermes_gedaechtnis_session_reset_skill_s">9. Hermes Gedächtnis, Session-Reset &amp; Skill-Synthese (memory, session_reset, skills)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.langzeit_notizen_sitzungs_rotation_skill_v">Langzeit-Notizen, Sitzungs-Rotation &amp; Skill-Vorschläge</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.hermes_langzeitgedaechtnis_memory_md_aktiv">Hermes Langzeitgedächtnis (MEMORY.md) aktiv</span>
                <input type="checkbox" id="hermes-cfg-mem-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.nutzerprofil_gedaechtnis_user_md_aktiv">Nutzerprofil-Gedächtnis (USER.md) aktiv</span>
                <input type="checkbox" id="hermes-cfg-user-prof-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.memory_limit_zeichen">Memory-Limit (Zeichen)</label>
                <input type="number" id="hermes-cfg-mem-char-limit" min="500" max="20000" step="100" value="2200" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.user_limit_zeichen">User-Limit (Zeichen)</label>
                <input type="number" id="hermes-cfg-user-char-limit" min="500" max="20000" step="100" value="1375" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.flush_ab_n_turns">Flush ab N Turns</label>
                <input type="number" id="hermes-cfg-mem-flush-turns" min="1" max="50" value="6" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.memory_nudge_turns">Memory-Nudge (Turns)</label>
                <input type="number" id="hermes-cfg-mem-nudge" min="1" max="100" value="10" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 border-t border-[var(--border)]/60">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.session_reset_modus">Session-Reset Modus</label>
                <select id="hermes-cfg-sreset-mode" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="both" data-i18n="settings.kernel.taeglich_inaktivitaet_both">Täglich &amp; Inaktivität (both)</option>
                  <option value="daily" data-i18n="settings.kernel.nur_zur_festen_uhrzeit_daily">Nur zur festen Uhrzeit (daily)</option>
                  <option value="idle" data-i18n="settings.kernel.nur_nach_inaktivitaet_idle">Nur nach Inaktivität (idle)</option>
                  <option value="off" data-i18n="settings.kernel.kein_auto_reset_off">Kein Auto-Reset (off)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.reset_stunde_0_23_uhr">Reset-Stunde (0–23 Uhr)</label>
                <input type="number" id="hermes-cfg-sreset-hour" min="0" max="23" value="4" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.idle_reset_minuten">Idle-Reset (Minuten)</label>
                <input type="number" id="hermes-cfg-sreset-idle" min="15" max="10080" step="15" value="1440" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.skill_erstellungs_nudge">Skill-Erstellungs-Nudge</label>
                <input type="number" id="hermes-cfg-skill-nudge" min="3" max="100" value="15" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-10" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-users w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="users"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" /></svg> <span data-i18n="settings.kernel.10_subagenten_delegation_mixture_of_agents">10. Subagenten-Delegation &amp; Mixture-of-Agents (delegation &amp; moa)</span>
              </h5>
              <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[9.5px] font-mono font-bold" data-i18n="settings.kernel.sync_mit_archon_concurrency_konsens_gate">⇄ Sync mit Archon Concurrency &amp; Konsens-Gate</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_parallele_subagenten">Max. parallele Subagenten ⇄</label>
                <input type="number" id="hermes-cfg-deleg-children" min="1" max="16" value="5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.max_iterationen_pro_subagent">Max. Iterationen pro Subagent</label>
                <input type="number" id="hermes-cfg-deleg-iterations" min="5" max="200" value="50" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.mixture_of_agents_moa_aktiv">Mixture-of-Agents (MoA) aktiv ⇄</span>
                <input type="checkbox" id="hermes-cfg-moa-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.moa_fanout_modus">MoA Fanout-Modus</label>
                <select id="hermes-cfg-moa-fanout" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="user_turn" data-i18n="settings.kernel.nur_bei_nutzerfrage_user_turn">Nur bei Nutzerfrage (user_turn)</option>
                  <option value="always" data-i18n="settings.kernel.bei_jedem_schritt_always">Bei jedem Schritt (always)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.moa_max_tokens">MoA Max. Tokens</label>
                <input type="number" id="hermes-cfg-moa-tokens" step="512" min="512" max="32768" value="4096" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.bei_teil_ausfall_degraded">Bei Teil-Ausfall (degraded)</label>
                <select id="hermes-cfg-moa-degraded" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="loud" data-i18n="settings.kernel.warnung_anzeigen_loud">Warnung anzeigen (loud)</option>
                  <option value="silent" data-i18n="settings.kernel.stumm_fortfahren_silent">Stumm fortfahren (silent)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.aggregator_provider">Aggregator-Provider</label>
                <input type="text" id="hermes-cfg-moa-agg-prov" value="custom:omniroute:20128" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.aggregator_modell">Aggregator-Modell</label>
                <input type="text" id="hermes-cfg-moa-agg-model" value="auto/best-free" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-11" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 text-sky-500" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg> <span data-i18n="settings.kernel.11_hilfsmodelle_fuer_bildanalyse_web_extra">11. Hilfsmodelle für Bildanalyse &amp; Web-Extraktion (auxiliary)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.spezialisierte_co_prozessoren_fuer_screens">Spezialisierte Co-Prozessoren für Screenshots &amp; HTML-Parsing</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.vision_provider">Vision-Provider</label>
                <input type="text" id="hermes-cfg-aux-vis-prov" value="custom:Omniroute:20128" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.vision_modell_leer_auto">Vision-Modell (leer = Auto)</label>
                <input type="text" id="hermes-cfg-aux-vis-model" placeholder="auto/best-vision" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" data-i18n-placeholder="settings.kernel.placeholder_auto_best_vision" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.web_extract_provider">Web-Extract Provider</label>
                <input type="text" id="hermes-cfg-aux-web-prov" value="auto" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.web_extract_modell_leer_auto">Web-Extract Modell (leer = Auto)</label>
                <input type="text" id="hermes-cfg-aux-web-model" placeholder="auto/fast" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" data-i18n-placeholder="settings.kernel.placeholder_auto_fast" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-12" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-globe w-3.5 h-3.5 text-amber-500" data-lucide-rendered="globe"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg> <span data-i18n="settings.kernel.12_browser_engine_dynamische_tool_suche_br">12. Browser-Engine &amp; Dynamische Tool-Suche (browser &amp; tools.tool_search)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.browser_session_management_lazy_tool_loadi">Browser-Session-Management &amp; Lazy Tool-Loading</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.browser_idle_limit_s">Browser Idle-Limit (s)</label>
                <input type="number" id="hermes-cfg-brow-timeout" min="15" max="1800" value="120" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.browser_provider">Browser-Provider</label>
                <select id="hermes-cfg-brow-provider" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="local" data-i18n="settings.kernel.lokal_chromium">Lokal (Chromium)</option>
                  <option value="browserbase" data-i18n="settings.kernel.browserbase_cloud">Browserbase (Cloud)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.tool_search_modus">Tool-Search Modus</label>
                <select id="hermes-cfg-tsearch-enabled" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="on" data-i18n="settings.kernel.aktiv_on">Aktiv (on)</option>
                  <option value="off" data-i18n="settings.kernel.aus_alle_tools_laden_off">Aus – Alle Tools laden (off)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.tool_search_limit">Tool-Search Limit</label>
                <input type="number" id="hermes-cfg-tsearch-limit" min="1" max="30" value="5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.schwelle">Schwelle (%)</label>
                <input type="number" id="hermes-cfg-tsearch-pct" min="0" max="100" value="0" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.tool_listing">Tool-Listing</label>
                <select id="hermes-cfg-tsearch-listing" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="off" data-i18n="settings.kernel.kompakt_off">Kompakt (off)</option>
                  <option value="on" data-i18n="settings.kernel.vollstaendig_listen_on">Vollständig listen (on)</option>
                </select>
              </div>
            </div>
            <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
              <span className="text-xs font-mono text-[var(--foreground)]" data-i18n="settings.kernel.browser_traffic_ueber_hermes_gateway_tunne">Browser-Traffic über Hermes-Gateway tunneln (use_gateway)</span>
              <input type="checkbox" id="hermes-cfg-brow-gateway" className="w-4 h-4 rounded text-indigo-600" />
            </label>
          </div>
          <div id="hermes-sec-13" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg> <span data-i18n="settings.kernel.13_spracherkennung_stt_sprachausgabe_voice">13. Spracherkennung (STT) &amp; Sprachausgabe (Voice / TTS)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.audio_transkription_automatische_vorlesefu">Audio-Transkription &amp; automatische Vorlesefunktion</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.speech_to_text_stt_aktiviert">Speech-to-Text (STT) aktiviert</span>
                <input type="checkbox" id="hermes-cfg-stt-enabled" checked className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.antworten_automatisch_vorlesen_voice_auto">Antworten automatisch vorlesen (voice.auto_tts)</span>
                <input type="checkbox" id="hermes-cfg-voice-tts" className="w-4 h-4 rounded text-indigo-600" />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.stt_provider">STT Provider</label>
                <select id="hermes-cfg-stt-provider" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="groq" data-i18n="settings.kernel.groq_whisper_schnell">Groq Whisper (Schnell)</option>
                  <option value="openai" data-i18n="settings.kernel.openai_whisper">OpenAI Whisper</option>
                  <option value="local" data-i18n="settings.kernel.lokales_whisper">Lokales Whisper</option>
                  <option value="none" data-i18n="settings.kernel.deaktiviert">Deaktiviert</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.audio_sprache">Audio-Sprache</label>
                <input type="text" id="hermes-cfg-stt-language" value="de" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.groq_modell">Groq Modell</label>
                <input type="text" id="hermes-cfg-stt-groq-model" value="whisper-large-v3" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.openai_modell">OpenAI Modell</label>
                <input type="text" id="hermes-cfg-stt-openai-model" value="whisper-1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.lokales_modell">Lokales Modell</label>
                <input type="text" id="hermes-cfg-stt-local-model" value="base" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
            </div>
          </div>
          <div id="hermes-sec-14" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <h5 className="text-sm font-extrabold tracking-tight text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-archive w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="archive"><rect width={20} height={5} x="2" y="3" rx="1" /><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /><path d="M10 12h4" /></svg> <span data-i18n="settings.kernel.14_update_sicherheit_konfigurations_backup">14. Update-Sicherheit &amp; Konfigurations-Backups (updates)</span>
              </h5>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.rollierende_sicherungen_bei_system_updates">Rollierende Sicherungen bei System-Updates</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] cursor-pointer">
                <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.kernel.backup_vor_jedem_update_pre_update_backup">Backup vor jedem Update (pre_update_backup)</span>
                <input type="checkbox" id="hermes-cfg-upd-backup" className="w-4 h-4 rounded text-indigo-600" />
              </label>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.anzahl_aufbewahrter_backups">Anzahl aufbewahrter Backups</label>
                <input type="number" id="hermes-cfg-upd-keep" min="1" max="30" value="5" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.kernel.lokale_git_aenderungen_bei_update">Lokale Git-Änderungen bei Update</label>
                <select id="hermes-cfg-upd-changes" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs font-mono">
                  <option value="stash" data-i18n="settings.kernel.zwischenspeichern_stash">Zwischenspeichern (stash)</option>
                  <option value="commit" data-i18n="settings.kernel.automatisch_committen_commit">Automatisch committen (commit)</option>
                  <option value="abort" data-i18n="settings.kernel.update_abbrechen_abort">Update abbrechen (abort)</option>
                </select>
              </div>
            </div>
          </div>
          <div id="hermes-sec-15" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-key-round w-4 h-4" data-lucide-rendered="key-round"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" /></svg>
                </div>
                <div>
                  <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2" data-i18n="settings.kernel.15_notfallzugang_verschluesselter_break_gl">15. Notfallzugang &amp; Verschlüsselter Break-Glass Vault (t-8efcf3)</h5>
                  <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.kryptografisch_gesicherter_notfallzugang_b">Kryptografisch gesicherter Notfallzugang bei Betreiberausfall (PBKDF2-200k + SHA256)</span>
                </div>
              </div>
              <div id="break-glass-status-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                Vault Status prüfen...
              </div>
            </div>
            <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-mono">
              <div className="space-y-1">
                <div className="text-[var(--foreground)] font-semibold flex items-center gap-2">
                  <span data-i18n="settings.kernel.notfall_archiv">Notfall-Archiv:</span>
                  <span id="break-glass-meta-filename" className="text-[11px] text-[var(--muted-foreground)]">data/backups/break_glass_vault.enc</span>
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  <span data-i18n="settings.kernel.enthaelt_verschluesselt">Enthält verschlüsselt:</span> <code className="text-zinc-600 dark:text-zinc-400" data-i18n="settings.kernel.env_settings_json_agentic_memory_db_privac">.env, settings.json, agentic_memory.db, privacy_routing.json</code>
                </div>
                <div id="break-glass-checksum-line" className="text-[10px] text-[var(--muted-foreground)] truncate max-w-md">
                  Checksumme: --
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" data-legacy-click="downloadBreakGlassKit()" id="btn-download-break-glass-kit" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg> <span data-i18n="settings.kernel.recovery_kit_md">Recovery-Kit (.md)</span>
                </button>
                <button type="button" data-legacy-click="createBreakGlassVaultUI()" id="btn-create-break-glass-vault" className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-alert w-3.5 h-3.5" data-lucide-rendered="shield-alert"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg> <span data-i18n="settings.kernel.vault_neu_generieren">Vault neu generieren</span>
                </button>
              </div>
            </div>
            <div id="break-glass-new-key-banner" className="hidden p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono uppercase flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-triangle w-4 h-4" data-lucide-rendered="alert-triangle"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg> <span data-i18n="settings.kernel.neuer_notfallschluessel_generiert">Neuer Notfallschlüssel generiert:</span>
                </span>
                <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.kernel.einmalige_anzeige">Einmalige Anzeige!</span>
              </div>
              <div className="flex items-center justify-between gap-3 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] font-mono">
                <span id="break-glass-displayed-key" className="text-sm font-bold text-[var(--foreground)] tracking-wider select-all">ARCHON-BG-...</span>
                <button type="button" data-legacy-click="copyBreakGlassKey()" className="text-xs text-sky-500 hover:text-sky-400 font-semibold flex items-center gap-1 transition cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> <span data-i18n="settings.kernel.kopieren">Kopieren</span>
                </button>
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                <span data-i18n="settings.kernel.drucken_sie_das">Drucken Sie das</span> <strong data-i18n="settings.kernel.recovery_kit">Recovery-Kit</strong> <span data-i18n="settings.kernel.sofort_aus_oder_hinterlegen_sie_diesen_sch">sofort aus oder hinterlegen Sie diesen Schlüssel in einem sicheren Tresor.</span>
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--muted-foreground)]" id="hermes-form-status-msg">Änderungen werden direkt in das Profil übernommen.</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="setSettingsTab('autonomy')" className="shadcn-btn-outline px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer text-indigo-600 dark:text-indigo-400 border-indigo-500/30">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-3.5 h-3.5" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg> <span data-i18n="settings.kernel.zu_autonomie_module_36">Zu Autonomie &amp; Module (36)</span>
              </button>
              <button type="button" data-legacy-click="loadHermesFormSettings()" className="shadcn-btn-outline px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="settings.kernel.zuruecksetzen">Zurücksetzen</span>
              </button>
              <button type="button" data-legacy-click="saveHermesFormSettings()" id="btn-save-hermes-settings" className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
                <span data-i18n="settings.kernel.einstellungen_speichern">Einstellungen Speichern</span>
              </button>
            </div>
          </div>
          <details className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] shadow-2xs group">
            <summary className="text-xs font-mono font-bold text-[var(--muted-foreground)] cursor-pointer hover:text-[var(--foreground)] flex items-center justify-between select-none">
              <span className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-code w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="code"><path d="m16 18 6-6-6-6" /><path d="m8 6-6 6 6 6" /></svg> <span data-i18n="settings.kernel.erweiterte_roh_datenansicht_yaml_quelltext">Erweiterte Roh-Datenansicht (YAML-Quelltext einsehen)</span>
              </span>
              <span className="text-[10px] font-normal text-[var(--muted-foreground)] group-open:hidden" data-i18n="settings.kernel.klicken_zum_ausklappen">Klicken zum Ausklappen</span>
            </summary>
            <div className="pt-3 space-y-2">
              <textarea id="hermes-raw-yaml-editor" rows={10} readOnly spellCheck={false} className="w-full bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-lg p-3 text-xs font-mono leading-relaxed focus:outline-none custom-scrollbar cursor-text opacity-85"></textarea>
              <span className="text-[11px] text-[var(--muted-foreground)] italic" data-i18n="settings.kernel.hinweis_die_bearbeitung_erfolgt_primaer_ue">Hinweis: Die Bearbeitung erfolgt primär über die obigen Eingabefelder und Schalter.</span>
            </div>
          </details>
        </div>
    </>
  );
}

export default SettingsKernelTab;
