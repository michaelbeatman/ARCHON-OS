// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function WatchdogAuditorModalView() {
  return (
    <>
<div id="watchdog-auditor-modal" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) closeWatchdogAuditorModal()" className="fixed inset-0 flex items-center justify-center p-3 sm:p-6 hidden animate-in fade-in duration-200 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="watchdog-auditor-modal-heading-imb9f">
    <div className="bg-[#111827] border border-rose-500/40 rounded-2xl shadow-2xl w-full max-w-[780px] max-h-[92vh] flex flex-col overflow-hidden text-slate-100 font-sans shadow-rose-950/40">
      <div className="p-4 sm:p-5 border-b border-slate-800 bg-[#0b0f19] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-alert w-6 h-6" data-lucide-rendered="shield-alert"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 data-i18n="ui.watchdog.title" className="text-sm sm:text-base font-extrabold tracking-tight text-[var(--foreground)] uppercase font-mono" id="watchdog-auditor-modal-heading-imb9f">WATCHDOG SICHERHEITS-AUDITOR</h2>
              <span id="watchdog-incident-count-badge" className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                <span data-i18n="ui.watchdog.incident_count">1 Sicherheitsvorfall erfasst</span>
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] font-mono mt-0.5">
              <span data-i18n="ui.watchdog.subtitle">Automatischer Profil-Kill-Switch • Thread isoliert gestoppt • Gesamtsystem stabil</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" data-legacy-click="triggerTestWatchdogAlarm()" className="px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer" data-i18n-title="ui.watchdog.test_alarm_title" title="Einen Test-Alarm simulieren">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="ui.watchdog.test_alarm">Test-Alarm</span>
          </button>
          <button type="button" data-legacy-click="openAdhocSecurityChat('telegram_bot')" className="px-2.5 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer" data-i18n-title="ui.watchdog.ask_experts_title" title="Sicherheitskanal zu Dr. Hendrik Sasse öffnen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg> <span data-i18n="ui.watchdog.ask_experts">IT-Experten fragen</span>
          </button>
          <button type="button" data-legacy-click="closeWatchdogAuditorModal()" className="p-1.5 rounded-lg text-slate-400 hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-5 h-5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div id="watchdog-incidents-container" className="p-4 sm:p-5 overflow-y-auto space-y-4 custom-scrollbar flex-1 bg-[#090d16]">
        <div className="p-4 rounded-xl border border-rose-500/30 bg-[#131b2e] space-y-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
            <div className="flex items-center gap-2 font-mono">
              <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse"></span>
              <span id="auditor-incident-title" className="font-bold text-xs text-rose-300 tracking-wide" data-i18n="ui.watchdog.incident_title">VORFALL #1: TELEGRAM_BOT</span>
              <span className="px-2 py-0.2 rounded text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30">7x registriert</span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span id="auditor-incident-date" className="text-slate-400">28.8.2026, 08:38:27</span>
              <button data-legacy-click="openAdhocSecurityChat('telegram_bot')" className="px-2.5 py-1 rounded bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 border border-indigo-500/40 text-[10.5px] font-bold transition cursor-pointer flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-3 h-3 text-indigo-400" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg> <span data-i18n="ui.watchdog.ask_it">IT fragen</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase" data-i18n="ui.watchdog.tile_container">DOCKER-CONTAINER</div>
              <div id="auditor-tile-container" className="font-bold text-slate-200 mt-0.5 flex items-center gap-1">
                <span>🐳 hermes</span>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase" data-i18n="ui.watchdog.tile_task">TASK / THREAD</div>
              <div id="auditor-tile-task" className="font-bold text-slate-200 mt-0.5 flex items-center gap-1">
                <span>⚡ tk_test_sandbox</span>
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase" data-i18n="ui.watchdog.tile_rate">GEMESSENE RATE</div>
              <div id="auditor-tile-rate" className="font-bold text-rose-400 mt-0.5">12.500 tok/min</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
              <div className="text-[10px] text-slate-400 uppercase" data-i18n="ui.watchdog.tile_status">AKTUELLER STATUS</div>
              <div id="auditor-tile-status" className="font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
                <span data-i18n="ui.watchdog.status_stopped">🟢 Gestoppt (0 Tok/s)</span>
              </div>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-rose-200 text-xs leading-relaxed space-y-1">
            <div className="font-bold uppercase tracking-wider text-[10px] text-rose-400 font-mono" data-i18n="ui.watchdog.cause_label">AUSLÖSER &amp; URSACHE:</div>
            <p data-i18n="ui.watchdog.cause_text" id="auditor-incident-cause" className="text-[11.5px] text-rose-100">Token Usage Limit Exceeded (14.200 &gt; 10.000 tok/min) – Der Watchdog hat den Thread per SIGTERM isoliert, um weitere API-Kosten und Systemblockaden zu unterbinden.</p>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400">
              <span data-i18n="ui.watchdog.logs_label">Log-Auszug (Supervisor Telemetrie):</span>
              <span className="text-rose-400 font-bold" data-i18n="ui.watchdog.logs_badge">SIGTERM ISOLATION</span>
            </div>
            <div id="auditor-incident-logs" className="p-3 rounded-lg bg-[#050811] border border-slate-800 text-rose-300 font-mono text-[11px] leading-relaxed overflow-x-auto select-text">
&gt; 2026-08-27 19:41:17.185563315 | Messaging platforms + cron scheduler |
&gt; 2026-08-27 19:41:17.185564107 | Press Ctrl+C to stop |
&gt; 2026-08-27 19:41:17.185565209 |
&gt; 2026-08-27 19:41:17.185565590
            </div>
          </div>
        </div>
      </div>
      <div className="p-3 sm:p-4 border-t border-slate-800 bg-[#0b0f19] flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
        <div className="text-[11px] text-[var(--muted-foreground)] font-mono flex items-center gap-1.5">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-info w-3.5 h-3.5 text-slate-400 shrink-0" data-lucide-rendered="info"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>
          <span data-i18n="ui.watchdog.footer_note">Quittieren archiviert den Vorfall im Audit-Log und hebt die temporäre Sperre auf.</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-legacy-click="setTab('log-stream'); closeWatchdogAuditorModal();" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono font-bold transition cursor-pointer">
            <span data-i18n="ui.watchdog.to_log_stream">Zum Log-Stream</span>
          </button>
          <button type="button" data-legacy-click="closeWatchdogAuditorModal()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-slate-800 hover:bg-slate-700 text-[var(--foreground)] font-mono transition cursor-pointer">
            <span data-i18n="ui.watchdog.close">Schließen</span>
          </button>
          <button type="button" data-legacy-click="acknowledgeWatchdogAlarm()" className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-[var(--foreground)] font-mono font-bold transition cursor-pointer shadow-md shadow-rose-950/50">
            <span data-i18n="ui.watchdog.acknowledge">Vorfall quittieren &amp; Agent freigeben</span>
          </button>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
