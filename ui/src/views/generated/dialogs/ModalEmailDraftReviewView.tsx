// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ModalEmailDraftReviewView() {
  return (
    <>
<div id="modal-email-draft-review" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-3 sm:p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-email-draft-review-heading-tx58n">
    <div className="w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-2.5 truncate">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
          <span data-i18n="view.inbox.draft_badge" id="modal-draft-badge" className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-[var(--background)] border border-[var(--border)] text-amber-500">DRAFT</span>
          <h3 data-i18n="view.inbox.draft_title" className="text-xs sm:text-sm font-bold font-mono uppercase text-[var(--foreground)] truncate" id="modal-email-draft-review-heading-tx58n">E-Mail Entwurf prüfen &amp; freigeben</h3>
        </div>
        <button data-legacy-click="closeDraftReviewModal()" className="p-1 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--card)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="px-5 py-2.5 border-b border-[var(--border)] bg-[var(--secondary)]/40 text-[11px] font-mono flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span><strong data-i18n="view.inbox.agent_label">Agent:</strong> <span id="modal-draft-agent" className="text-[var(--foreground)]"></span></span>
          <span><strong data-i18n="view.inbox.created_label">Erstellt:</strong> <span id="modal-draft-created" className="text-[var(--muted-foreground)]"></span></span>
          <span id="modal-draft-task-wrap" className="hidden"><strong data-i18n="view.inbox.task_label">Task:</strong> <span id="modal-draft-task" className="text-sky-500"></span></span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px]">
          <span data-i18n="view.inbox.gobd_hash_label" className="text-[var(--muted-foreground)]">GoBD-Hash:</span>
          <code id="modal-draft-hash" className="px-1.5 py-0.5 rounded bg-[var(--card)] border border-[var(--border)] font-mono text-[9.5px] text-emerald-600 dark:text-emerald-400 select-all" data-i18n-title="view.inbox.hash_title" title="Kryptografischer Hash-Prüfpfad"></code>
        </div>
      </div>
      <div className="px-5 py-4 overflow-y-auto flex-1 space-y-3.5 custom-scrollbar bg-[var(--card)] text-xs">
        <input type="hidden" id="modal-draft-id-hidden" value="" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label data-i18n="view.inbox.field_recipient" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Empfänger (An:)</label>
            <input type="email" id="modal-draft-recipient" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none" />
          </div>
          <div>
            <label data-i18n="view.inbox.field_sender" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Absender</label>
            <input type="text" id="modal-draft-sender" readOnly className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 text-[var(--muted-foreground)] font-mono text-xs cursor-not-allowed" />
          </div>
        </div>
        <div>
          <label data-i18n="view.inbox.field_subject" className="block text-[11px] font-mono font-bold text-[var(--muted-foreground)] mb-1">Betreff</label>
          <input type="text" id="modal-draft-subject" className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs font-semibold focus:ring-1 focus:ring-amber-500 focus:outline-none" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label data-i18n="view.inbox.field_body" className="text-[11px] font-mono font-bold text-[var(--muted-foreground)]">E-Mail Text (Direkt editierbar)</label>
            <span data-i18n="view.inbox.edit_notice" className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">✓ Manuelle Bearbeitung wird GoBD-protokolliert</span>
          </div>
          <textarea id="modal-draft-body" rows={10} className="w-full p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs leading-relaxed focus:ring-1 focus:ring-amber-500 focus:outline-none custom-scrollbar select-text"></textarea>
        </div>
        <div id="modal-draft-regen-box" className="hidden p-3 rounded-xl border border-purple-500/30 bg-purple-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-purple-600 dark:text-purple-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
              <span data-i18n="view.inbox.regen_label">Instruktionen an Agenten zur Neu-Generierung</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftRegenBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <p data-i18n="view.inbox.regen_hint" className="text-[11px] font-mono text-[var(--muted-foreground)]">Beschreibe, was geändert oder ergänzt werden soll (z.B. "Tonalität sachlicher fassen, Frist auf 14 Tage verkürzen"):</p>
          <div className="flex gap-2">
            <input type="text" id="modal-draft-regen-prompt" data-i18n-placeholder="view.inbox.ph_regen" placeholder="Feedback an den Agenten..." className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:outline-none" />
            <button data-i18n="view.inbox.regenerate" type="button" data-legacy-click="submitDraftRegenerate()" className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-mono font-bold text-xs shadow-xs cursor-pointer">Neu generieren</button>
          </div>
        </div>
        <div id="modal-draft-reject-box" className="hidden p-3 rounded-xl border border-red-500/30 bg-red-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-red-600 dark:text-red-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-triangle w-3.5 h-3.5" data-lucide-rendered="alert-triangle"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
              <span data-i18n="view.inbox.discard_section">Entwurf verwerfen (Audit-Grund angeben)</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftRejectBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <div className="flex gap-2">
            <input type="text" id="modal-draft-reject-reason" data-i18n-placeholder="view.inbox.ph_discard_reason" placeholder="Grund für die Ablehnung (z.B. Veraltet, Falscher Empfänger)..." className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs focus:outline-none" />
            <button data-i18n="view.inbox.discard_confirm" type="button" data-legacy-click="submitDraftReject()" className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-mono font-bold text-xs shadow-xs cursor-pointer">Unwiderruflich verwerfen</button>
          </div>
        </div>
        <div id="modal-draft-snooze-box" className="hidden p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
            <span className="flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-3.5 h-3.5" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
              <span data-i18n="view.inbox.snooze_section">Zurückstellen (Snooze)</span>
            </span>
            <button type="button" data-legacy-click="toggleDraftSnoozeBox(false)" className="text-xs hover:opacity-80">✕</button>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
            <button data-i18n="view.inbox.snooze_1h" type="button" data-legacy-click="submitDraftSnooze(1)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+1 Stunde</button>
            <button data-i18n="view.inbox.snooze_4h" type="button" data-legacy-click="submitDraftSnooze(4)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+4 Stunden</button>
            <button data-i18n="view.inbox.snooze_24h" type="button" data-legacy-click="submitDraftSnooze(24)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+24 Stunden (Morgen)</button>
            <button data-i18n="view.inbox.snooze_3d" type="button" data-legacy-click="submitDraftSnooze(72)" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-semibold cursor-pointer shadow-2xs">+3 Tage</button>
          </div>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between px-5 py-3 border-t border-[var(--border)] bg-[var(--secondary)]/50 gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button type="button" data-legacy-click="toggleDraftRejectBox()" className="px-2.5 py-1.5 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.discard_title" title="5. Entwurf abbrechen oder löschen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            <span data-i18n="view.inbox.discard">Verwerfen</span>
          </button>
          <button type="button" data-legacy-click="toggleDraftSnoozeBox()" className="px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.snooze_title" title="3. Später erinnern">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-clock w-3.5 h-3.5" data-lucide-rendered="clock"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
            <span data-i18n="view.inbox.snooze">Später erinnern</span>
          </button>
          <button type="button" data-legacy-click="toggleDraftRegenBox()" className="px-2.5 py-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 text-xs font-mono font-medium flex items-center gap-1 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.regenerate_title" title="4. Durch KI überarbeiten lassen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
            <span data-i18n="view.inbox.regenerate">Neu generieren</span>
          </button>
        </div>
        <div className="flex items-center gap-2 justify-end">
          <button type="button" data-legacy-click="submitDraftSaveEdits()" className="px-3 py-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-600 dark:text-blue-400 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition shadow-2xs" data-i18n-title="view.inbox.save_title" title="2. Text &amp; Empfänger speichern">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
            <span data-i18n="view.inbox.save">Speichern</span>
          </button>
          <button type="button" data-legacy-click="submitDraftApproveAndSend()" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition shadow-md" data-i18n-title="view.inbox.approve_title" title="1. Freigeben &amp; E-Mail absenden">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
            <span data-i18n="view.inbox.approve_send">Freigeben &amp; Senden</span>
          </button>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
