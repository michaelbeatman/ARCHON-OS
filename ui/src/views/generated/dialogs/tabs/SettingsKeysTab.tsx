export function SettingsKeysTab() {
  return (
    <>
        <div id="settings-tab-keys" className="hidden space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-key w-5 h-5" data-lucide-rendered="key"><path d="m2 21 9.6-9.6" /><path d="m7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19" /><circle cx="15.5" cy="7.5" r="5.5" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.keys.title">API-Keys &amp; Zugriffs-Governance</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.keys.desc">Verwalte kryptografische API-Tokens für n8n, Telegram und MCP-Clients mit Scopes, Rate-Limits und GoBD/ISO-Auditierung.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="loadApiKeys()" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="common.refresh">Aktualisieren</span>
              </button>
              <button type="button" data-legacy-click="openCreateApiKeyModal()" className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold bg-indigo-600 hover:bg-indigo-700 text-white transition cursor-pointer flex items-center gap-1.5 shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg> <span data-i18n="settings.keys.new_key_btn">+ Neuen API-Key generieren</span>
              </button>
            </div>
          </div>
          <div id="api-key-new-token-alert" className="hidden p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle w-4 h-4" data-lucide-rendered="check-circle"><path d="M21.801 10A10 10 0 1 1 17 3.335" /><path d="m9 11 3 3L22 4" /></svg> <span data-i18n="settings.keys.token_alert_title">API-Key erfolgreich generiert!</span>
              </span>
              <button type="button" data-legacy-click="document.getElementById('api-key-new-token-alert').classList.add('hidden')" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" data-i18n="settings.keys.close_btn">Schließen</button>
            </div>
            <p className="text-[11px] text-[var(--foreground)]">
              <span data-i18n="settings.keys.copy_prefix">Kopiere diesen Key</span> <strong data-i18n="settings.keys.copy_now">jetzt</strong><span data-i18n="settings.keys.copy_mid">. Gemäß ISO 27001 &amp; GoBD-Rechtssicherheit wird der Klartext-Token</span> <strong data-i18n="settings.keys.copy_once">nur ein einziges Mal</strong> <span data-i18n="settings.keys.copy_tail">angezeigt und danach ausschließlich als SHA-256-Hash gespeichert:</span>
            </p>
            <div className="flex items-center gap-2 pt-1">
              <input type="text" id="api-key-new-token-input" readOnly className="flex-1 px-3 py-2 text-xs font-mono font-bold bg-[var(--background)] border border-[var(--border)] rounded-lg text-[var(--foreground)] select-all" />
              <button type="button" data-legacy-click="copyNewGeneratedKey()" id="btn-copy-new-key" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> <span data-i18n="settings.keys.copy_btn">Kopieren</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-1 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-bold font-mono text-[10px] text-sky-600 dark:text-sky-400 uppercase">Scope: read_only</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 text-sky-500" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg>
              </div>
              <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_read_desc">Lesender Zugriff auf Status, Container-Telemetrie, Logs und Agentenliste.</p>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-1 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-bold font-mono text-[10px] text-amber-600 dark:text-amber-400 uppercase">Scope: kanban_rw</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-columns w-3.5 h-3.5 text-amber-500" data-lucide-rendered="columns"><rect width={18} height={18} x="3" y="3" rx="2" /><path d="M12 3v18" /></svg>
              </div>
              <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_kanban_desc">Karten lesen, anlegen, verschieben und aktualisieren (z.B. für n8n Workflows).</p>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-1 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-bold font-mono text-[10px] text-emerald-600 dark:text-emerald-400 uppercase">Scope: agent_execute</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bot w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="bot"><path d="M12 8V4H8" /><rect width={16} height={12} x="4" y="8" rx="2" /><path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" /></svg>
              </div>
              <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_agent_desc">Triggerung von autonomen Agenten-Jobs und Chat-Aufträgen (Telegram &amp; Remote).</p>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-1 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="font-bold font-mono text-[10px] text-rose-600 dark:text-rose-400 uppercase">Scope: admin_full</span>
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-3.5 h-3.5 text-rose-500" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
              </div>
              <p className="text-[10.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_admin_desc">Uneingeschränkter Administrator-Zugriff auf alle APIs und Konfigurationen.</p>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between bg-[var(--secondary)]/30">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-list w-4 h-4 text-[var(--foreground)]" data-lucide-rendered="list"><path d="M3 5h.01" /><path d="M3 12h.01" /><path d="M3 19h.01" /><path d="M8 5h13" /><path d="M8 12h13" /><path d="M8 19h13" /></svg>
                <h5 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.keys.table_title">Aktive &amp; Widerrufene API-Keys</h5>
              </div>
              <span id="api-keys-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]">0 Keys</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--secondary)]/10 text-[10.5px] font-mono text-[var(--muted-foreground)] uppercase">
                    <th className="py-2.5 px-4 font-bold" data-i18n="settings.keys.col_name">Name / Verwendungszweck</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_prefix">Key-Präfix</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_scopes">Scopes</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_limits">Rate-Limits</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_created">Erstellt am</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_last_used">Letzte Nutzung</th>
                    <th className="py-2.5 px-3 font-bold" data-i18n="settings.keys.col_status">Status</th>
                    <th className="py-2.5 px-4 font-bold text-right" data-i18n="common.actions">Aktionen</th>
                  </tr>
                </thead>
                <tbody id="api-keys-table-body" className="divide-y divide-[var(--border)] font-mono text-[11px]">
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-[var(--muted-foreground)] font-sans" data-i18n="settings.keys.loading">Lade API-Keys...</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div id="modal-create-api-key" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-create-api-key-heading-qjvmu">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl p-5 w-full max-w-lg shadow-2xl space-y-4 archon-modal-surface">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
                <h4 className="font-bold text-xs uppercase font-mono text-[var(--foreground)] flex items-center gap-2" id="modal-create-api-key-heading-qjvmu">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-key w-4 h-4 text-indigo-500" data-lucide-rendered="key"><path d="m2 21 9.6-9.6" /><path d="m7.5 15.5 2.3 2.3a1 1 0 0 1 0 1.4l-2.1 2.1a1 1 0 0 1-1.4 0L4 19" /><circle cx="15.5" cy="7.5" r="5.5" /></svg> <span data-i18n="settings.keys.create_title">Neuen API-Key anlegen</span>
                </h4>
                <button type="button" data-legacy-click="closeCreateApiKeyModal()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                </button>
              </div>
              <div className="space-y-3 font-sans text-xs">
                <div>
                  <label className="block font-bold text-[11px] uppercase font-mono text-[var(--foreground)] mb-1"><span data-i18n="settings.keys.field_name">Name / Zweck</span> <span className="text-red-500">*</span></label>
                  <input type="text" id="new-key-name" placeholder="z. B. n8n Master Automation oder Telegram Bot" data-i18n-placeholder="settings.keys.ph_key_name" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500 text-xs" />
                </div>
                <div>
                  <label className="block font-bold text-[11px] uppercase font-mono text-[var(--foreground)] mb-1.5" data-i18n="settings.keys.field_scopes">Berechtigungen (Scopes)</label>
                  <div className="grid grid-cols-2 gap-2 bg-[var(--secondary)]/20 p-2.5 rounded-xl border border-[var(--border)]">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" id="scope-read_only" checked className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500" />
                      <div>
                        <div className="font-mono font-bold text-[11px] text-[var(--foreground)]">read_only</div>
                        <div className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_status_logs">Status &amp; Logs lesen</div>
                      </div>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" id="scope-kanban_rw" checked className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500" />
                      <div>
                        <div className="font-mono font-bold text-[11px] text-[var(--foreground)]">kanban_rw</div>
                        <div className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_kanban_rw">Kanban lesen/schreiben</div>
                      </div>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" id="scope-agent_execute" className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500" />
                      <div>
                        <div className="font-mono font-bold text-[11px] text-[var(--foreground)]">agent_execute</div>
                        <div className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_agent_start">Agenten starten</div>
                      </div>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" id="scope-admin_full" className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500" />
                      <div>
                        <div className="font-mono font-bold text-[11px] text-[var(--foreground)]">admin_full</div>
                        <div className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.scope_admin_full">Voller Systemzugriff</div>
                      </div>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[11px] uppercase font-mono text-[var(--foreground)] mb-1" data-i18n="settings.keys.limit_rpm">Limit / Minute (RPM)</label>
                    <input type="number" id="new-key-rpm" value="60" min="0" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs" />
                    <span className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.limit_unlimited">0 = unbegrenzt</span>
                  </div>
                  <div>
                    <label className="block font-bold text-[11px] uppercase font-mono text-[var(--foreground)] mb-1" data-i18n="settings.keys.limit_rpd">Limit / Tag (RPD)</label>
                    <input type="number" id="new-key-rpd" value="5000" min="0" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs" />
                    <span className="text-[9.5px] text-[var(--muted-foreground)]" data-i18n="settings.keys.limit_unlimited">0 = unbegrenzt</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
                <button type="button" data-legacy-click="closeCreateApiKeyModal()" className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-[var(--foreground)] font-mono text-xs cursor-pointer" data-i18n="common.cancel">Abbrechen</button>
                <button type="button" data-legacy-click="submitCreateApiKey()" className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-mono text-xs font-bold cursor-pointer shadow-xs flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.keys.create_btn">Key erzeugen</span>
                </button>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsKeysTab;
