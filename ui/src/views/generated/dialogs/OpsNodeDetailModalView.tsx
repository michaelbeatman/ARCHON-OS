// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function OpsNodeDetailModalView() {
  return (
    <>
<div id="ops-node-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center archon-modal-layer" aria-hidden="true" aria-labelledby="ond-name">
    <div className="absolute inset-0 archon-modal-shade" data-legacy-click="closeOrgNodeDetailModal()"></div>
    <div className="relative w-[840px] max-w-[95vw] max-h-[90vh] bg-[var(--card)] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-[var(--border)] z-10 text-[var(--foreground)] font-sans">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] bg-[var(--secondary)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <img id="ond-avatar" src="/static/avatars/avatar_001.jpg" className="w-12 h-12 rounded-xl object-cover border-2 border-[var(--border)] shadow-xs" />
            <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[var(--card)]"></span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="ond-name" className="text-base font-bold text-primary-custom tracking-tight truncate">Agent Name</h2>
              <span id="ond-tier-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold border border-red-500/30 text-red-600 dark:text-red-400 bg-red-500/10">Tier 3</span>
            </div>
            <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-custom font-mono truncate">
              <span id="ond-role" className="truncate font-medium text-primary-custom">Spezialist</span>
              <span>·</span>
              <span id="ond-team-badge" className="truncate">Fachbereich</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" data-legacy-click="openContextHelp('agent_detail')" className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-custom hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer" data-i18n-title="ui.tasks.context_help" title="Kontext-Hilfe öffnen" aria-label="Kontext-Hilfe öffnen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <button data-legacy-click="closeOrgNodeDetailModal()" className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-muted-custom hover:text-primary-custom transition cursor-pointer" data-i18n-title="ui.common.close" title="Schließen" aria-label="Schließen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div className="overflow-y-auto flex-1 p-6 space-y-5 custom-scrollbar">
        <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
            <h4 className="text-xs font-mono uppercase font-bold text-primary-custom flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
              <span data-i18n="ui.agent.edit_properties">Agenten-Eigenschaften &amp; Hierarchie anpassen</span>
            </h4>
            <span data-i18n="ui.agent.live_org_note" className="text-[10px] text-muted-custom font-mono">Live in Organigramm &amp; Kader</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label data-i18n="ui.agent.field_persona" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Künstlicher menschlicher Name (Persona)</label>
              <input type="text" id="ond-edit-person-name" className="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-sans font-semibold focus:outline-none focus:ring-1 focus:ring-[#d42a2b]" data-i18n-placeholder="ui.agent.field_persona_placeholder" placeholder="z.B. Prof. Dr. Christian Berg" />
            </div>
            <div>
              <label data-i18n="ui.agent.field_role" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Funktion / Stellenbezeichnung (Rolle)</label>
              <input type="text" id="ond-edit-name" className="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-sans focus:outline-none focus:ring-1 focus:ring-[#d42a2b]" data-i18n-placeholder="ui.agent.field_role_placeholder" placeholder="z.B. Negotiation Master (Harvard-Prinzip)" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label data-i18n="ui.agent.field_provider" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">KI-Provider</label>
              <select id="ond-edit-provider" className="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-mono focus:outline-none focus:ring-1 focus:ring-[#d42a2b]">
                <option value="omniroute">OmniRoute (Smart Multi-Provider Routing)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="anthropic">Anthropic (Claude)</option>
                <option value="openai">OpenAI</option>
                <option value="deepseek">DeepSeek</option>
                <option value="google">Google Gemini</option>
                <option value="ollama">Lokal / Ollama</option>
              </select>
            </div>
            <div>
              <label data-i18n="ui.agent.field_model" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Sprachmodell / Model-ID</label>
              <div className="flex gap-1.5">
                <select id="ond-edit-model-preset" data-legacy-change="if(this.value) document.getElementById('ond-edit-model').value = this.value" className="px-2 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-mono shrink-0 max-w-[130px]">
                  <option data-i18n="ui.agent.model_preset" value="">Preset...</option>
                  <option value="auto/best-free">auto/best-free</option>
                  <option value="auto/best-reasoning">auto/best-reasoning</option>
                  <option value="auto/best-coding">auto/best-coding</option>
                  <option value="anthropic/claude-3-7-sonnet">Claude 3.7</option>
                  <option value="deepseek/deepseek-chat">DeepSeek V3</option>
                  <option value="deepseek/deepseek-reasoner">DeepSeek R1</option>
                  <option value="openai/gpt-4o">GPT-4o</option>
                  <option value="openai/o3-mini">o3-mini</option>
                </select>
                <input type="text" id="ond-edit-model" className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-mono focus:outline-none focus:ring-1 focus:ring-[#d42a2b]" data-i18n-placeholder="ui.agent.field_model_placeholder" placeholder="z.B. auto/best-free" />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label data-i18n="ui.agent.field_reasoning_budget" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Reasoning-Intensität (Thinking Budget)</label>
              <select id="ond-edit-reasoning" className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-mono focus:outline-none cursor-pointer">
                <option data-i18n="ui.agent.reasoning_off" value="off">Aus (Kein Reasoning / 0 Tokens)</option>
                <option data-i18n="ui.agent.reasoning_minimal" value="minimal">Minimal (~1k Tokens – Ultrakurz)</option>
                <option data-i18n="ui.agent.reasoning_low" value="low">Niedrig (~2k Tokens – Kompakt)</option>
                <option data-i18n="ui.agent.reasoning_medium" value="medium">Mittel (~4k Tokens – Ausgewogen)</option>
                <option data-i18n="ui.agent.reasoning_high" value="high" selected>Hoch (~8k Tokens – Standard)</option>
                <option data-i18n="ui.agent.reasoning_max" value="max">Maximum (~16k Tokens – Deep Thinking)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="sm:col-span-1">
              <label data-i18n="ui.agent.field_supervisor" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Direkter Vorgesetzter (Chef)</label>
              <div className="flex items-center gap-1.5">
                <select id="ond-edit-parent" className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-sans focus:outline-none focus:ring-1 focus:ring-[#d42a2b]">
                </select>
                <button data-i18n="ui.agent.detach" type="button" data-legacy-click="document.getElementById('ond-edit-parent').value=''" className="px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-red-500/10 hover:text-red-500 text-[10px] font-mono transition cursor-pointer shrink-0" data-i18n-title="ui.agent.detach_title" title="Kein Vorgesetzter (Bindung trennen)">Trennen</button>
              </div>
            </div>
            <div>
              <label data-i18n="ui.agent.field_team" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Abteilung / Team</label>
              <select id="ond-edit-team" className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-sans focus:outline-none focus:ring-1 focus:ring-[#d42a2b]">
                <option data-i18n="ui.agent.dept_strategy" value="team_strategy">1. Geschäftsführung &amp; Strategie</option>
                <option data-i18n="ui.agent.dept_tech" value="team_tech">2. Software, Cloud &amp; Architektur</option>
                <option data-i18n="ui.agent.dept_legal" value="team_legal">3. Recht, Verträge &amp; Governance</option>
                <option data-i18n="ui.agent.dept_realestate" value="team_realestate">4. Immobilien, Bau &amp; ESG</option>
                <option data-i18n="ui.agent.dept_growth" value="team_growth">5. Vertrieb, Marketing &amp; Media</option>
                <option data-i18n="ui.agent.dept_operations" value="team_operations">6. Operations, Supply Chain &amp; Scrum</option>
              </select>
            </div>
            <div>
              <label data-i18n="ui.agent.field_tier" className="block text-[11px] font-mono font-semibold text-muted-custom mb-1">Hierarchie-Stufe (Tier)</label>
              <select id="ond-edit-tier" className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--card)] text-primary-custom font-sans focus:outline-none focus:ring-1 focus:ring-[#d42a2b]">
                <option data-i18n="ui.agent.tier_apex" value="1">👑 Tier 1 - Apex (Vorstand / Oberste Ebene)</option>
                <option data-i18n="ui.agent.tier_team_lead" value="2">★ Tier 2 - Team Lead (Abteilungsleiter)</option>
                <option data-i18n="ui.agent.tier_specialist" value="3">Tier 3 - Fachspezialist</option>
              </select>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <span data-i18n="ui.agent.field_status" className="text-[10px] uppercase font-mono font-bold text-muted-custom block mb-0.5">Status</span>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span data-i18n="ui.agent.status_online" className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">Online &amp; Aktiv</span>
            </div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <span data-i18n="ui.agent.field_model_route" className="text-[10px] uppercase font-mono font-bold text-muted-custom block mb-0.5">Modell-Route</span>
            <span id="ond-model" className="text-xs font-mono font-bold text-primary-custom truncate block">OmniRoute Auto</span>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <span data-i18n="ui.agent.field_provider_label" className="text-[10px] uppercase font-mono font-bold text-muted-custom block mb-0.5">Provider</span>
            <span id="ond-provider" className="text-xs font-mono font-bold text-primary-custom truncate block">OmniRoute</span>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <span data-i18n="ui.agent.field_tasks" className="text-[10px] uppercase font-mono font-bold text-muted-custom block mb-0.5">Aktive Aufgaben</span>
            <span id="ond-tasks-count" className="text-xs font-mono font-bold text-primary-custom block">0 aktiv</span>
          </div>
        </div>
        <div>
          <h4 className="text-xs font-mono uppercase font-bold text-muted-custom mb-2 flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
            <span data-i18n="ui.agent.section_profile">System-Profil, Aufgabenbereich &amp; Kernkompetenzen</span>
          </h4>
          <div id="ond-description" className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs leading-relaxed font-sans text-primary-custom max-h-40 overflow-y-auto whitespace-pre-wrap custom-scrollbar">
            Profil wird geladen...
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2">
            <h5 className="text-[11px] font-mono uppercase font-bold text-muted-custom flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-up-circle w-3.5 h-3.5 text-blue-500" data-lucide-rendered="arrow-up-circle"><circle cx="12" cy="12" r="10" /><path d="m16 12-4-4-4 4" /><path d="M12 16V8" /></svg>
              <span data-i18n="ui.agent.section_supervisor">Aktueller Vorgesetzter (Reporting To)</span>
            </h5>
            <div id="ond-parent-list" className="flex flex-wrap gap-2"></div>
          </div>
          <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2">
            <h5 className="text-[11px] font-mono uppercase font-bold text-muted-custom flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-down-circle w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="arrow-down-circle"><circle cx="12" cy="12" r="10" /><path d="M12 8v8" /><path d="m8 12 4 4 4-4" /></svg>
              <span data-i18n="ui.agent.section_reports">Unterstellte Agenten (Direct Reports)</span>
            </h5>
            <div id="ond-child-list" className="flex flex-wrap gap-2"></div>
          </div>
        </div>
        <div>
          <h4 className="text-xs font-mono uppercase font-bold text-muted-custom mb-2 flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-square w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="check-square"><path d="M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344" /><path d="m9 11 3 3L22 4" /></svg>
            <span data-i18n="ui.agent.section_tasks">Aufgaben &amp; Arbeitsergebnisse (Hermes Kanban)</span>
          </h4>
          <div id="ond-tasks-container" data-archon-linkify="" className="space-y-2.5 max-h-72 overflow-y-auto pr-1 custom-scrollbar"></div>
        </div>
      </div>
      <div className="px-6 py-3.5 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <button type="button" id="ond-action-chat" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-messages-square w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="messages-square"><path d="M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /><path d="M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1" /></svg>
            <span data-i18n="ui.agent.direct_chat">Direkt-Chat</span>
          </button>
          <button type="button" id="ond-action-kader" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-medium transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user-cog w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="user-cog"><path d="M10 15H6a4 4 0 0 0-4 4v2" /><path d="m14.305 16.53.923-.382" /><path d="m15.228 13.852-.923-.383" /><path d="m16.852 12.228-.383-.923" /><path d="m16.852 17.772-.383.924" /><path d="m19.148 12.228.383-.923" /><path d="m19.53 18.696-.382-.924" /><path d="m20.772 13.852.924-.383" /><path d="m20.772 16.148.924.383" /><circle cx="18" cy="15" r="3" /><circle cx="9" cy="7" r="4" /></svg>
            <span data-i18n="ui.agent.open_in_cadre">Im Kader öffnen</span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button data-i18n="ui.common.cancel" type="button" data-legacy-click="closeOrgNodeDetailModal()" className="px-3.5 py-1.5 rounded-xl border border-[var(--border)] text-xs font-mono text-muted-custom hover:text-primary-custom transition cursor-pointer">Abbrechen</button>
          <button type="button" id="ond-action-assign" className="px-3.5 py-1.5 rounded-xl bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] font-medium text-xs font-mono transition cursor-pointer shadow-2xs flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5 text-[#d42a2b]" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            <span data-i18n="ui.agent.action_task">Aufgabe</span>
          </button>
          <button type="button" id="ond-action-save" data-legacy-click="saveOrgNodeDetailChanges()" className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs font-mono transition cursor-pointer shadow-md flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
            <span data-i18n="ui.agent.save_changes">Änderungen speichern</span>
          </button>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
