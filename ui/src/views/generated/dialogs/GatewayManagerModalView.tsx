// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function GatewayManagerModalView() {
  return (
    <>
<div id="gateway-manager-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center archon-modal-layer" aria-hidden="true" aria-labelledby="gateway-manager-modal-heading-ducla">
    <div className="absolute inset-0 archon-modal-shade" data-legacy-click="closeGatewayManagerModal()"></div>
    <div className="relative w-[720px] max-w-[95vw] max-h-[85vh] bg-white rounded-2xl shadow-xl flex flex-col overflow-hidden border border-slate-200 z-10 font-sans" style={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1' }}>
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/80">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-xs text-white">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-5 h-5" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
          </div>
          <div>
            <h2 data-i18n="ui.gateway.title" className="text-base font-bold text-slate-800 tracking-tight font-mono" id="gateway-manager-modal-heading-ducla">Gateway Manager</h2>
            <p data-i18n="ui.gateway.summary_loading" id="gw-modal-summary" className="text-xs text-slate-500 font-mono">Lade Profile...</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button data-legacy-click="fetchGatewayProfiles()" className="p-2 rounded-lg hover:bg-slate-200/60 text-slate-500 hover:text-slate-800 transition cursor-pointer" data-i18n-title="ui.common.refresh_title" title="Aktualisieren" aria-label="Aktualisieren">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="gw-refresh-icon" className="lucide lucide-refresh-cw w-4 h-4" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
          </button>
          <button data-legacy-click="closeGatewayManagerModal()" className="p-2 rounded-lg hover:bg-slate-200/60 text-slate-500 hover:text-slate-800 transition cursor-pointer" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center gap-3 text-xs">
        <span data-i18n="ui.gateway.idle_timeout_label" className="text-slate-600 font-medium">Auto-Stop nach Inaktivität:</span>
        <input type="number" id="gw-idle-timeout-input" min="1" max="480" value="30" className="w-16 px-2 py-1 border border-slate-300 rounded-lg text-center text-slate-800 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400 bg-white shadow-2xs" />
        <span data-i18n="ui.gateway.minutes" className="text-slate-500">Minuten</span>
        <button data-i18n="ui.gateway.save" data-legacy-click="saveGatewayIdleTimeout()" className="px-3 py-1 font-semibold rounded-lg transition cursor-pointer shadow-md text-xs hover:bg-indigo-50" style={{ backgroundColor: '#ffffff', color: '#4f46e5', border: '1px solid #4f46e5' }}>Speichern</button>
        <span data-i18n="ui.gateway.autostart_note" className="ml-auto text-[11px] text-slate-400 italic">Autostart-Profile bleiben immer aktiv</span>
      </div>
      <div className="overflow-y-auto flex-1 px-6 py-3 min-h-[220px] bg-white">
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 px-3 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200 mb-1 font-mono">
          <span data-i18n="ui.gateway.col_profile">Profil</span>
          <span data-i18n="ui.gateway.col_status" className="w-20 text-center">Status</span>
          <span data-i18n="ui.gateway.col_autostart" className="w-20 text-center">Autostart</span>
          <span data-i18n="ui.gateway.col_action" className="w-24 text-center">Aktion</span>
        </div>
        <div id="gw-profiles-list-container" className="space-y-1">
        </div>
      </div>
      <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
        <button data-i18n="ui.gateway.stop_all" id="gw-btn-stop-all" data-legacy-click="stopAllGatewayProfiles()" className="px-3.5 py-1.5 text-xs font-semibold rounded-lg hover:bg-rose-50 transition cursor-pointer shadow-md" style={{ backgroundColor: '#ffffff', color: '#e11d48', border: '1px solid #e11d48' }}>Alle stoppen (außer Default)</button>
        <span data-i18n="ui.gateway.footer_hint" id="gw-modal-footer-hint" className="text-[10px] text-slate-400 font-mono">Archon OS v2.0 · Hermes Control</span>
      </div>
    </div>
  </div>
    </>
  );
}
