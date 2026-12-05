// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function OpsNewTaskModalView() {
  return (
    <>
<div id="ops-new-task-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer" aria-hidden="true" aria-labelledby="ops-new-task-modal-heading-td1v9">
    <div className="absolute inset-0 archon-modal-shade" data-legacy-click="closeNewTaskModal()"></div>
    <div id="ops-new-task-modal-card" className="relative bg-[var(--card)] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[var(--border)] z-10 text-[var(--foreground)] font-sans os-modal archon-modal-size-2xl">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#d42a2b] text-white flex items-center justify-center shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus-circle w-5 h-5" data-lucide-rendered="plus-circle"><circle cx="12" cy="12" r="10" /><path d="M8 12h8" /><path d="M12 8v8" /></svg>
          </div>
          <div>
            <h2 data-i18n="ui.tasks.create_title" className="text-base font-bold text-[var(--foreground)] tracking-tight font-mono" id="ops-new-task-modal-heading-td1v9">Neue autonome Aufgabe</h2>
            <p data-i18n="ui.tasks.create_subtitle" className="text-xs text-[var(--muted-foreground)] font-mono">Hermes Kanban &amp; OmniRoute Orchestrierung</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" data-legacy-click="openContextHelp('new_task')" className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted-foreground)] hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer" data-i18n-title="ui.tasks.context_help" title="Kontext-Hilfe öffnen" aria-label="Kontext-Hilfe öffnen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <button data-legacy-click="closeNewTaskModal()" className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" data-i18n-title="ui.common.close" title="Schließen" aria-label="Schließen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <form id="ops-new-task-form" data-legacy-submit="submitNewTask(event)" className="overflow-y-auto flex-1 p-6 space-y-4 custom-scrollbar">
        <div>
          <label data-i18n="ui.tasks.field_title" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1.5">Titel der Aufgabe *</label>
          <input type="text" id="ops-task-title" required data-i18n-placeholder="ui.tasks.field_title_placeholder" placeholder="z. B. Konkurrenzanalyse M&amp;A für Q4 erstellen" className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans shadow-2xs" />
        </div>
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
            <label data-i18n="ui.tasks.field_description" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)]">Beschreibung / Prompt / Ziel</label>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" id="ops-task-trust-btn" data-legacy-click="toggleOpsTaskTrust()" className="px-2 py-1 rounded-lg border border-zinc-500/20 bg-zinc-500/10 text-zinc-500 dark:text-zinc-300 font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer select-none hover:border-zinc-400 shadow-2xs" data-i18n-title="view.master_chat.title_trust" title="Dual-LLM Quarantäne aktiv: Unprivilegiertes Modell isoliert externe Eingaben vor der Werkzeugausführung. Klick aktiviert Trusted-Modus [T].">
                <span id="ops-task-trust-dot" className="w-1.5 h-1.5 rounded-full bg-zinc-400"></span>
                <span>T</span>
              </button>
              <input type="hidden" id="ops-task-soul-mode" value="compact" />
              <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-[10px] font-mono select-none shadow-2xs gap-0.5" data-i18n-title="view.master_chat.title_soul" title="SOUL.md Experten-Tiefe umschalten (Standard ~3k | Pro ~6.8k inkl. Skill-Blaupausen | Full-SOUL ~17k)">
                <button type="button" id="ops-task-soul-btn-compact" data-legacy-click="setOpsTaskSoulMode('compact')" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3 h-3 shrink-0" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg><span data-i18n="view.master_chat.soul_compact">Standard (~3k)</span></button>
                <button type="button" id="ops-task-soul-btn-pro" data-legacy-click="setOpsTaskSoulMode('pro')" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-target w-3 h-3 shrink-0" data-lucide-rendered="target"><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></svg><span data-i18n="view.master_chat.soul_pro">Pro (~6.8k)</span></button>
                <button type="button" id="ops-task-soul-btn-full" data-legacy-click="setOpsTaskSoulMode('full')" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap"><svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-flame w-3 h-3 shrink-0" data-lucide-rendered="flame"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" /></svg><span data-i18n="view.master_chat.soul_full">Full-SOUL</span></button>
              </div>
            </div>
          </div>
          <div id="ops-task-attachment-bar" className="px-3 py-2 bg-[var(--secondary)] border border-[var(--border)] rounded-xl mb-2 flex items-center justify-between text-xs hidden">
            <div className="flex items-center gap-2 text-[var(--foreground)] font-mono text-[11px] truncate">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-3.5 h-3.5 text-black dark:text-white shrink-0" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
              <span data-i18n="ui.tasks.attachment_label" className="text-[var(--muted-foreground)] font-medium">Anhang:</span>
              <span id="ops-task-attachment-name" className="truncate font-semibold text-[var(--foreground)]">datei.txt</span>
              <span id="ops-task-attachment-size" className="text-[10px] text-[var(--muted-foreground)] font-normal"></span>
            </div>
            <button type="button" data-legacy-click="removeOpsTaskAttachment()" className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition p-1 cursor-pointer" data-i18n-title="ui.tasks.attachment_remove" title="Anhang entfernen" aria-label="Anhang entfernen">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
            </button>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-2 bg-[var(--card)] shadow-xs focus-within:border-zinc-500 transition">
            <textarea id="ops-task-body" rows={6} data-legacy-paste="handleOpsTaskInputPaste(event)" data-i18n-placeholder="ui.tasks.body_placeholder" placeholder="Detaillierte Aufgabenstellung, Kriterien oder Kontext für den Agenten..." className="w-full px-2 py-1.5 text-xs bg-transparent text-[var(--foreground)] focus:outline-none font-sans leading-relaxed custom-scrollbar resize-y"></textarea>
            <div className="mt-1.5 pt-1.5 border-t border-[var(--border)] flex items-center gap-1.5 flex-wrap">
              <input type="file" id="ops-task-file-input" data-legacy-change="handleOpsTaskFileSelected(event)" className="hidden" accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts" />
              <button type="button" id="ops-task-attach-btn" data-legacy-click="document.getElementById('ops-task-file-input').click()" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="ui.tasks.attach_title" title="Datei anhängen (PDF, TXT, CSV, MD, Bild, Code)" aria-label="Datei anhängen (PDF, TXT, CSV, MD, Bild, Code)">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-4 h-4" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
              </button>
              <button type="button" id="ops-task-mic-btn" data-legacy-click="toggleOpsTaskDictation()" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="ui.tasks.mic_title" title="Spracheingabe / Diktat starten (Mikrofon)">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-4 h-4" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg>
                <span id="ops-task-mic-label" className="sr-only" data-i18n="ui.tasks.mic_label">Diktat</span>
              </button>
              <button type="button" data-legacy-click="openSurePromptsModal('ops-task')" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-indigo-600 hover:text-white text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="ui.tasks.studio_title" title="Archon Prompt Studio (1.079 Vorlagen: Enterprise &amp; Fabric SOP)" aria-label="Archon Prompt Studio (1.079 Vorlagen: Enterprise &amp; Fabric SOP)">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-4 h-4" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
              </button>
              <button type="button" id="ops-task-optimize-btn" data-legacy-click="optimizePromptWithAI('ops-task')" className="p-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-indigo-600 hover:text-white text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="ui.tasks.optimize_title" title="KI Prompt-Optimierer (5-Felder SOP-Format)" aria-label="KI Prompt-Optimierer (5-Felder SOP-Format)">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
              </button>
            </div>
          </div>
          <div className="mt-2 px-1 flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
            <div className="flex items-center gap-2 flex-wrap">
              <span data-i18n="view.master_chat.label_provider" className="font-semibold text-[var(--foreground)] uppercase text-[10.5px]">Provider:</span>
              <select id="ops-task-provider" data-legacy-change="onOpsTaskProviderChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono text-[var(--foreground)] focus:outline-none cursor-pointer" style={{ width: '110px' }}>
                <option value="omniroute" data-i18n="view.agent_profiles.omniroute">OmniRoute</option>
                <option value="openrouter">OpenRouter</option>
                <option value="google" data-i18n="view.agent_profiles.google_ai_gemini">Google AI (Gemini)</option>
                <option value="groq" data-i18n="view.agent_profiles.groq">Groq</option>
                <option value="openai" data-i18n="view.agent_profiles.openai">OpenAI</option>
                <option value="nvidia" data-i18n="view.agent_profiles.nvidia_nim">NVIDIA NIM</option>
              </select>
              <button type="button" data-legacy-click="typeof openPriceCatalogForMasterChat === 'function' &amp;&amp; openPriceCatalogForMasterChat()" className="p-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-emerald-600 transition cursor-pointer" data-i18n-title="view.agent_profiles.title_preise_modell_katalog_oeffnen" title="Preise &amp; Modell-Katalog öffnen" aria-label="Preise &amp; Modell-Katalog öffnen">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-3.5 h-3.5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
              </button>
              <span data-i18n="view.master_chat.label_model" className="font-semibold text-[var(--foreground)] uppercase text-[10.5px]">Modell:</span>
              <select id="ops-task-model" data-legacy-change="onOpsTaskModelChange(this.value)" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono text-[var(--foreground)] focus:outline-none cursor-pointer" style={{ width: '210px' }}>
                <option data-i18n="ui.tasks.model_default" value="">OmniRoute Default (Auto)</option>
              </select>
              <span id="ops-task-model-cost" data-i18n="ui.tasks.cost_estimate_default" className="text-[11px] font-mono text-[var(--muted-foreground)] px-1.5 py-0.5 rounded bg-[var(--secondary)]/60">≈ Input: .00 | Output: .00 /1M</span>
              <button type="button" data-legacy-click="populateOpsTaskModelDropdown()" className="p-1 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer" data-i18n-title="view.operations.title_refresh" title="Aktualisieren" aria-label="Aktualisieren">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
              </button>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span data-i18n="view.master_chat.label_reasoning" className="font-semibold text-[var(--foreground)] uppercase text-[10.5px]">🧠 Reasoning:</span>
              <select id="ops-task-reasoning" className="bg-[var(--card)] border border-[var(--border)] rounded-md px-2 py-1 text-[11px] font-mono text-[var(--foreground)] focus:outline-none cursor-pointer" data-i18n-title="ui.tasks.field_reasoning" title="Reasoning-Grad">
                <option data-i18n="ui.tasks.reasoning_auto" value="">Auto (Agenten-Standard)</option>
                <option data-i18n="ui.tasks.reasoning_off" value="off">Aus (0 Tok)</option>
                <option data-i18n="ui.tasks.reasoning_minimal" value="minimal">Minimal (~1k Tok)</option>
                <option data-i18n="ui.tasks.reasoning_low" value="low">Niedrig (~2k Tok)</option>
                <option data-i18n="ui.tasks.reasoning_medium" value="medium">Mittel (~4k Tok)</option>
                <option data-i18n="ui.tasks.reasoning_high" value="high">Hoch (~8k Tok)</option>
                <option data-i18n="ui.tasks.reasoning_max" value="max">Maximal (~16k Tok)</option>
              </select>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label data-i18n="ui.tasks.field_column" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Start-Spalte</label>
            <select id="ops-task-column" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono">
              <option data-i18n="ui.board.todo" value="todo" selected>To-Do</option>
              <option data-i18n="ui.board.in_progress" value="in_progress">In Bearbeitung</option>
              <option data-i18n="ui.board.review" value="review">Review &amp; QA</option>
              <option data-i18n="ui.board.blocked" value="blocked">Blockiert</option>
              <option data-i18n="ui.board.done" value="done">Abgeschlossen</option>
              <option data-i18n="ui.task_detail.archived_status" value="archived">Archiviert</option>
            </select>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_priority" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Priorität</label>
            <select id="ops-task-priority" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono">
              <option data-i18n="ui.tasks.priority_p3" value="0">P3 - Normal (0)</option>
              <option data-i18n="ui.tasks.priority_p2" value="1">P2 - Hoch (1)</option>
              <option data-i18n="ui.tasks.priority_p1" value="2">P1 - Dringend (2)</option>
              <option data-i18n="ui.tasks.priority_p0" value="3">P0 - Kritisch (3)</option>
            </select>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_team" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Ziel-Team / Fachabteilung</label>
            <select id="ops-task-team" data-legacy-change="onOpsTaskTeamChange(this.value)" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans">
              <option data-i18n="ui.tasks.team_all" value="">(Alle Teams / Kein spezifisches Team)</option>
              <option data-i18n="ui.tasks.team_strategy" value="team_strategy">1. Geschäftsführung, Strategie &amp; M&amp;A</option>
              <option data-i18n="ui.tasks.team_tech" value="team_tech">2. Software, Cloud &amp; System-Architektur</option>
              <option data-i18n="ui.tasks.team_legal" value="team_legal">3. Recht, Verträge &amp; Governance</option>
              <option data-i18n="ui.tasks.team_realestate" value="team_realestate">4. Immobilien, Finanzierung &amp; Projektentwicklung</option>
              <option data-i18n="ui.tasks.team_growth" value="team_growth">5. Sales, Marketing &amp; Growth</option>
              <option data-i18n="ui.tasks.team_operations" value="team_operations">6. Operations, Personal &amp; Backoffice</option>
            </select>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_assignee" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Zugewiesener Agent</label>
            <select id="ops-task-assignee" data-legacy-change="onOpsTaskAssigneeChanged(this.value)" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-sans">
              <option data-i18n="ui.tasks.assignee_unassigned" value="">(Nicht zugewiesen / Auto-Dispatch an Lead)</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label data-i18n="ui.tasks.field_tool_preset" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Tool-Profil (Preset)</label>
            <select id="ops-task-tool-preset" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono">
              <option data-i18n="ui.tasks.preset_standard" value="standard">Standard (Profil)</option>
              <option data-i18n="ui.tasks.preset_research" value="research">Nur Recherche &amp; Web</option>
              <option data-i18n="ui.tasks.preset_code" value="code">Code &amp; Terminal</option>
              <option data-i18n="ui.tasks.preset_erp" value="erp">ERP &amp; Finanzen</option>
              <option data-i18n="ui.tasks.preset_readonly" value="readonly">Nur Lesen (Read-Only)</option>
            </select>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_budget" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Token- / Kosten-Cap</label>
            <div className="flex items-center gap-1.5">
              <input type="number" id="ops-task-token-budget" min="0" step="1000" data-i18n-placeholder="ui.tasks.ph_tokens" placeholder="Max Tok" className="w-1/2 px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <input type="number" id="ops-task-cost-limit" min="0" step="0.1" data-i18n-placeholder="ui.tasks.ph_usd" placeholder="Max $" className="w-1/2 px-2.5 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_schedule" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Fällig &amp; Zeitplan</label>
            <div className="flex items-center gap-1.5">
              <input type="date" id="ops-task-due" className="w-1/2 px-2 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <select id="ops-task-cron" className="w-1/2 px-2 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option data-i18n="ui.tasks.cron_once" value="">Einmalig</option>
                <option data-i18n="ui.tasks.cron_hourly" value="0 * * * *">Stündlich</option>
                <option data-i18n="ui.tasks.cron_daily" value="0 9 * * *">Täglich (09:00)</option>
                <option data-i18n="ui.tasks.cron_weekly" value="0 9 * * 1">Wöchentlich (Mo)</option>
              </select>
            </div>
          </div>
          <div>
            <label data-i18n="ui.tasks.field_depends" className="block text-xs font-mono font-bold uppercase text-[var(--muted-foreground)] mb-1">Wartet auf Task</label>
            <select id="ops-task-depends-on" className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono">
              <option data-i18n="ui.tasks.depends_none" value="">(Keine Abhängigkeit)</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 flex items-start gap-3">
            <input type="checkbox" id="ops-task-decompose" className="mt-0.5 w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 cursor-pointer shrink-0" />
            <div className="text-xs">
              <label data-i18n="ui.tasks.decompose_label" htmlFor="ops-task-decompose" className="font-bold text-[var(--foreground)] cursor-pointer">Autonome Ziel-Dekomposition durch Chairman</label>
              <p data-i18n="ui.tasks.decompose_hint" className="text-[var(--muted-foreground)] text-[11px] mt-0.5">Hermes zerlegt das Ziel selbstständig in Subtasks und weist diese den Fachbereichen zu.</p>
            </div>
          </div>
          <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 flex items-start gap-3">
            <input type="checkbox" id="ops-task-require-hitl" className="mt-0.5 w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-slate-300 cursor-pointer shrink-0" />
            <div className="text-xs">
              <label data-i18n="ui.tasks.hitl_label" htmlFor="ops-task-require-hitl" className="font-bold text-[var(--foreground)] cursor-pointer">HITL-Freigabe-Gate erzwingen</label>
              <p data-i18n="ui.tasks.hitl_hint" className="text-[var(--muted-foreground)] text-[11px] mt-0.5">Aufgabe stoppt vor Ausführung / Abschluss und wartet auf menschliche Freigabe.</p>
            </div>
          </div>
        </div>
        <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <select id="ops-task-preset-select" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer" style={{ minWidth: '170px' }}>
              <option data-i18n="ui.tasks.preset_choose" value="">Preset wählen...</option>
            </select>
            <button type="button" data-legacy-click="loadOpsTaskPreset()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-xs font-mono font-semibold text-[var(--foreground)] transition cursor-pointer flex items-center gap-1" data-i18n-title="ui.tasks.preset_open_title" title="Ausgewähltes Task-Preset laden">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-folder-open w-3.5 h-3.5" data-lucide-rendered="folder-open"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" /></svg>
              <span data-i18n="ui.tasks.preset_open">Öffnen</span>
            </button>
            <button type="button" data-legacy-click="saveOpsTaskPreset()" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] hover:bg-[var(--card)] text-xs font-mono font-semibold text-[var(--foreground)] transition cursor-pointer flex items-center gap-1" data-i18n-title="ui.tasks.preset_save_title" title="Aktuelle Aufgabe als wiederverwendbares Preset speichern">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bookmark-plus w-3.5 h-3.5" data-lucide-rendered="bookmark-plus"><path d="M12 7v6" /><path d="M15 10H9" /><path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" /></svg>
              <span data-i18n="ui.tasks.preset_save">Als Preset speichern</span>
            </button>
            <button type="button" data-legacy-click="deleteOpsTaskPreset()" className="h-8 w-8 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-rose-500/10 hover:text-rose-600 text-[var(--muted-foreground)] transition cursor-pointer flex items-center justify-center" data-i18n-title="ui.tasks.preset_delete_title" title="Ausgewähltes Preset löschen" aria-label="Ausgewähltes Preset löschen">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3.5 h-3.5" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
            </button>
          <div className="flex items-center gap-1.5 pl-2 border-l border-[var(--border)]">
      <select id="ops-task-wf-select" className="h-8 px-2.5 rounded-lg border border-indigo-500/40 bg-[var(--background)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer" style={{ maxWidth: '210px' }}><option value="">Workflow-DAG starten...</option></select>
      <button type="button" id="ops-task-wf-run" className="h-8 px-2.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-xs font-mono font-semibold text-indigo-300 transition cursor-pointer whitespace-nowrap">
        DAG starten
      </button>
    </div></div>
          <div className="flex items-center gap-3">
            <button data-i18n="ui.common.cancel" type="button" data-legacy-click="closeNewTaskModal()" className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer">Abbrechen</button>
            <button type="submit" id="ops-task-submit-btn" className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition cursor-pointer shadow-md flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg>
              <span data-i18n="ui.tasks.create_submit">Aufgabe erstellen</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
    </>
  );
}
