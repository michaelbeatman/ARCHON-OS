// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function PrivacySettingsModalView() {
  return (
    <>
<div id="privacy-settings-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="privacy-settings-modal-heading-n2een">
  <div className="w-full max-w-xl bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
    <div className="px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--card)]">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-lock w-4 h-4" data-lucide-rendered="shield-lock"><path d="M20 9.807V6a1 1 0 00-1-1c-2 0-4.49-1.19-6.24-2.72a1.17 1.17 0 00-1.52 0C9.5 3.8 7 5 5 5a1 1 0 00-1 1v7c0 3.88 2.107 6.254 5 7.796" /><path d="M19 17v-2a2 2 0 00-4 0v2" /><rect x="13" y="17" width={8} height={5} rx="1" /></svg>
        </div>
        <div>
          <h3 className="text-sm font-bold font-mono text-[var(--foreground)]" data-i18n="ui.privacy.title" id="privacy-settings-modal-heading-n2een">Datenschutz &amp; Lokales LLM (OmniRoute)</h3>
          <p className="text-[11px] font-mono text-[var(--muted-foreground)]" data-i18n="ui.privacy.subtitle">Sensibles On-Premise Routing &amp; EU-DSGVO-Konformität (t-c4489c)</p>
        </div>
      </div>
      <button data-legacy-click="closePrivacySettingsModal()" className="w-7 h-7 rounded-lg hover:bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" aria-label="Close">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
      </button>
    </div>
    <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar text-xs font-mono">
      <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-3 shadow-2xs">
        <div>
          <div className="font-bold text-[var(--foreground)] text-xs flex items-center gap-2">
            <span data-i18n="ui.privacy.sensitive_toggle">Sensibles Routing aktivieren</span>
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold" data-i18n="ui.privacy.zero_egress">Zero Egress</span>
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5" data-i18n="ui.privacy.zero_egress_desc">Finanz-, Vertrags- und CRM-Daten verlassen das lokale System nicht, wenn ein lokales LLM bereitsteht.</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer shrink-0">
          <input type="checkbox" id="privacy-cfg-sensitive-routing" className="sr-only peer" />
          <div className="w-9 h-5 bg-zinc-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
        </label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-xl border border-rose-500/25 bg-[var(--background)] flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-[var(--foreground)] text-[11px]" data-i18n="settings.privacy.hard_block_title">Hard-Block bei Offline-Lokalmodell</div>
            <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.privacy.hard_block_desc">Erzwingt harten Stopp für Finanzen, Verträge &amp; CRM statt Cloud-Fallback.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" id="privacy-cfg-hard-block-offline" checked className="sr-only peer" />
            <div className="w-9 h-5 bg-zinc-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-600"></div>
          </label>
        </div>
        <div className="p-3 rounded-xl border border-amber-500/25 bg-[var(--background)] flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-[var(--foreground)] text-[11px]" data-i18n="settings.privacy.strict_ze_title">Strict Zero-Egress (Gesamtsystem)</div>
            <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.privacy.strict_ze_desc">Blockiert ausnahmslos alle Cloud-Modelle &amp; externe LLM-Endpunkte.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" id="privacy-cfg-zero-egress-strict" className="sr-only peer" />
            <div className="w-9 h-5 bg-zinc-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
          </label>
        </div>
      </div>
      <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[11px] text-[var(--foreground)]" data-i18n="settings.privacy.protected_categories">Geschützte Kategorien (Hard-Block)</span>
          <label className="flex items-center gap-1.5 cursor-pointer text-[10px]">
            <input type="checkbox" id="privacy-cfg-block-prefetch" checked className="rounded text-emerald-600" />
            <span data-i18n="settings.privacy.block_prefetch">CRM/ERP-Prefetch in Cloud sperren</span>
          </label>
        </div>
        <input type="text" id="privacy-cfg-sensitive-categories" value="finance, finanzen, receipts, buchhaltung, erp, invoices, contracts, verträge, crm, kunden, gdpr, dsgvo, personalakte, hr" className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] text-[11px] text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-emerald-500" />
        <div className="flex items-center justify-between text-[10px] text-[var(--muted-foreground)]">
          <span><span data-i18n="settings.privacy.worker_net_label">Worker-Docker-Netz:</span> <code className="text-emerald-600 dark:text-emerald-400" data-i18n="settings.privacy.worker_net_value">archon-worker-zero-egress_net (Internal=true)</code></span>
          <span><span data-i18n="settings.privacy.sha256_chain_label">SHA-256 Dispatch-Kette:</span> <strong className="text-teal-600 dark:text-teal-400" data-i18n="settings.privacy.sha256_chain_mandatory">Pflicht-Aktiv</strong></span>
        </div>
      </div>
      <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500"></span>
            <span className="font-bold text-[var(--foreground)] uppercase text-xs" data-i18n="ui.privacy.local_llm">Lokales LLM (Ollama / LM Studio)</span>
          </div>
          <button data-legacy-click="testLocalLlmConnection()" id="btn-test-local-llm" className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-radio w-3 h-3" data-lucide-rendered="radio"><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /><path d="M19.075 4.933a10 10 0 0 1 0 14.134" /><path d="M4.925 19.067a10 10 0 0 1 0-14.134" /><path d="M7.753 16.239a6 6 0 0 1 0-8.478" /><circle cx="12" cy="12" r="2" /></svg> <span data-i18n="ui.privacy.test_connection">Verbindung testen</span>
          </button>
        </div>
        <div id="local-llm-test-result" className="hidden p-2 rounded-lg text-[11px] font-mono"></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] uppercase text-[var(--muted-foreground)] mb-1 font-bold" data-i18n="ui.privacy.endpoint_url">Endpunkt-URL:</label>
            <input type="text" id="privacy-cfg-local-url" placeholder="http://127.0.0.1:11434/v1" className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500" />
          </div>
          <div>
            <label className="block text-[10px] uppercase text-[var(--muted-foreground)] mb-1 font-bold" data-i18n="ui.privacy.local_model">Lokales Modell:</label>
            <input type="text" id="privacy-cfg-local-model" placeholder="llama3.2" className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500" />
          </div>
        </div>
      </div>
      <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span className="font-bold text-[var(--foreground)] uppercase text-xs" data-i18n="ui.privacy.mistral_title">Mistral AI (EU / Paris, DSGVO-konform)</span>
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold border border-emerald-500/20" data-i18n="ui.privacy.eu_dsgvo">EU-DSGVO</span>
          </div>
          <button data-legacy-click="testMistralConnection()" id="btn-test-mistral" className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-radio w-3 h-3" data-lucide-rendered="radio"><path d="M16.247 7.761a6 6 0 0 1 0 8.478" /><path d="M19.075 4.933a10 10 0 0 1 0 14.134" /><path d="M4.925 19.067a10 10 0 0 1 0-14.134" /><path d="M7.753 16.239a6 6 0 0 1 0-8.478" /><circle cx="12" cy="12" r="2" /></svg> <span data-i18n="ui.privacy.test_mistral">Mistral testen</span>
          </button>
        </div>
        <div id="mistral-test-result" className="hidden p-2 rounded-lg text-[11px] font-mono"></div>
        <div>
          <label className="block text-[10px] uppercase text-[var(--muted-foreground)] mb-1 font-bold"><span data-i18n="ui.privacy.mistral_key">Mistral API-Key:</span></label>
          <input type="password" id="privacy-cfg-mistral-key" placeholder="mis_..." className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-emerald-500" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] uppercase text-[var(--muted-foreground)] mb-1 font-bold"><span data-i18n="ui.privacy.eu_model">EU-Modell:</span></label>
            <input type="text" id="privacy-cfg-mistral-model" placeholder="mistral-large-latest" className="w-full px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-emerald-500" />
          </div>
          <div className="flex items-center pt-5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" id="privacy-cfg-fallback-eu" checked className="rounded border-[var(--border)] text-emerald-600 focus:ring-0" />
              <span className="text-[11px] text-[var(--foreground)]" data-i18n="ui.privacy.fallback">Fallback auf Mistral, falls Lokal offline</span>
            </label>
          </div>
        </div>
      </div>
    </div>
    <div className="px-5 py-3 border-t border-[var(--border)] bg-[var(--card)] flex items-center justify-between shrink-0">
      <span id="privacy-modal-status-text" className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="ui.privacy.status_ready">Status bereit</span>
      <div className="flex items-center gap-2">
        <button data-legacy-click="closePrivacySettingsModal()" className="px-3.5 py-1.5 rounded-xl bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] font-mono text-xs font-semibold transition cursor-pointer" data-i18n="ui.common.cancel">Abbrechen</button>
        <button data-legacy-click="savePrivacySettings()" id="btn-save-privacy-settings" className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-xs font-bold transition cursor-pointer shadow-xs" data-i18n="ui.privacy.save">Speichern &amp; Anwenden</button>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
