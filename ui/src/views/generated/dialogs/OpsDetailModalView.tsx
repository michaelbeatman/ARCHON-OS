// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function OpsDetailModalView() {
  return (
    <>
<div id="ops-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center archon-modal-layer" aria-hidden="true" aria-labelledby="ops-detail-title">
    <div className="absolute inset-0 archon-modal-shade" data-legacy-click="closeTaskDetailModal()"></div>
    <div id="ops-detail-card" className="relative w-[760px] max-w-[95vw] max-h-[90vh] bg-[var(--card)] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[var(--border)] z-10 text-[var(--foreground)] font-sans os-modal transition-transform duration-150">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-3 min-w-0">
          <button id="btn-ops-detail-back-parent" type="button" data-legacy-click="closeTaskDetailModal()" className="hidden px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--background)] text-[11px] font-mono font-bold text-[var(--foreground)] transition cursor-pointer shrink-0 flex items-center gap-1">
            <span aria-hidden="true">←</span> <span data-i18n="ui.task_detail.back_to_parent">Parent-Task</span>
          </button>
          <span id="ops-detail-badge-id" className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">t-000000</span>
          <span id="ops-detail-badge-date" className="px-2 py-0.5 rounded text-[10.5px] font-mono text-[var(--muted-foreground)] bg-[var(--background)] border border-[var(--border)] hidden"></span>
          <h2 data-i18n="ui.task_detail.title" id="ops-detail-title" className="text-base font-bold text-[var(--foreground)] tracking-tight line-clamp-1">Task Details</h2>
        </div>
        <button data-legacy-click="closeTaskDetailModal()" className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="overflow-y-auto flex-1 p-6 space-y-6">
        <div id="ops-detail-archived-banner" className="hidden p-3 rounded-xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-mono">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-lock w-4 h-4 shrink-0" data-lucide-rendered="lock"><rect width={18} height={11} x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <span data-i18n="ui.task_detail.archived_readonly">Archiviert (schreibgeschützt) — Das Original bleibt unverändert.</span>
          </div>
          <button type="button" data-legacy-click="cloneArchivedKanbanTask(currentOpsDetailTaskId)" className="px-3 py-1.5 rounded-lg bg-[#d42a2b] hover:opacity-90 text-white font-mono text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy-plus w-3.5 h-3.5" data-lucide-rendered="copy-plus"><line x1="15" x2="15" y1="12" y2="18" /><line x1="12" x2="18" y1="15" y2="15" /><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
            <span data-i18n="ui.task_detail.clone_to_todo">Kopie nach To-Do anlegen</span>
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs">
          <div>
            <span data-i18n="ui.task_detail.label_status" className="text-[10px] uppercase font-mono text-[var(--muted-foreground)] block mb-1">Status</span>
            <select id="ops-detail-status-select" data-legacy-change="updateCurrentTaskStatus(this.value)" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs font-mono font-bold text-[var(--foreground)] focus:outline-none">
              <option data-i18n="ui.board.triage" value="triage">Triage</option>
              <option data-i18n="ui.board.todo" value="todo">To-Do</option>
              <option data-i18n="ui.task_detail.status_ready" value="ready">Ready</option>
              <option data-i18n="ui.board.in_progress" value="in_progress">In Bearbeitung</option>
              <option data-i18n="ui.board.review" value="review">Review &amp; QA</option>
              <option data-i18n="ui.board.blocked" value="blocked">Blockiert</option>
              <option data-i18n="ui.board.done" value="done">Abgeschlossen</option>
              <option data-i18n="ui.task_detail.archived_status" value="archived">Archiviert</option>
            </select>
          </div>
          <div>
            <span data-i18n="ui.task_detail.label_assignee" className="text-[10px] uppercase font-mono text-muted-custom block mb-1">Verantwortlicher Agent</span>
            <div id="ops-detail-assignee-box" className="flex items-center gap-2 mt-0.5">
              <img id="ops-detail-assignee-avatar" src="/static/avatars/avatar_001.jpg" className="w-6 h-6 rounded-full object-cover border border-[var(--border)] shrink-0" />
              <span id="ops-detail-assignee-name" className="hidden font-medium text-xs truncate">Nicht zugewiesen</span>
              <select id="ops-detail-assignee-select" data-legacy-change="assignCurrentDetailTask(this.value)" className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--card)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer"></select>
            </div>
          </div>
          <div>
            <span data-i18n="ui.task_detail.label_model" className="text-[10px] uppercase font-mono text-muted-custom block mb-1">Modell / Route</span>
            <span id="ops-detail-model-tag" className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 dark:bg-slate-800 text-muted-custom border border-[var(--border)] block truncate mt-0.5">Auto</span>
          </div>
        </div>
        <div id="ops-detail-quick-actions" className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-xs font-mono">
          <div className="flex items-center gap-1.5 text-muted-custom">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-amber-500" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg>
            <span data-i18n="ui.task_detail.quick_actions" className="font-bold uppercase text-[10px]">Schnellaktionen:</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" id="btn-ops-detail-start" data-legacy-click="startCurrentDetailTask()" className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold shadow-xs transition cursor-pointer flex items-center gap-1">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-play w-3 h-3" data-lucide-rendered="play"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></svg> <span data-i18n="ui.task_detail.start_now">Jetzt starten</span>
            </button>
            <button type="button" data-legacy-click="opsQuickAction('retry')" className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 hover:bg-amber-500/20 text-[10.5px] font-bold transition cursor-pointer flex items-center gap-1">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-cw w-3 h-3" data-lucide-rendered="rotate-cw"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg> <span data-i18n="ui.task_detail.retry">Wiederholen</span>
            </button>
            <button type="button" data-legacy-click="opsQuickAction('request_changes')" className="px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-500/20 text-[10.5px] font-bold transition cursor-pointer flex items-center gap-1">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-corner-up-left w-3 h-3" data-lucide-rendered="corner-up-left"><path d="M20 20v-7a4 4 0 0 0-4-4H4" /><path d="M9 14 4 9l5-5" /></svg> <span data-i18n="ui.task_detail.request_changes">Nachbesserung</span>
            </button>
            <button type="button" data-legacy-click="opsQuickAction('archive')" className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400 hover:bg-rose-500/20 text-[10.5px] font-bold transition cursor-pointer flex items-center gap-1">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-archive w-3 h-3" data-lucide-rendered="archive"><rect width={20} height={5} x="2" y="3" rx="1" /><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /><path d="M10 12h4" /></svg> <span data-i18n="ui.task_detail.archive">Archivieren</span>
            </button>
          </div>
        </div>
        <div>
          <h4 data-i18n="ui.task_detail.section_task" className="text-xs font-mono uppercase font-bold text-muted-custom mb-2">Aufgabenstellung &amp; Ziel</h4>
          <div id="ops-detail-body" data-archon-linkify="" className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs leading-relaxed whitespace-pre-wrap font-sans text-primary-custom">
            Keine Beschreibung hinterlegt.
          </div>
          <div id="ops-detail-result-section" className="hidden">
            <div className="mt-3 flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <span data-i18n="ui.task_detail.section_result" id="ops-detail-result-label">📄 Ergebnis / Deliverable</span>
            </div>
            <div id="ops-detail-result-text" data-archon-linkify="" className="mt-1.5 max-h-52 overflow-y-auto p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-xs leading-relaxed whitespace-pre-wrap font-sans text-primary-custom"></div>
            <div id="ops-detail-result-path" className="hidden mt-1 text-[10.5px] font-mono text-muted-custom break-all"></div>
          <div id="ops-detail-decision-section" className="hidden">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span data-i18n="ui.task_detail.section_decision" className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#d42a2b]">🔐 Entscheidung</span>
              <span id="ops-detail-decision-status" className="px-2 py-0.5 rounded text-[10.5px] font-mono font-bold bg-[var(--card)] text-muted-custom border border-[var(--border)]"></span>
            </div>
            <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
              <div id="ops-detail-decision-meta" className="text-[10.5px] font-mono text-muted-custom mb-2"></div>
              <div id="ops-detail-decision-kurz" data-archon-linkify="" className="text-xs leading-relaxed whitespace-pre-wrap text-primary-custom mb-2.5 max-h-40 overflow-y-auto"></div>
              <div className="flex flex-wrap gap-2">
                <button data-i18n="ui.task_detail.decision_read" id="ops-detail-decision-read" type="button" className="px-2.5 py-1 rounded-lg border border-[#d42a2b]/50 bg-[#d42a2b]/10 text-[#d42a2b] hover:bg-[#d42a2b]/20 text-[10.5px] font-mono font-bold transition cursor-pointer">📄 Bericht lesen</button>
                <button data-i18n="ui.task_detail.decision_approve" id="ops-detail-decision-approve" type="button" className="px-2.5 py-1 rounded-lg border border-emerald-600/50 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600/20 text-[10.5px] font-mono font-bold transition cursor-pointer">✅ Freigeben</button>
                <button data-i18n="ui.task_detail.decision_reject" id="ops-detail-decision-reject" type="button" className="px-2.5 py-1 rounded-lg border border-rose-600/50 bg-rose-600/10 text-rose-700 dark:text-rose-400 hover:bg-rose-600/20 text-[10.5px] font-mono font-bold transition cursor-pointer">❌ Ablehnen</button>
              </div>
              <div id="ops-detail-decision-reader" className="hidden mt-2.5 h-80 w-full overflow-hidden rounded-lg border border-[var(--border)] bg-white"></div>
            </div>
          </div>
          <div id="ops-detail-project-section" className="hidden">
            <div className="mt-3 flex items-center justify-between">
              <span data-i18n="ui.task_detail.section_project" id="ops-detail-project-label" className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#d42a2b]">📁 Projekt (Obsidian)</span>
              <div className="flex items-center gap-1.5">
                <button data-i18n="ui.task_detail.project_app" id="ops-detail-project-app" type="button" className="px-2.5 py-1 rounded-lg border border-purple-500/50 bg-purple-500/10 text-purple-700 dark:text-purple-400 hover:bg-purple-500/20 text-[10.5px] font-mono font-bold transition cursor-pointer">💜 In Obsidian-App öffnen</button>
                <button data-i18n="ui.task_detail.project_list" id="ops-detail-project-list" type="button" className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[#d42a2b] text-[10.5px] font-mono font-semibold transition cursor-pointer">Dateien laden</button>
                <button data-i18n="ui.task_detail.project_open" id="ops-detail-project-open" type="button" className="px-2.5 py-1 rounded-lg border border-[#d42a2b]/50 bg-[#d42a2b]/10 text-[#d42a2b] hover:bg-[#d42a2b]/20 text-[10.5px] font-mono font-bold transition cursor-pointer">📁 Hauptdokument öffnen</button>
              </div>
            </div>
            <div id="ops-detail-project-files" className="hidden mt-1.5 max-h-40 overflow-y-auto p-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[11.5px] font-mono space-y-0.5"></div>
            <div id="ops-detail-project-viewer" className="hidden mt-1.5 max-h-64 overflow-auto p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[11.5px] leading-relaxed whitespace-pre-wrap font-mono text-primary-custom"></div>
          </div>
          </div>
        </div>
        <div id="ops-detail-quality-gate" className="hidden p-3.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-500/15 flex items-center justify-center text-indigo-500 font-bold">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-4 h-4" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <div>
                <h4 data-i18n="ui.task_detail.quality_gate" className="text-xs font-mono uppercase font-bold text-[var(--foreground)]">4-Augen Qualitäts-Gate</h4>
                <p data-i18n="ui.task_detail.quality_gate_hint" className="text-[10.5px] text-[var(--muted-foreground)]">Unabhängiges Peer-Review vor dem Verschieben auf „Done“</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" id="btn-ops-trigger-review" data-legacy-click="triggerTaskQualityReview()" className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold shadow-xs transition cursor-pointer flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search-check w-3.5 h-3.5" data-lucide-rendered="search-check"><path d="m8 11 2 2 4-4" /><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg> <span data-i18n="ui.task_detail.review_start">Review starten</span>
              </button>
              <button type="button" id="btn-ops-human-approve" data-legacy-click="humanOverrideQualityReview('approved')" className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-bold transition cursor-pointer flex items-center gap-1" data-i18n-title="ui.task_detail.human_approve_title" title="Manuelle Freigabe ohne KI-Review">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="ui.task_detail.human_approve">Freigeben</span>
              </button>
              <button type="button" id="btn-ops-human-reject" data-legacy-click="humanOverrideQualityReview('changes_requested')" className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-[11px] font-bold transition cursor-pointer flex items-center gap-1" data-i18n-title="ui.task_detail.human_reject_title" title="Manuell ablehnen — Nachbesserung anfordern, ohne KI-Review">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-3.5 h-3.5" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg> <span data-i18n="ui.task_detail.human_reject">Ablehnen</span>
              </button>
            </div>
          </div>
          <div id="ops-quality-review-result-box" className="hidden p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs space-y-2">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <div className="flex items-center gap-2">
                <span id="ops-qr-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold">Status</span>
                <span id="ops-qr-score" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-500/10 text-slate-400">Score: 85%</span>
              </div>
              <span id="ops-qr-reviewer" className="text-[10px] font-mono text-[var(--muted-foreground)]">Geprüft von Katharina Völk</span>
            </div>
            <p id="ops-qr-summary" className="text-xs text-[var(--foreground)] font-medium leading-relaxed"></p>
            <div id="ops-qr-critique-section" className="hidden space-y-1">
              <span data-i18n="ui.task_detail.critique_label" className="text-[10px] uppercase font-mono font-bold text-amber-500 block">Kritikpunkte / Nachbesserung:</span>
              <ul id="ops-qr-critique-list" className="list-disc list-inside text-[11px] text-amber-600 dark:text-amber-400 space-y-0.5 pl-1"></ul>
            </div>
            <div id="ops-qr-steps-section" className="hidden space-y-1">
              <span data-i18n="ui.task_detail.next_steps_label" className="text-[10px] uppercase font-mono font-bold text-emerald-500 block">Nächste Schritte:</span>
              <ul id="ops-qr-steps-list" className="list-disc list-inside text-[11px] text-emerald-600 dark:text-emerald-400 space-y-0.5 pl-1"></ul>
            </div>
          </div>
        </div>
        <div id="ops-detail-feedback-section" className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <span data-i18n="ui.task_detail.feedback_loop">⭐ Human-Feedback-Loop</span>
            </span>
            <div id="ops-detail-feedback-status" className="text-[10.5px] font-mono text-[var(--muted-foreground)]">Noch nicht bewertet</div>
          </div>
          <div className="flex items-center gap-2">
            <button id="ops-feedback-thumbs-up" type="button" data-legacy-click="submitOpsTaskFeedback(1)" className="flex-1 py-1.5 px-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer">
              <span data-i18n="ui.task_detail.feedback_up">👍 Gut (Akzeptiert)</span>
            </button>
            <button id="ops-feedback-thumbs-down" type="button" data-legacy-click="submitOpsTaskFeedback(-1)" className="flex-1 py-1.5 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-mono text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer">
              <span data-i18n="ui.task_detail.feedback_down">👎 Mangelhaft (Regressionstest)</span>
            </button>
          </div>
          <div id="ops-feedback-comment-box" className="space-y-1.5">
            <input id="ops-feedback-comment-input" type="text" data-i18n-placeholder="ui.task_detail.feedback_comment_placeholder" placeholder="Korrekturhinweis oder Kritikpunkt eingeben (optional)..." className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none focus:border-amber-500" />
            <input id="ops-feedback-correction-input" type="text" data-i18n-placeholder="ui.task_detail.feedback_correction_placeholder" placeholder="Erwartetes Wunschergebnis (Gold-Standard)..." className="w-full px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none focus:border-amber-500" />
          </div>
        </div>
        <div className="space-y-2.5">
          <h4 data-i18n="ui.task_detail.section_due_tags" className="text-xs font-mono uppercase font-bold text-muted-custom">Fälligkeit &amp; Tags</h4>
          <div className="flex items-center gap-2 flex-wrap">
            <input type="date" id="ops-detail-due" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500" data-i18n-title="ui.task_detail.due_title" title="Fälligkeitsdatum" />
            <input type="text" id="ops-detail-tags" data-i18n-placeholder="ui.task_detail.tags_placeholder" placeholder="Tags, mit Komma getrennt" className="flex-1 min-w-[160px] h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-primary-custom focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            <button id="ops-detail-meta-save-btn" data-i18n="ui.task_detail.save" data-legacy-click="saveOpsDetailMeta()" className="h-8 px-3 rounded-lg bg-[var(--primary)] hover:opacity-90 text-[var(--primary-foreground)] text-xs font-bold cursor-pointer transition shadow-xs">Speichern</button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            <select id="ops-detail-soul-mode" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-primary-custom focus:outline-none" data-i18n-title="view.master_chat.title_soul" title="SOUL.md Experten-Tiefe umschalten (Standard ~3k | Pro ~6.8k inkl. Skill-Blaupausen | Full-SOUL ~17k)">
              <option data-i18n="view.master_chat.soul_compact" value="compact">Standard (~3k)</option>
              <option data-i18n="view.master_chat.soul_pro" value="pro">Pro (~6.8k)</option>
              <option data-i18n="view.master_chat.soul_full" value="full">Full-SOUL</option>
            </select>
            <select id="ops-detail-reasoning" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-primary-custom focus:outline-none" data-i18n-title="ui.tasks.field_reasoning" title="Reasoning-Grad">
              <option data-i18n="ui.tasks.reasoning_auto" value="">Auto (Agenten-Standard)</option>
              <option data-i18n="ui.tasks.reasoning_off" value="off">Aus (0 Tok)</option>
              <option data-i18n="ui.tasks.reasoning_minimal" value="minimal">Minimal (~1k Tok)</option>
              <option data-i18n="ui.tasks.reasoning_low" value="low">Niedrig (~2k Tok)</option>
              <option data-i18n="ui.tasks.reasoning_medium" value="medium">Mittel (~4k Tok)</option>
              <option data-i18n="ui.tasks.reasoning_high" value="high">Hoch (~8k Tok)</option>
              <option data-i18n="ui.tasks.reasoning_max" value="max">Maximal (~16k Tok)</option>
            </select>
            <select id="ops-detail-tool-preset" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-primary-custom focus:outline-none" data-i18n-title="ui.tasks.field_tool_preset" title="Tool-Profil (Preset)">
              <option data-i18n="ui.tasks.preset_standard" value="standard">Standard (Profil)</option>
              <option data-i18n="ui.tasks.preset_research" value="research">Nur Recherche &amp; Web</option>
              <option data-i18n="ui.tasks.preset_code" value="code">Code &amp; Terminal</option>
              <option data-i18n="ui.tasks.preset_erp" value="erp">ERP &amp; Finanzen</option>
              <option data-i18n="ui.tasks.preset_readonly" value="readonly">Nur Lesen (Read-Only)</option>
            </select>
            <input type="number" id="ops-detail-token-budget" min="0" step="1000" data-i18n-placeholder="ui.tasks.ph_tokens" placeholder="Max Tok" className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-primary-custom focus:outline-none" />
            <label className="h-8 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-primary-custom flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" id="ops-detail-require-hitl" className="rounded text-amber-600 cursor-pointer" />
              <span data-i18n="ui.tasks.hitl_short" className="truncate">HITL-Gate</span>
            </label>
          </div>
        </div>
        <div id="ops-detail-subtasks-section" className="hidden">
          <h4 className="text-xs font-mono uppercase font-bold text-muted-custom mb-2 flex items-center justify-between">
            <span data-i18n="ui.task_detail.section_subtasks">Unteraufgaben (Subtasks)</span>
            <span id="ops-detail-subtasks-count" className="text-[10px] font-mono">0</span>
          </h4>
          <div id="ops-detail-subtasks-list" className="space-y-1.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]"></div>
        </div>
        <div>
          <h4 data-i18n="ui.task_detail.section_events" className="text-xs font-mono uppercase font-bold text-muted-custom mb-2">Ereignisprotokoll (Events)</h4>
          <div id="ops-detail-events-list" className="space-y-1.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] max-h-36 overflow-y-auto text-[11px] font-mono">
            <span className="text-muted-custom">Keine Events aufgezeichnet.</span>
          </div>
        </div>
        <div>
          <h4 data-i18n="ui.task_detail.section_comments" className="text-xs font-mono uppercase font-bold text-muted-custom mb-2">Interne Kommunikation &amp; Kommentare</h4>
          <div id="ops-detail-comments-list" className="space-y-2 mb-3 max-h-48 overflow-y-auto"></div>
          <div className="flex gap-2">
            <input type="text" id="ops-detail-new-comment-input" data-i18n-placeholder="ui.task_detail.comment_placeholder" placeholder="Nachricht oder Anweisung an den Agenten verfassen..." className="flex-1 px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-primary-custom focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans" data-legacy-keydown="if(event.key==='Enter') submitTaskDetailComment()" />
            <button data-legacy-click="submitTaskDetailComment()" className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition cursor-pointer flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
              <span data-i18n="ui.agent.send">Senden</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
