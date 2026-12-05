// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ModalCreateApiKeyView() {
  return (
    <>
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
    </>
  );
}
