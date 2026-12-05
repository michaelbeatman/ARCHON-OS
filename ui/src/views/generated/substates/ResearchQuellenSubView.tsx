// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ResearchQuellenSubView() {
  return (
    <>
<div id="view-research" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="research-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="hidden" aria-hidden="true">
        <img id="research-main-header-img" src="/static/img/cadre_icons/research_quellen.png" alt="Research Lab" className="hidden" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 data-i18n="view.research.title" id="research-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Research Lab · Quellen &amp; Engines</h2>
          <button type="button" data-legacy-click="openContextHelp('research')" data-i18n-title="view.research.title_help" title="Hilfe zum Research Lab" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="research-total-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
            <span id="research-stat-engines">6 aktiv</span>
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 shrink-0 hidden sm:inline-block">
            <span data-i18n="view.research.vault_sync" id="research-stat-vault">Obsidian Sync</span>
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0 hidden md:inline-block">
            <span data-i18n="view.research.archive_label">Archiv:</span> <span id="research-stat-dossiers" className="font-bold">--</span>
          </span>
        </div>
        <p data-i18n="view.research.subtitle" id="research-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Multi-Engine Quellen (DuckDuckGo, Wikipedia, ArXiv, Perplexity, SearXNG, Tavily)</p>
      </div>
    </div>
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button type="button" id="research-subtab-btn-labor" data-legacy-click="switchResearchSubTab('labor')" className="research-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.research.tab_labor_title" title="Recherche-Labor &amp; Live-Disposition">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/research_labor.png" alt="Labor" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.research.tab_labor" className="research-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Labor</span>
      </button>
      <button type="button" id="research-subtab-btn-dossiers" data-legacy-click="switchResearchSubTab('dossiers')" className="research-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.research.tab_dossiers_title" title="Dossier-Archiv &amp; Wissensberichte">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
          <img src="/static/img/cadre_icons/research_dossiers.png" alt="Dossiers" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.research.tab_dossiers" className="research-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Dossiers</span>
      </button>
      <button type="button" id="research-subtab-btn-quellen" data-legacy-click="switchResearchSubTab('quellen')" className="research-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.research.tab_sources_title" title="Multi-Engine Quellen &amp; Status">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative active-tile">
          <img src="/static/img/cadre_icons/research_quellen.png" alt="Quellen" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.research.tab_sources" className="research-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Quellen</span>
      </button>
      <button type="button" data-legacy-click="openContextHelp('research')" data-i18n-title="view.research.title_help" title="Hilfe zum Research Lab" className="w-8 h-8 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shadow-xs ml-1">
        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
      </button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div className="flex-1 min-h-0 w-full p-2 overflow-hidden relative">
    <div id="research-subtab-labor" className="h-full min-h-0 flex flex-col lg:flex-row gap-2.5 w-full overflow-hidden hidden">
      <div className="w-full lg:w-[42%] flex flex-col h-full gap-2.5 min-h-0 overflow-y-auto pr-1 custom-scrollbar">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] mb-2.5">
            <span data-i18n="view.research.card_query" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Forschungsfrage oder Hypothese</span>
            <span data-i18n="view.research.tag_input" className="text-[10px] font-mono font-semibold text-[var(--foreground)]">Eingabe</span>
          </div>
          <textarea id="research-input-query" rows={3} data-i18n-placeholder="view.research.ph_query" placeholder="z. B. 'Aktueller Entwicklungsstand und Adoption des Model Context Protocols (MCP) bei KI-Agenten 2025/2026'..." className="w-full text-xs font-mono p-2.5 rounded-xl focus:outline-none leading-relaxed bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] focus:border-zinc-500 shadow-2xs"></textarea>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] mb-2.5">
            <span data-i18n="view.research.card_agent" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Lead Researcher &amp; KI-Modell</span>
            <span data-i18n="view.research.tag_disposition" className="text-[10px] font-mono font-semibold text-[var(--foreground)]">Disposition</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label data-i18n="view.research.field_agent" className="block text-[10px] font-mono font-bold uppercase mb-1 text-[var(--muted-foreground)]">Recherche-Agent / Rolle</label>
              <select id="research-agent-select" className="w-full text-xs font-mono p-2 rounded-xl focus:outline-none cursor-pointer bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] shadow-2xs">
                <option data-i18n="view.research.opt_agent_lead" value="Lead Research Analyst" selected>Lead Research Analyst</option>
                <option data-i18n="view.research.opt_agent_hermes" value="Hermes Orchestrator (Root)">Hermes Orchestrator (Root)</option>
                <option data-i18n="view.research.opt_agent_redteam" value="Red Team / Critical Challenger">Red Team Challenger</option>
                <option data-i18n="view.research.opt_agent_academic" value="Academic &amp; Science Scout">Academic &amp; Science Scout</option>
                <option data-i18n="view.research.opt_agent_market" value="Market Intelligence Officer">Market Intelligence Officer</option>
              </select>
            </div>
            <div>
              <label data-i18n="view.research.field_model" className="block text-[10px] font-mono font-bold uppercase mb-1 text-[var(--muted-foreground)]">Sprachmodell (LLM)</label>
              <select id="research-model-select" data-legacy-change="onResearchModelChanged(this.value)" className="w-full text-xs font-mono p-2 rounded-xl focus:outline-none cursor-pointer bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] shadow-2xs">
                <option data-i18n="view.research.opt_model_reasoning" value="auto/best-reasoning" selected>auto/best-reasoning (Deep Reasoning)</option>
                <option data-i18n="view.research.opt_model_fast" value="auto/best-fast">auto/best-fast (Schnell)</option>
                <option data-i18n="view.research.opt_model_free" value="auto/best-free">auto/best-free (Kostenlos)</option>
                <option data-i18n="view.research.opt_model_coding" value="auto/best-coding">auto/best-coding (Optimaler Coder)</option>
                <option value="omniroute/free-forever">free-forever (OmniRoute)</option>
                <option value="claude-3-5-sonnet">claude-3-5-sonnet (Anthropic)</option>
                <option value="gpt-4o">gpt-4o (OpenAI)</option>
                <option value="gemini-1.5-pro">gemini-1.5-pro (Google)</option>
                <option value="hermes-3">hermes-3 (Local/Open)</option>
              </select>
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] mb-2.5">
            <span data-i18n="view.research.card_profile" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Recherche-Profil</span>
            <span data-i18n="view.research.tag_method" className="text-[10px] font-mono text-[var(--muted-foreground)]">Methodik</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" data-legacy-click="selectResearchProfile('deep')" id="prof-btn-deep" className="research-prof-btn p-2 rounded-xl text-left transition-all cursor-pointer bg-[var(--secondary)] border-2 border-[var(--foreground)] shadow-2xs">
              <div className="prof-title flex items-center gap-1.5 font-bold text-xs font-mono text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg> <span data-i18n="view.research.prof_deep">Deep Research</span>
              </div>
              <div data-i18n="view.research.prof_deep_desc" className="text-[10px] font-mono mt-0.5 text-[var(--muted-foreground)]">Triangulation (≥3 Quellen)</div>
            </button>
            <button type="button" data-legacy-click="selectResearchProfile('quick')" id="prof-btn-quick" className="research-prof-btn p-2 rounded-xl text-left transition-all cursor-pointer bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--secondary)] shadow-2xs">
              <div className="prof-title flex items-center gap-1.5 font-bold text-xs font-mono text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="view.research.prof_quick">Quick Scan</span>
              </div>
              <div data-i18n="view.research.prof_quick_desc" className="text-[10px] font-mono mt-0.5 text-[var(--muted-foreground)]">Schnellüberblick (1 Runde)</div>
            </button>
            <button type="button" data-legacy-click="selectResearchProfile('academic')" id="prof-btn-academic" className="research-prof-btn p-2 rounded-xl text-left transition-all cursor-pointer bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--secondary)] shadow-2xs">
              <div className="prof-title flex items-center gap-1.5 font-bold text-xs font-mono text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-graduation-cap w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="graduation-cap"><path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" /><path d="M22 10v6" /><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" /></svg> <span data-i18n="view.research.prof_academic">Wissenschaft</span>
              </div>
              <div data-i18n="view.research.prof_academic_desc" className="text-[10px] font-mono mt-0.5 text-[var(--muted-foreground)]">ArXiv Papers &amp; Studien</div>
            </button>
            <button type="button" data-legacy-click="selectResearchProfile('market')" id="prof-btn-market" className="research-prof-btn p-2 rounded-xl text-left transition-all cursor-pointer bg-[var(--card)] border border-[var(--border)] hover:bg-[var(--secondary)] shadow-2xs">
              <div className="prof-title flex items-center gap-1.5 font-bold text-xs font-mono text-[var(--foreground)]">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trending-up w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="trending-up"><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg> <span data-i18n="view.research.prof_market">Markt &amp; Tools</span>
              </div>
              <div data-i18n="view.research.prof_market_desc" className="text-[10px] font-mono mt-0.5 text-[var(--muted-foreground)]">Wettbewerb &amp; Benchmark</div>
            </button>
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col shrink-0">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] mb-2.5">
            <span data-i18n="view.research.card_rules" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Regeln &amp; Zielablage</span>
            <div className="flex items-center gap-1 text-xs font-mono">
              <span data-i18n="view.research.field_sources_per_engine" className="text-[var(--muted-foreground)]">Quellen/Engine:</span>
              <input type="number" id="research-input-depth" min="1" max="8" value="3" className="w-12 text-center rounded-lg text-xs font-mono font-bold bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)]" />
            </div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-[var(--foreground)]">
              <input type="checkbox" id="research-check-reflect" className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
              <span className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                <span data-i18n="view.research.check_reflect">Tiefen-Reflexion &amp; Web-Scraping (Autonome Suchschleife)</span>
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-[var(--foreground)]">
              <input type="checkbox" id="research-check-adversarial" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
              <span data-i18n="view.research.check_adversarial">Gegenpositionen &amp; Risiken erzwingen (Adversarial Pass)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-mono text-[var(--foreground)]">
              <input type="checkbox" id="research-check-obsidian" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
              <span data-i18n="view.research.check_obsidian">Direkt in Obsidian Vault speichern (memories/research/)</span>
            </label>
          </div>
        </div>
        <button type="button" data-legacy-click="startResearchMission()" id="btn-start-research" className="w-full py-3 px-4 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 shadow-sm bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-microscope w-4 h-4" data-lucide-rendered="microscope"><path d="M6 18h8" /><path d="M3 22h18" /><path d="M14 22a7 7 0 1 0 0-14h-1" /><path d="M9 14h2" /><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" /><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" /></svg> <span data-i18n="view.research.start">Recherche Starten</span>
        </button>
      </div>
      <div className="w-full lg:w-[58%] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col h-full min-h-0 overflow-hidden">
        <div id="dossier-header-bar" className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-2.5 shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span id="dossier-agent-badge" className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]">AGENT: LEAD RESEARCHER</span>
            <span id="dossier-model-badge" className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]">MODELL: AUTO/BEST-REASONING</span>
            <span id="dossier-triangulation-badge" className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]">TRIANGULATION: BEREIT</span>
            <span id="dossier-quality-badge" className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]">QUALITY GATE: UNGEPRÜFT</span>
            <span id="dossier-sources-count" className="text-[11px] font-mono text-[var(--muted-foreground)]"></span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" data-legacy-click="copyDossierMarkdown()" id="btn-copy-dossier" className="px-2.5 py-1 rounded-lg text-xs font-mono font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] flex items-center gap-1 transition cursor-pointer hover:bg-[var(--secondary)] shadow-2xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> <span data-i18n="view.research.copy">Kopieren</span>
            </button>
            <button type="button" data-legacy-click="sendDossierToBoardroom()" id="btn-dossier-to-boardroom" className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 flex items-center gap-1.5 transition cursor-pointer shadow-2xs" data-i18n-title="view.research.to_boardroom_title" title="Dieses Dossier als Entscheidungsvorlage an die Decision Engine / Boardroom übergeben">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-brain-circuit w-3.5 h-3.5" data-lucide-rendered="brain-circuit"><path d="M12 13h4" /><path d="M12 18h6a2 2 0 012 2v1" /><path d="M12 8h8" /><path d="M12 9a4.17 4.17 0 01-3 4" /><path d="M16 8V5a2 2 0 012-2" /><path d="M6 18a4 4 0 01-2-7.465" /><path d="M6.004 5.125a4 4 0 00-2.526 5.77" /><path d="M6.294 6.294A3 3 0 1112 5v13a4 4 0 11-7.967-.518" /><circle cx="16" cy="13" r="0.5" fill="currentColor" /><circle cx="18" cy="3" r="0.5" fill="currentColor" /><circle cx="20" cy="21" r="0.5" fill="currentColor" /><circle cx="20" cy="8" r="0.5" fill="currentColor" /></svg> <span data-i18n="view.research.to_boardroom">In Boardroom übergeben</span>
            </button>
          </div>
        </div>
        <div id="research-live-status" className="hidden my-2 p-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)] flex items-center gap-3 animate-pulse shrink-0">
          <div className="w-4 h-4 rounded-full border-2 border-[var(--foreground)] border-t-transparent animate-spin"></div>
          <span data-i18n="view.research.live_status" id="research-live-status-text" className="text-xs font-mono font-bold text-[var(--foreground)]">Durchsuche Quellen &amp; trianguliere Evidenz...</span>
        </div>
        <div id="dossier-content-area" className="flex-1 overflow-y-auto custom-scrollbar text-xs leading-relaxed space-y-3 text-[var(--foreground)] min-h-0">
          <div id="dossier-empty-state" className="h-full min-h-[300px] flex flex-col items-center justify-center text-center p-8 text-[var(--muted-foreground)]">
            <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-xs border border-[var(--border)] bg-[var(--secondary)] text-black dark:text-white">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-microscope w-7 h-7" data-lucide-rendered="microscope"><path d="M6 18h8" /><path d="M3 22h18" /><path d="M14 22a7 7 0 1 0 0-14h-1" /><path d="M9 14h2" /><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" /><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" /></svg>
            </div>
            <h4 data-i18n="view.research.empty_title" className="text-sm font-bold font-mono text-[var(--foreground)]">Research Lab bereit</h4>
            <p data-i18n="view.research.empty_desc" className="text-xs font-mono mt-1 max-w-md text-[var(--muted-foreground)]">Formuliere links deine Forschungsfrage, wähle ein Profil und starte die Recherche. Das Lab aggregiert Quellen, prüft Gegenpositionen und erzeugt ein strukturiertes Evidenz-Dossier.</p>
          </div>
          <div id="dossier-text-view" className="hidden whitespace-pre-wrap font-sans text-[var(--foreground)] p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]"></div>
        </div>
      </div>
    </div>
    <div id="research-subtab-dossiers" className="h-full min-h-0 flex flex-col lg:flex-row gap-2.5 w-full overflow-hidden hidden">
      <div className="w-full lg:w-[35%] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col h-full min-h-0 overflow-hidden">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-2.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-archive w-3.5 h-3.5 text-black dark:text-white" data-lucide-rendered="archive"><rect width={20} height={5} x="2" y="3" rx="1" /><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /><path d="M10 12h4" /></svg>
            <h3 data-i18n="view.research.dossiers_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">GESPEICHERTE DOSSIERS</h3>
          </div>
          <button type="button" data-legacy-click="refreshResearchHistory()" className="text-[10px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center gap-1 cursor-pointer bg-[var(--background)] px-2 py-0.5 rounded-lg border border-[var(--border)] shadow-2xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-cw w-3 h-3" data-lucide-rendered="rotate-cw"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg> <span data-i18n="view.research.sync">Sync</span>
          </button>
        </div>
        <div className="relative mb-2.5 shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          <input type="text" id="research-history-search" data-legacy-input="filterResearchHistoryList(this.value)" data-i18n-placeholder="view.research.ph_filter_dossiers" placeholder="Dossiers filtern..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl pl-8 pr-3 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-500 font-mono shadow-2xs" />
        </div>
        <div id="research-history-list" className="flex-1 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar min-h-0">
        </div>
      </div>
      <div className="w-full lg:w-[65%] rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs flex flex-col h-full min-h-0 overflow-hidden">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-4 h-4 text-sky-500 shrink-0" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
            <span data-i18n="view.research.no_dossier" id="research-archive-active-title" className="text-xs font-bold font-mono text-[var(--foreground)] truncate">Kein Dossier ausgewählt</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" data-legacy-click="copyDossierMarkdown()" className="px-2.5 py-1 rounded-lg text-xs font-mono font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] flex items-center gap-1 transition cursor-pointer hover:bg-[var(--secondary)] shadow-2xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> <span data-i18n="view.research.copy">Kopieren</span>
            </button>
            <button type="button" data-legacy-click="sendDossierToBoardroom()" className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 flex items-center gap-1.5 transition cursor-pointer shadow-2xs" data-i18n-title="view.research.to_boardroom_archive_title" title="Dieses archivierte Dossier als Entscheidungsvorlage an die Decision Engine / Boardroom übergeben">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-brain-circuit w-3.5 h-3.5" data-lucide-rendered="brain-circuit"><path d="M12 13h4" /><path d="M12 18h6a2 2 0 012 2v1" /><path d="M12 8h8" /><path d="M12 9a4.17 4.17 0 01-3 4" /><path d="M16 8V5a2 2 0 012-2" /><path d="M6 18a4 4 0 01-2-7.465" /><path d="M6.004 5.125a4 4 0 00-2.526 5.77" /><path d="M6.294 6.294A3 3 0 1112 5v13a4 4 0 11-7.967-.518" /><circle cx="16" cy="13" r="0.5" fill="currentColor" /><circle cx="18" cy="3" r="0.5" fill="currentColor" /><circle cx="20" cy="21" r="0.5" fill="currentColor" /><circle cx="20" cy="8" r="0.5" fill="currentColor" /></svg> <span data-i18n="view.research.to_boardroom_short">In Boardroom</span>
            </button>
          </div>
        </div>
        <div data-i18n="view.research.no_dossier_hint" id="research-archive-content-view" className="flex-1 overflow-y-auto custom-scrollbar p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] font-mono text-xs whitespace-pre-wrap leading-relaxed select-text min-h-0 text-[var(--foreground)]">Wähle links ein archiviertes Dossier aus, um die Recherche-Ergebnisse und Quellen-Triangulation einzusehen.</div>
      </div>
    </div>
    <div id="research-subtab-quellen" className="h-full min-h-0 flex flex-col gap-3 w-full overflow-y-auto pr-1 custom-scrollbar">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs flex flex-col">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-3">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-4 h-4 text-black dark:text-white" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
            <h3 data-i18n="view.research.engines_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">AKTIVE SUCHEMPFEHLUNGEN &amp; SCHNITTSTELLEN</h3>
          </div>
          <span data-i18n="view.research.engines_ready" className="text-[10px] font-mono font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/25">Multi-Engine Bereit</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" id="research-engines-grid">
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">🦆</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">DuckDuckGo</div>
                <div data-i18n="view.research.engine_duckduckgo_desc" className="text-[10px] text-[var(--muted-foreground)] font-mono">Web, News &amp; Instant Answers</div>
              </div>
            </div>
            <input type="checkbox" id="engine-duckduckgo" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">📖</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">Wikipedia</div>
                <div data-i18n="view.research.engine_wikipedia_desc" className="text-[10px] text-[var(--muted-foreground)] font-mono">Enzyklopädische Fakten</div>
              </div>
            </div>
            <input type="checkbox" id="engine-wikipedia" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">📄</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">ArXiv</div>
                <div data-i18n="view.research.engine_arxiv_desc" className="text-[10px] text-[var(--muted-foreground)] font-mono">Wissenschaftliche Preprints</div>
              </div>
            </div>
            <input type="checkbox" id="engine-arxiv" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">🔮</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">Perplexity Sonar</div>
                <div data-i18n="view.research.engine_perplexity_desc" className="text-[10px] text-[var(--muted-foreground)] font-mono">KI-synthetisierte Web-Suche</div>
              </div>
            </div>
            <input type="checkbox" id="engine-perplexity" checked className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">🔍</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">SearXNG</div>
                <div data-i18n="view.research.engine_searxng_desc" className="text-[10px] text-[var(--muted-foreground)] font-mono">Datenschutz Meta-Suchmaschine</div>
              </div>
            </div>
            <input type="checkbox" id="engine-searxng" className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] transition-colors shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">⚡</span>
              <div>
                <div className="text-xs font-mono font-bold truncate text-[var(--foreground)]">Tavily AI</div>
                <div className="text-[10px] text-[var(--muted-foreground)] font-mono">Agentic Search API</div>
              </div>
            </div>
            <input type="checkbox" id="engine-tavily" className="rounded border-[var(--border)] text-zinc-900 focus:ring-zinc-500" />
          </label>
        </div>
      </div>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs flex flex-col">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-3">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-4 h-4 text-emerald-500" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
            <h3 data-i18n="view.research.sources_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">VERIFIZIERTE QUELLEN-STRATEGIE &amp; TRUST-TIERS</h3>
          </div>
          <span data-i18n="view.research.sources_count" id="research-sources-count-badge" className="text-[10px] font-mono font-bold text-sky-500 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/25">15 Verifizierte Quellen</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap pb-2.5 border-b border-[var(--border)] mb-3 text-xs font-mono">
          <button data-i18n="view.research.sources_filter_all" type="button" data-legacy-click="filterResearchSourcesPool('all')" id="rf-cat-all" className="px-2.5 py-1 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold transition">Alle (15)</button>
          <button data-i18n="view.research.sources_filter_inv" type="button" data-legacy-click="filterResearchSourcesPool('Investitionen &amp; Geopolitik')" id="rf-cat-inv" className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] transition">Investitionen &amp; Geopolitik (High Impact)</button>
          <button data-i18n="view.research.sources_filter_finance" type="button" data-legacy-click="filterResearchSourcesPool('Wirtschaft &amp; Finanzen')" id="rf-cat-wirt" className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] transition">Wirtschaft &amp; Finanzen</button>
          <button data-i18n="view.research.sources_filter_tech" type="button" data-legacy-click="filterResearchSourcesPool('Technologie &amp; KI')" id="rf-cat-tech" className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] transition">Technologie &amp; KI</button>
          <button data-i18n="view.research.sources_filter_politics" type="button" data-legacy-click="filterResearchSourcesPool('Politik &amp; Wissenschaft')" id="rf-cat-pol" className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] transition">Politik &amp; Wissenschaft</button>
        </div>
        <div id="research-curated-sources-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        </div>
        <div className="mt-3.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-link w-4 h-4 text-emerald-500" data-lucide-rendered="link"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
            <span data-i18n="view.research.citation_standard" className="text-[var(--foreground)] font-bold">Zitations-Standard:</span>
            <span className="text-[var(--muted-foreground)]"><span data-i18n="view.research.citation_rule_prefix">Jede Agenten-Synthese bettet Primärquellen als Markdown-Hyperlinks</span> <code className="px-1 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)] font-bold">[Quelle: Name](URL)</code> <span data-i18n="view.research.citation_rule_suffix">ein.</span></span>
          </div>
          <span data-i18n="view.research.zero_hallucination" className="text-[10px] font-bold text-emerald-500 uppercase">0-Halluzination-Policy</span>
        </div>
      </div>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs flex flex-col">
        <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] mb-3">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-4 h-4 text-black dark:text-white" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
            <h3 data-i18n="view.research.triangulation_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">TRIANGULATION &amp; OBSIDIAN-INTEGRATION</h3>
          </div>
          <span data-i18n="view.research.memories_sync" className="text-[10px] font-mono font-bold text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/25">Memories Sync</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <div data-i18n="view.research.rule_quality_label" className="text-[10px] text-[var(--muted-foreground)] uppercase font-bold mb-1">Qualitäts-Gate</div>
            <div data-i18n="view.research.rule_quality_value" className="font-bold text-[var(--foreground)]">Quellen-Triangulation (≥ 3)</div>
            <div data-i18n="view.research.rule_quality_desc" className="text-[10px] text-[var(--muted-foreground)] mt-1">Jede Kernaussage wird gegen mindestens 3 unabhängige Domains quergeprüft.</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <div data-i18n="view.research.rule_adversarial_label" className="text-[10px] text-[var(--muted-foreground)] uppercase font-bold mb-1">Adversarial Pass</div>
            <div data-i18n="view.research.rule_adversarial_value" className="font-bold text-[var(--foreground)]">Critical Challenger</div>
            <div data-i18n="view.research.rule_adversarial_desc" className="text-[10px] text-[var(--muted-foreground)] mt-1">Erzwingt Gegenargumente, Risiken und alternative Interpretationen.</div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)]">
            <div data-i18n="view.research.rule_vault_label" className="text-[10px] text-[var(--muted-foreground)] uppercase font-bold mb-1">Vault Pfad</div>
            <div className="font-bold text-emerald-600 dark:text-emerald-400">memories/research/</div>
            <div data-i18n="view.research.rule_vault_desc" className="text-[10px] text-[var(--muted-foreground)] mt-1">Direkte Ablage im Obsidian Vault mit Grounded-Retrieval-Frontmatter.</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>
    </>
  );
}
