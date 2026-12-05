// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function AdhocSecurityChatModalView() {
  return (
    <>
<div id="adhoc-security-chat-modal" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) closeAdhocSecurityChatModal()" className="fixed inset-0 flex items-center justify-center p-3 sm:p-6 hidden animate-in fade-in duration-200 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="adhoc-security-chat-modal-heading-66p78">
    <div className="bg-[var(--background)] border border-[var(--border)] rounded-2xl shadow-2xl w-full max-w-[960px] h-[92vh] max-h-[92vh] flex flex-col overflow-hidden text-[var(--foreground)] font-sans">
      <div className="p-3 sm:p-4 border-b border-[var(--border)] bg-[var(--card)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <img src="/static/avatars/avatar_005.jpg" className="w-10 h-10 rounded-xl object-cover border border-purple-500/40 bg-slate-800 shadow-md" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" alt="Dr. Hendrik Sasse" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--foreground)]" id="adhoc-security-chat-modal-heading-66p78">Dr. Hendrik Sasse</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)]" data-i18n="ui.adhoc_chat.role">DEVOPS &amp; IT-SICHERHEITS-AUDITOR</span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="ui.adhoc_chat.profile_label">Hermes-Profil: devops_cloud_sec_specialist</p>
          </div>
        </div>
        <button data-legacy-click="closeAdhocSecurityChatModal()" className="p-1.5 rounded-lg text-slate-400 hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-5 h-5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="py-1.5 px-4 bg-[var(--card)] border-b border-[var(--border)] text-center font-mono text-[11px] text-[var(--muted-foreground)] select-none">
        <span data-i18n="ui.adhoc_chat.channel_banner">-- Isolierter Ad-hoc Sicherheitskanal mit Dr. Hendrik Sasse --</span>
      </div>
      <div id="adhoc-chat-messages-container" className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4 custom-scrollbar bg-[var(--background)] text-xs">
        <div className="flex justify-end">
          <div className="max-w-[85%] p-3.5 rounded-2xl bg-indigo-600 text-[var(--foreground)] shadow-md leading-relaxed space-y-2 font-mono text-[11.5px]">
            <p className="font-bold">Hallo! Bitte analysiere den aktuellen Watchdog-Sicherheitsvorfall bei Agent 'telegram_bot': Token Usage Limit Exceeded (14.200 &gt; 10.000 tok/min).</p>
            <p className="text-[10.5px] opacity-90">
              Hallo Dr. Sasse! Bitte analysiere als IT-Sicherheits-Auditor den folgenden System-Vorfall aus unseren Docker- und Watchdog-Logs: Betroffener Agent: telegram_bot • Docker-Container: hermes • Auslöser: Token Usage Limit Exceeded (14.200 &gt; 10.000 tok/min) 🚨 Supervisor Log-Telemetrie: &gt; 2026-08-27 19:41:17.185563315 | Messaging platforms + cron scheduler | &gt; 2026-08-27 19:41:17.185564107 | Press Ctrl+C to stop | &gt; 2026-08-27 19:41:17.185565209 | &gt; 2026-08-27 19:41:17.185565590 Bitte erstelle eine technische Ursachenanalyse auf Deutsch und erkläre, welche Gegenmaßnahmen empfohlen werden.
            </p>
          </div>
        </div>
        <div className="flex justify-start">
          <div className="max-w-[90%] p-4 sm:p-5 rounded-2xl bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] shadow-md leading-relaxed space-y-3 font-sans">
            <div className="font-bold text-sm text-[var(--foreground)] border-b border-[var(--border)] pb-2">
              Technische Ursachenanalyse: Token-Limit-Überschreitung bei telegram_bot (Container: hermes)
            </div>
            <div className="text-[var(--foreground)] space-y-2 text-[11.5px] font-mono leading-relaxed">
              <p><strong className="text-slate-100">Zeitpunkt:</strong> 2026-08-27 19:41:17 UTC<br />
              <strong className="text-slate-100">Ereignis:</strong> Token-Nutzung von 14.200 Tokens pro Minute überschreitet das Limit von 10.000 tokens/min.</p>
              <div className="pt-2 border-t border-slate-800">
                <h4 className="font-bold text-xs text-indigo-400 uppercase font-mono">### 1. Einordnung des Vorfalls</h4>
                <p className="text-[var(--foreground)] font-sans mt-1">
                  Der Telegram-Bot <code className="text-indigo-300 font-mono">telegram_bot</code> (Container <code className="text-cyan-300 font-mono">hermes</code>) hat das konfigurierte Rate-Limit für API-Token überschritten. Dies deutet auf eine <strong>ungewöhnlich hohe Anfragefrequenz</strong> oder <strong>ineffiziente Nutzung der Telegram-API</strong> hin. Die Log-Einträge aus Supervisor zeigen eine Kombination aus "Messaging platforms + cron scheduler", was auf einen möglichen automatisierten Cron-Job hindeutet, der Nachrichten oder Updates in hoher Frequenz verarbeitet.
                </p>
              </div>
              <div className="pt-2 border-t border-slate-800">
                <h4 className="font-bold text-xs text-indigo-400 uppercase font-mono">### 2. Mögliche technische Ursachen</h4>
                <div className="space-y-1.5 text-[var(--foreground)] font-sans mt-1">
                  <p><strong>#### a) Fehlerhafte Schleifen oder Endlos-Rekursionen:</strong> Ein Bug im Bot-Code (z. B. eine <code className="text-amber-300 font-mono">while</code>-Schleife ohne Abbruchbedingung) könnte dazu führen, dass der Bot kontinuierlich API-Aufrufe an Telegram sendet. Besonders kritisch: Wenn der Bot auf eingehende Updates reagiert und dabei selbst neue Updates generiert (z. B. durch automatische Antworten), kann eine Feedback-Schleife entstehen.</p>
                  <p><strong>#### b) Cron-Job-Überlastung:</strong> Der Supervisor-Log erwähnt <code className="text-cyan-300 font-mono">cron scheduler</code>. Falls ein Cron-Job (z. B. alle 1-2 Minuten) den Bot dazu veranlasst, Nachrichten an Gruppen/Kanäle zu senden oder Daten abzurufen, summiert sich dies schnell auf das Token-Limit.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="p-3 sm:p-4 border-t border-slate-800 bg-[#0b1120] space-y-2 shrink-0">
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
          <div className="flex items-center gap-2">
            <button data-legacy-click="clearAdhocSecurityChat()" className="hover:text-slate-200 transition flex items-center gap-1 cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3 h-3" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="ui.adhoc_chat.new_chat">Neuer Chat</span>
            </button>
            <span className="text-slate-600">|</span>
            <button data-legacy-click="exportAdhocSecurityChatMarkdown()" className="hover:text-slate-200 transition flex items-center gap-1 cursor-pointer">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3 h-3" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> <span data-i18n="ui.adhoc_chat.export_markdown">Markdown Export</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
            <span data-i18n="ui.adhoc_chat.live_status">OpenRouter Live</span>
          </div>
        </div>
        <form data-legacy-submit="submitAdhocSecurityChatMessage(event)" className="flex items-center gap-2">
          <input type="text" id="adhoc-security-chat-input" data-i18n-placeholder="ui.adhoc_chat.input_placeholder" placeholder="Nachricht an Dr. Hendrik Sasse..." className="flex-1 bg-slate-900 border border-[var(--border)] rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono transition" />
          <button type="submit" className="p-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-[var(--foreground)] transition cursor-pointer shadow-md">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-4 h-4" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
          </button>
        </form>
      </div>
    </div>
  </div>
    </>
  );
}
