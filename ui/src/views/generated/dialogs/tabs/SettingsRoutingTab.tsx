export function SettingsRoutingTab() {
  return (
    <>
        <div id="settings-tab-routing" className="hidden space-y-5 text-xs p-1">
          <div>
            <h4 className="text-sm font-bold text-[var(--foreground)] mb-1 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-4 h-4 text-black dark:text-white" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg> <span data-i18n="settings.routing.title">Multi-Provider &amp; Gateway Management</span>
            </h4>
            <p className="text-[11px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.routing.desc">Wähle und verwalte die LLM-Provider aus dem Hermes-Katalog (OpenRouter, Google AI/Gemini, OmniRoute, Groq, OpenAI). Aktiviere den gewünschten Provider für den Livebetrieb deiner Agenten.</p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h5 className="text-xs font-bold text-[var(--foreground)]" data-i18n="settings.routing.model_routing_title">Modell-Routing pro Aufgabe</h5>
                <p className="text-[10px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.routing.model_routing_desc">Du entscheidest, welches Modell eine Aufgabe bekommt — nicht der Orchestrator. Gilt für Operations und Orchestrator, sobald aktiv.</p>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-mono whitespace-nowrap">
                <input type="checkbox" id="mr-enabled" className="accent-sky-600" /> <span data-i18n="settings.routing.active_label">aktiv</span>
              </label>
            </div>
            <div className="grid grid-cols-12 gap-2 text-[9px] font-mono uppercase text-[var(--muted-foreground)] px-1">
              <span className="col-span-3" data-i18n="settings.routing.col_task">Aufgabe</span><span className="col-span-2" data-i18n="settings.routing.col_key">Key</span><span className="col-span-2" data-i18n="settings.routing.col_provider">Anbieter</span><span className="col-span-4" data-i18n="settings.routing.col_model">Modell</span><span className="col-span-1"></span>
            </div>
            <div id="mr-rows" className="space-y-2"></div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" data-legacy-click="addModelRouteRow()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-mono hover:bg-[var(--secondary)] cursor-pointer" data-i18n="settings.routing.add_task_btn">+ Aufgabe</button>
              <button type="button" data-legacy-click="saveModelRoutingSettings()" className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer" data-i18n="common.save">Speichern</button>
              <span id="mr-status" className="text-[10px] font-mono text-[var(--muted-foreground)]"></span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[var(--border)]">
              <label className="text-[11px] font-mono text-[var(--muted-foreground)]"><span data-i18n="settings.routing.ops_autonomy">Operations-Autonomie</span>
                <select id="mr-autonomy-operations" className="mt-1 w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[11px] font-mono text-[var(--foreground)]">
                  <option value="manual" data-i18n="settings.routing.opt_manual">manual — nur Vorschläge</option>
                  <option value="approval" data-i18n="settings.routing.opt_approval">approval — Freigabe nötig</option>
                  <option value="autonomous" data-i18n="settings.routing.opt_autonomous">autonomous — handelt selbst</option>
                </select>
              </label>
              <label className="text-[11px] font-mono text-[var(--muted-foreground)]"><span data-i18n="settings.routing.orch_autonomy">Orchestrator-Autonomie</span>
                <select id="mr-autonomy-orchestrator" className="mt-1 w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[11px] font-mono text-[var(--foreground)]">
                  <option value="manual" data-i18n="settings.routing.opt_manual">manual — nur Vorschläge</option>
                  <option value="approval" data-i18n="settings.routing.opt_approval">approval — Freigabe nötig</option>
                  <option value="autonomous" data-i18n="settings.routing.opt_autonomous">autonomous — handelt selbst</option>
                </select>
              </label>
              <label className="text-[11px] font-mono text-[var(--muted-foreground)]"><span data-i18n="settings.routing.support_profile">Hilfe-/Support-Agent (Profil)</span>
                <select id="mr-support-profile" className="mt-1 w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-[11px] font-mono text-[var(--foreground)]"></select>
              </label>
            </div>
          </div>
          <div id="llm-active-provider-banner">
          </div>
          <div id="settings-routing-zero-egress-card" className="p-4 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-4 h-4" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-xs font-mono text-[var(--foreground)]" data-i18n="settings.routing.privacy_title">Datenschutz-Routing für sensible Daten</span>
                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold" data-i18n="settings.routing.zero_egress">Zero Egress</span>
                    <span className="px-1.5 py-0.2 rounded bg-teal-500/10 text-teal-600 dark:text-teal-400 text-[10px] font-mono font-bold border border-teal-500/25" title="GoBD-Revisionspflicht: Nicht abschaltbar" data-i18n-title="settings.routing.sha256_mandatory_title" data-i18n="settings.routing.sha256_mandatory">SHA-256 Hashkette: PFLICHT-AKTIV</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.routing.privacy_desc">Finanz-, Vertrags- und CRM-Daten verlassen das System nie unverschlüsselt (Delegation an Lokales LLM / Mistral AI).</p>
                </div>
              </div>
              <div className="flex flex-col items-stretch gap-1.5 w-full md:w-64 shrink-0">
                <button type="button" data-legacy-click="window.verifyZeroEgressSettingsPosture &amp;&amp; window.verifyZeroEgressSettingsPosture('routing-ze-posture-box')" className="px-2.5 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold flex items-center gap-1.5 transition cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle-2 w-3.5 h-3.5" data-lucide-rendered="check-circle-2"><circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" /></svg> <span data-i18n="settings.routing.check_posture">Posture prüfen</span>
                </button>
                <button type="button" data-legacy-click="openPrivacySettingsModal()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings w-3.5 h-3.5" data-lucide-rendered="settings"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></svg> <span data-i18n="settings.routing.configure_btn">Konfigurieren</span>
                </button>
              </div>
            </div>
            <div id="routing-ze-posture-box" className="hidden p-2.5 rounded-lg text-[11px] font-mono border border-[var(--border)] bg-[var(--card)]"></div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]" data-i18n="settings.routing.providers_title">Verfügbare Provider &amp; API-Keys</span>
              <button type="button" data-legacy-click="loadLLMProvidersSettings()" className="text-[11px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition flex items-center gap-1 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3 text-black dark:text-white" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="common.refresh">Aktualisieren</span>
              </button>
            </div>
            <div id="llm-providers-cards-container" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="p-4 text-center text-xs text-[var(--muted-foreground)] font-mono" data-i18n="settings.routing.provider_loading">Lade Provider-Katalog...</div>
            </div>
          </div>
          <hr className="border-[var(--border)]" />
          <div className="mt-4 mb-4">
            <h4 className="text-sm font-bold text-[var(--foreground)] mb-1 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-git-merge w-4 h-4 text-emerald-500" data-lucide-rendered="git-merge"><circle cx="18" cy="18" r="3" /><circle cx="6" cy="6" r="3" /><path d="M6 21V9a9 9 0 0 0 9 9" /></svg> <span data-i18n="settings.routing.cap_title">Automatische Routing Schwellenwerte (Kosten-Limits)</span>
            </h4>
            <p className="text-[11px] text-[var(--muted-foreground)] leading-snug mb-3" data-i18n="settings.routing.cap_desc">Der CEO-Agent entscheidet dynamisch, welche LLM-Kostenstufe für einen Task angemessen ist. Definiere hier die maximalen Kosten pro 1 Million Token für die jeweilige Komplexitätsstufe.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 border border-[var(--border)] rounded-xl bg-[var(--background)] flex flex-col gap-2 relative shadow-xs">
                <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-[10px] font-bold">
                  LOW
                </div>
                <label className="font-bold text-[var(--foreground)] text-xs flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="settings.routing.tier_low_label">Standard / Simple Tasks</span></label>
                <div className="flex items-center gap-2">
                  <span className="text-[var(--muted-foreground)] text-[10px] font-mono">Max $</span>
                  <input type="number" step="0.01" id="setting-routing-cap-low" value="0.10" className="w-full bg-[var(--input)] border border-[var(--border)] rounded text-xs px-2 py-1 text-[var(--foreground)] font-mono outline-none focus:border-[var(--ring)] transition" title="Max $ per 1M Tokens" data-i18n-title="settings.routing.cap_title_attr" />
                  <span className="text-[var(--muted-foreground)] text-[10px] font-mono">/1M</span>
                </div>
                <p className="text-[10px] text-[var(--muted-foreground)] leading-tight" data-i18n="settings.routing.cap_low_desc">Erzwingt günstige Modelle (z.B. OmniRoute Free-Tier oder Flash-Lite).</p>
              </div>
              <div className="p-3 border border-[var(--border)] rounded-xl bg-[var(--background)] flex flex-col gap-2 relative shadow-xs">
                <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-mono text-[10px] font-bold">
                  MEDIUM
                </div>
                <label className="font-bold text-[var(--foreground)] text-xs flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg> <span data-i18n="settings.routing.tier_medium_label">Standard Code &amp; Logic</span></label>
                <div className="flex items-center gap-2">
                  <span className="text-[var(--muted-foreground)] text-[10px] font-mono">Max $</span>
                  <input type="number" step="0.01" id="setting-routing-cap-medium" value="1.00" className="w-full bg-[var(--input)] border border-[var(--border)] rounded text-xs px-2 py-1 text-[var(--foreground)] font-mono outline-none focus:border-[var(--ring)] transition" title="Max $ per 1M Tokens" data-i18n-title="settings.routing.cap_title_attr" />
                  <span className="text-[var(--muted-foreground)] text-[10px] font-mono">/1M</span>
                </div>
                <p className="text-[10px] text-[var(--muted-foreground)] leading-tight" data-i18n="settings.routing.cap_medium_desc">Gutes Preis-Leistungs-Verhältnis (z.B. Haiku 3.5, Gemini Flash).</p>
              </div>
              <div className="p-3 border border-[var(--border)] rounded-xl bg-[var(--background)] flex flex-col gap-2 relative shadow-xs border-indigo-500/30">
                <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[10px] font-bold">
                  HIGH
                </div>
                <label className="font-bold text-[var(--foreground)] text-xs flex items-center gap-1.5"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-brain w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="brain"><path d="M12 18V5" /><path d="M15 13a4.17 4.17 0 01-3-4 4.17 4.17 0 01-3 4" /><path d="M17.707 6.294A3 3 0 1012 5a3 3 0 10-5.707 1.294" /><path d="M17.996 5.125a4 4 0 012.526 5.77" /><path d="M18 18a4 4 0 002-7.465" /><path d="M19.967 17.482a4 4 0 11-7.967.517 4 4 0 11-7.967-.517" /><path d="M6 18a4 4 0 01-2-7.465" /><path d="M6.004 5.125a4 4 0 00-2.526 5.77" /></svg> <span data-i18n="settings.routing.tier_high_label">Complex Reasoning</span></label>
                <div className="flex items-center justify-center p-1.5 bg-[var(--secondary)] border border-[var(--border)] rounded border-dashed text-[10px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                  NO CAP (USE BEST)
                </div>
                <p className="text-[10px] text-[var(--muted-foreground)] leading-tight" data-i18n="settings.routing.cap_high_desc">Ignoriert Kosten für absolute Qualität (z.B. GLM-5.3, Sonnet 3.5).</p>
              </div>
            </div>
          </div>
          <hr className="border-[var(--border)]" />
          <div className="space-y-3 p-4 rounded-xl border border-[var(--border)] bg-[var(--background)] shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span id="omniroute-status-led" className="inline-block w-2.5 h-2.5 rounded-full bg-neutral-500"></span>
                <span className="font-bold text-xs uppercase text-[var(--foreground)]" data-i18n="settings.routing.omniroute_title">OmniRoute Lokales Gateway</span>
                <span className="text-[9px] font-mono bg-neutral-900/10 px-1 py-0.5 rounded text-[var(--muted-foreground)] border border-[var(--border)]">Port 20128</span>
              </div>
              <span id="omniroute-status-text" className="text-[9px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">NICHT GETESTET</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.routing.base_url">OmniRoute Base URL</label>
                <input type="text" id="setting-gateway-url" placeholder="http://localhost:20128/v1" value="http://localhost:20128/v1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.routing.api_key_label">API Key / Bearer Token</label>
                <div className="relative">
                  <input type="password" id="setting-gateway-key" placeholder="Key aus ENV/Secret-Store — leer lassen, wenn dort gesetzt" value="" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono pr-8" />
                  <button data-legacy-click="togglePasswordVisibility('setting-gateway-key')" className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg>
                  </button>
                </div>
              </div>
            </div>
            <div className="pt-2">
              <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.routing.models_title">Verfügbare Modelle (via Gateway)</label>
              <div id="omniroute-model-list" className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 border border-[var(--border)] rounded bg-[var(--card)] custom-scrollbar">
                <span className="text-[10px] text-[var(--muted-foreground)] italic" data-i18n="settings.routing.models_hint">Klicke "Verbindung testen" um Modelle zu laden...</span>
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
              <button type="button" data-legacy-click="testOmniRouteConnection()" className="text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.routing.test_btn">Verbindung testen</span>
              </button>
              <button type="button" data-legacy-click="saveSystemSettings()" className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg> <span data-i18n="settings.routing.save_gateway_btn">Gateway Speichern</span>
              </button>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsRoutingTab;
