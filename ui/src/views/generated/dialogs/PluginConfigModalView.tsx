// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function PluginConfigModalView() {
  return (
    <>
<div id="plugin-config-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="plugin-cfg-title">
    <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--secondary)]/40">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-4 h-4" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
          </div>
          <div>
            <h3 id="plugin-cfg-title" className="text-sm font-extrabold font-mono text-[var(--foreground)]" data-i18n="ui.plugin_config.title">Plugin Einstellungen</h3>
            <span id="plugin-cfg-id" className="text-[10px] font-mono text-[var(--muted-foreground)]">@plugin</span>
          </div>
        </div>
        <button data-legacy-click="closePluginConfigModal()" className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs" id="plugin-cfg-fields-container">
      </div>
      <div className="flex items-center justify-between px-6 py-3.5 border-t border-[var(--border)] bg-[var(--secondary)]/30 shrink-0">
        <span id="plugin-cfg-status" className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-medium"></span>
        <div className="flex items-center gap-2">
          <button data-legacy-click="closePluginConfigModal()" className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--foreground)] hover:bg-[var(--secondary)] transition cursor-pointer" data-i18n="ui.common.cancel">Abbrechen</button>
          <button data-legacy-click="saveCurrentPluginConfig()" id="btn-save-plugin-cfg" className="px-5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-[var(--foreground)] dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg>
            <span data-i18n="ui.plugin_config.save">Einstellungen Speichern</span>
          </button>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
