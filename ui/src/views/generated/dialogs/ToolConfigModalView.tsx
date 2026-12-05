// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ToolConfigModalView() {
  return (
    <>
<div id="tool-config-modal" role="dialog" aria-modal="true" className="fixed inset-0 flex items-center justify-center p-4 hidden archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="tool-modal-title">
          <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block shadow-xs"></span>
                <h3 id="tool-modal-title" className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate" data-i18n="view.agent_profiles.tool_einstellungen">Tool-Einstellungen</h3>
              </div>
              <button type="button" data-legacy-click="closeToolConfigModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition font-bold text-base cursor-pointer">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 custom-scrollbar text-xs">
              <input type="hidden" id="tool-modal-tool-id" />
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold mb-1" data-i18n="view.agent_profiles.tool_name_identifikator">Tool-Name &amp; Identifikator</label>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" id="tool-modal-name" readOnly className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] font-semibold focus:outline-none" />
                  <input type="text" id="tool-modal-id-display" readOnly className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] font-mono text-[11px] focus:outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold mb-1" data-i18n="view.agent_profiles.funktionsbeschreibung">Funktionsbeschreibung</label>
                <input type="text" id="tool-modal-desc" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] focus:outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold mb-1" data-i18n="view.agent_profiles.ausfuehrungsmodus">Ausführungsmodus</label>
                  <select id="tool-modal-mode" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] focus:outline-none cursor-pointer">
                    <option value="sandbox" data-i18n="view.agent_profiles.isolierte_sandbox_container">Isolierte Sandbox (Container)</option>
                    <option value="direct" data-i18n="view.agent_profiles.direkter_system_zugriff_host">Direkter System-Zugriff (Host)</option>
                    <option value="remote_mcp" data-i18n="view.agent_profiles.remote_mcp_protocol">Remote MCP Protocol</option>
                    <option value="read_only" data-i18n="view.agent_profiles.read_only_modus">Read-Only Modus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold mb-1" data-i18n="view.agent_profiles.timeout_sekunden">Timeout (Sekunden)</label>
                  <input type="number" id="tool-modal-timeout" value="60" min="5" max="600" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] focus:outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] font-bold mb-1" data-i18n="view.agent_profiles.erweiterte_parameter_konfiguration_json">Erweiterte Parameter / Konfiguration (JSON)</label>
                <textarea id="tool-modal-config" className="w-full h-24 bg-[var(--background)] border border-[var(--border)] rounded-xl p-2.5 font-mono text-[11px] text-[var(--foreground)] leading-relaxed focus:outline-none resize-none overflow-y-auto shadow-xs" placeholder="{&quot;enabled&quot;: true}" data-i18n-placeholder="view.agent_profiles.placeholder_enabled_true"></textarea>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]">
                <div>
                  <span className="font-bold text-[var(--foreground)] block text-xs" data-i18n="view.agent_profiles.aktivitaets_status_fuer_dieses_profil">Aktivitäts-Status für dieses Profil</span>
                  <span className="text-[10px] text-[var(--muted-foreground)] block" data-i18n="view.agent_profiles.dem_aktuellen_agenten_zur_verfuegung_stell">Dem aktuellen Agenten zur Verfügung stellen</span>
                </div>
                <input type="checkbox" id="tool-modal-active-toggle" className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer" />
              </div>
            </div>
            <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between shrink-0">
              <button type="button" data-legacy-click="closeToolConfigModal()" className="px-4 py-1.5 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" data-i18n="view.agent_profiles.abbrechen">Abbrechen</button>
              <button type="button" data-legacy-click="saveToolConfigFromModal()" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-1.5 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="view.agent_profiles.einstellungen_uebernehmen">Einstellungen übernehmen</span>
              </button>
            </div>
          </div>
        </div>
    </>
  );
}
