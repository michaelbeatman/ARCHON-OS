export function SettingsJevTab() {
  return (
    <>
        <div id="settings-tab-jev" className="hidden space-y-4 text-xs p-1">
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-2 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-amber-500 font-bold text-lg">⚡</span>
                  <div>
                    <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.plugins.predecision_typesafe_ai_fast_routing_guard">PreDecision (TypeSafe AI) Fast-Routing &amp; Guardrails</h4>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.ultraschneller_system_1_vorfilter_fuer_bef">Ultraschneller System-1 Vorfilter für Befehle und dynamisches Tool-Pruning zur massiven Token-Ersparnis.</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" id="setting-jev-enabled" className="sr-only peer" data-legacy-change="onJevToggleChanged(this.checked)" />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-800 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-zinc-900 dark:peer-checked:bg-zinc-100"></div>
                  <span className="ml-2.5 text-xs font-mono font-bold text-[var(--foreground)]" id="setting-jev-toggle-label">Inaktiv</span>
                </label>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.verbindung_schnittstelle">Verbindung &amp; Schnittstelle</h5>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.provider_gateway">Provider / Gateway</label>
                  <select id="setting-jev-provider" data-legacy-change="onJevProviderChanged(this.value)" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none cursor-pointer">
                    <option value="openrouter" data-i18n="settings.plugins.openrouter_custom_model">OpenRouter (Custom Model)</option>
                    <option value="typesafe" data-i18n="settings.plugins.typesafe_ai_direct_https_api_typesafe_ai_v">TypeSafe AI Direct (https://api.typesafe.ai/v1/systemone)</option>
                    <option value="omniroute" data-i18n="settings.plugins.omniroute_gateway_20128">OmniRoute Gateway (:20128)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.predecision_modell">PreDecision Modell</label>
                  <input type="text" id="setting-jev-model" value="typesafe/jev-latest" placeholder="z.B. openai/gpt-4o-mini" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" data-i18n-placeholder="settings.plugins.placeholder_z_b_openai_gpt_4o_mini" />
                </div>
                <div className="space-y-1">
                  <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.api_base_url">API Base URL</label>
                  <input type="text" id="setting-jev-url" value="https://openrouter.ai/api/v1" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="block font-mono font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.api_key">API Key</label>
                <div className="flex gap-2">
                  <input type="password" id="setting-jev-key" placeholder="sk-or-v1-... oder typesafe-key" className="flex-1 bg-[var(--card)] border border-[var(--border)] rounded px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none" data-i18n-placeholder="settings.plugins.placeholder_sk_or_v1_oder_typesafe_key" />
                  <button type="button" data-legacy-click="testJevConnection()" className="px-3.5 py-1.5 rounded bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] border border-[var(--border)] font-bold text-xs transition cursor-pointer flex items-center gap-1.5">
                    <span>⚡</span> <span data-i18n="settings.plugins.verbindung_testen">Verbindung Testen</span>
                  </button>
                </div>
                <div id="jev-test-result" className="pt-1"></div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-xs">
              <h5 className="text-[10.5px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.plugins.aktive_optimierungen">Aktive Optimierungen</h5>
              <div className="space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-jev-fastpath" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.fast_path_fuer_system_befehle_0_llm_tokens">Fast-Path für System-Befehle (0 LLM-Tokens)</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.erkennt_standard_befehle_wie_e_mail_sync_g">Erkennt Standard-Befehle wie E-Mail-Sync, Git-Status oder Kontakte und führt sie lokal sofort aus, ohne ein teures generatives Modell aufzurufen.</p>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-jev-pruning" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.dynamisches_tool_pruning">Dynamisches Tool-Pruning</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.schneidet_ungenutzte_mcp_tool_definitionen">Schneidet ungenutzte MCP-Tool-Definitionen vor dem LLM-Aufruf ab und übergibt nur die 2-3 relevanten Werkzeuge. Spart bis zu 6.000 Tokens pro Runde.</p>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input type="checkbox" id="setting-jev-routing" checked className="mt-0.5 rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-400" />
                  <div>
                    <span className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.plugins.agenten_auto_routing">Agenten-Auto-Routing</span>
                    <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.plugins.ordnet_freie_anfragen_im_master_chat_autom">Ordnet freie Anfragen im Master-Chat automatisch dem optimalen Agenten aus den hinterlegten Profilen zu.</p>
                  </div>
                </label>
              </div>
            </div>
          </div>
    </>
  );
}

export default SettingsJevTab;
