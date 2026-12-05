// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ContextHelpModalView() {
  return (
    <>
<div id="context-help-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" data-legacy-click="if(event.target === this) closeContextHelp()" aria-hidden="true" aria-labelledby="help-modal-title">
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden" data-legacy-click="event.stopPropagation()">
      <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between bg-[var(--background)]/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-500 flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </div>
          <div>
            <h3 id="help-modal-title" className="font-mono font-bold text-sm text-[var(--foreground)] tracking-wide" data-i18n="ui.help_modal.title">Bereichshilfe</h3>
            <p id="help-modal-subtitle" className="text-[11px] font-mono text-[var(--muted-foreground)]" data-i18n="ui.help_modal.subtitle">System-Assistent &amp; Kurzanleitung</p>
          </div>
        </div>
        <button data-legacy-click="closeContextHelp()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] p-1.5 rounded-lg hover:bg-[var(--secondary)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="p-5 overflow-y-auto space-y-4 custom-scrollbar text-xs">
        <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5">
          <span className="text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]" data-i18n="ui.help_modal.purpose_label">Funktion &amp; Nutzen</span>
          <p id="help-modal-purpose" className="text-xs text-[var(--foreground)] leading-relaxed">
            Wird geladen...
          </p>
        </div>
        <div className="space-y-1.5">
          <span className="text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]" data-i18n="ui.help_modal.actions_label">Zentrale Aktionen in dieser Ansicht</span>
          <div id="help-modal-actions" className="space-y-1.5">
          </div>
        </div>
        <div className="border border-[var(--border)] rounded-xl p-3.5 bg-[var(--background)] space-y-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bot w-4 h-4 text-emerald-500" data-lucide-rendered="bot"><path d="M12 8V4H8" /><rect width={16} height={12} x="4" y="8" rx="2" /><path d="M2 14h2" /><path d="M20 14h2" /><path d="M15 13v2" /><path d="M9 13v2" /></svg>
              <span className="font-bold text-xs uppercase font-mono text-[var(--foreground)]" data-i18n="ui.help_modal.ask_label">Frage an den System-Assistenten</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-medium" data-i18n="ui.help_modal.status_ready">Bereit</span>
          </div>
          <button type="button" id="help-modal-starter-btn" data-legacy-click="applyHelpStarterPrompt()" className="w-full text-left p-2.5 rounded-lg border border-dashed border-[var(--border)] hover:border-emerald-500/40 bg-[var(--card)] hover:bg-[var(--secondary)]/60 text-[11px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer flex items-center gap-2 group">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-emerald-500 shrink-0" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
            <span id="help-modal-starter-text" className="truncate">Empfohlene Frage laden...</span>
          </button>
          <div className="flex gap-2">
            <input type="text" id="help-chat-input" placeholder="Frage zu dieser Ansicht oder den Optionen stellen..." data-i18n-placeholder="ui.help_modal.input_placeholder" className="flex-1 bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" data-legacy-keydown="if(event.key === 'Enter') submitContextHelpQuestion()" />
            <button type="button" id="help-chat-submit-btn" data-legacy-click="submitContextHelpQuestion()" className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-2xs hover:opacity-90">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
              <span data-i18n="ui.help_modal.submit">Fragen</span>
            </button>
          </div>
          <div id="help-chat-response" className="hidden p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] leading-relaxed whitespace-pre-wrap font-sans"></div>
        </div>
      </div>
      <div className="px-5 py-3 border-t border-[var(--border)] flex justify-end bg-[var(--background)]/60">
        <button data-legacy-click="closeContextHelp()" className="bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 py-1.5 px-4 rounded-lg text-xs hover:opacity-90 transition font-semibold cursor-pointer shadow-2xs" data-i18n="ui.help_modal.understood">Verstanden</button>
      </div>
    </div>
  </div>
    </>
  );
}
