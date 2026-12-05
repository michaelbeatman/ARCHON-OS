// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function SurepromptsModalView() {
  return (
    <>
<div id="sureprompts-modal" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) closeSurePromptsModal()" className="fixed inset-0 flex items-center justify-center p-3 sm:p-6 hidden animate-in fade-in duration-200 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="sureprompts-modal-heading-e2caq">
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl w-[90vw] max-w-[1600px] h-[92vh] max-h-[92vh] min-w-[900px] flex flex-col overflow-hidden text-[var(--foreground)] font-sans">
      <div className="px-5 py-3.5 border-b border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-black dark:text-[var(--foreground)] shrink-0 shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-5 h-5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--foreground)]" data-i18n="ui.prompt_studio.modal_title" id="sureprompts-modal-heading-e2caq">Archon Prompt Studio</h2>
            <p className="text-xs text-[var(--muted-foreground)] truncate" data-i18n="ui.prompt_studio.modal_subtitle">Vereintes Studio: 824 parametrisierte Enterprise-Prompts + 255 Fabric SOP-Analysemuster (1.079 Gesamt)</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative w-64 sm:w-80">
            <input type="text" id="sp-search-input" data-legacy-input="searchSurePrompts(this.value)" data-i18n-placeholder="ui.prompt_studio.search_all_placeholder" placeholder="Vorlagen &amp; SOPs durchsuchen..." className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-red-500 shadow-2xs" />
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-2.5 top-2" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
          </div>
          <button type="button" id="sp-copy-btn" data-legacy-click="copyCurrentSurePromptToClipboard()" className="px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-slate-400 hover:shadow-md text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer shadow-2xs" data-i18n-title="ui.prompt_studio.copy_title" title="In die Zwischenablage kopieren">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
            <span id="sp-copy-label" data-i18n="ui.prompt_studio.copy">Kopieren</span>
          </button>
          <button type="button" id="sp-apply-btn" data-legacy-click="applySelectedSurePrompt()" className="px-4 py-2 rounded-xl border-2 border-[#d42a2b] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-bold text-[#d82829] flex items-center gap-1.5 transition cursor-pointer shadow-md" data-i18n-title="ui.prompt_studio.apply_title" title="In den aktiven Chat einfügen">
            <span data-i18n="ui.prompt_studio.use_in_chat">In Chat übernehmen</span>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-corner-down-left w-3.5 h-3.5 text-[#d82829]" data-lucide-rendered="corner-down-left"><path d="M20 4v7a4 4 0 0 1-4 4H4" /><path d="m9 10-5 5 5 5" /></svg>
          </button>
          <div className="h-6 w-px bg-slate-200 mx-1"></div>
          <button type="button" data-legacy-click="closeSurePromptsModal()" className="p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer shadow-2xs" data-i18n-title="ui.prompt_studio.close_title" title="Schließen" aria-label="Schließen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div className="flex-1 flex overflow-hidden min-h-0">
        <div id="sp-category-panel" className="w-[16%] min-w-[165px] max-w-[205px] shrink-0 border-r border-[var(--border)] p-2 flex flex-col min-h-0 bg-[var(--secondary)]/70">
          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-2 mb-1.5 shrink-0" data-i18n="ui.prompt_studio.categories">Kategorien</div>
          <div id="sp-category-tabs" className="space-y-1 overflow-y-auto custom-scrollbar flex-1 pr-1">
            <button data-legacy-click="filterSurePrompts('all')" data-cat="all" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold border border-red-600 bg-red-600 text-[var(--foreground)] shadow-xs flex items-center justify-between transition cursor-pointer">
              <span className="truncate" data-i18n="ui.prompt_studio.all_templates">Alle Vorlagen</span>
              <span id="sp-all-count-badge" className="text-[10px] opacity-90 font-mono">1079</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Favoriten')" data-cat="Favoriten" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 shadow-2xs flex items-center justify-between transition cursor-pointer">
              <span className="flex items-center gap-1.5 truncate">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-star w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" data-lucide-rendered="star"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" /></svg>
                <span data-i18n="ui.prompt_studio.favorites">Favoriten</span>
              </span>
              <span id="sp-fav-count" className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-200/70 text-amber-900 font-mono">0</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric (Alle)')" data-cat="Fabric (Alle)" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n="ui.prompt_studio.fabric_all">Fabric (Alle)</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">255</span>
            </button>
            <div className="my-1.5 border-t border-[var(--border)]/80"></div>
            <div className="text-[9.5px] font-mono font-semibold uppercase tracking-wider text-[var(--muted-foreground)] px-2 py-0.5 shrink-0" data-i18n="ui.prompt_studio.departments_az">Fachbereiche (A–Z)</div>
            <button data-legacy-click="filterSurePrompts('Business &amp; Strategie')" data-cat="Business &amp; Strategie" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_business" title="Business &amp; Strategie" data-i18n="ui.prompt_studio.dept_business">Business &amp; Strategie</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">94</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Content &amp; Texterstellung')" data-cat="Content &amp; Texterstellung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_content" title="Content &amp; Texterstellung" data-i18n="ui.prompt_studio.dept_content">Content &amp; Texterstellung</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">26</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Daten &amp; Analytics')" data-cat="Daten &amp; Analytics" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_data" title="Daten &amp; Analytics" data-i18n="ui.prompt_studio.dept_data">Daten &amp; Analytics</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">44</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Einkauf &amp; Supply Chain')" data-cat="Einkauf &amp; Supply Chain" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_purchase" title="Einkauf &amp; Supply Chain" data-i18n="ui.prompt_studio.dept_purchase">Einkauf &amp; Supply Chain</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">10</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Executive &amp; Governance')" data-cat="Executive &amp; Governance" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_executive" title="Executive &amp; Governance" data-i18n="ui.prompt_studio.dept_executive">Executive &amp; Governance</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">10</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Allgemein &amp; Produktivität')" data-cat="Fabric Allgemein &amp; Produktivität" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_general_title" title="Fabric Allgemein &amp; Produktivität" data-i18n="ui.prompt_studio.dept_fabric_general">Fabric Allgemein</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">34</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Analyse &amp; Research')" data-cat="Fabric Analyse &amp; Research" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_analysis" title="Fabric Analyse &amp; Research" data-i18n="ui.prompt_studio.dept_fabric_analysis">Fabric Analyse &amp; Research</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">59</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Audio, Video &amp; Medien')" data-cat="Fabric Audio, Video &amp; Medien" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_media_title" title="Fabric Audio, Video &amp; Medien" data-i18n="ui.prompt_studio.dept_fabric_media">Fabric Audio &amp; Video</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">2</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Business, Strategie &amp; Marketing')" data-cat="Fabric Business, Strategie &amp; Marketing" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_business_title" title="Fabric Business, Strategie &amp; Marketing" data-i18n="ui.prompt_studio.dept_fabric_business">Fabric Business &amp; Mktg</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">10</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Code, IT &amp; Cybersecurity')" data-cat="Fabric Code, IT &amp; Cybersecurity" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_code_title" title="Fabric Code, IT &amp; Cybersecurity" data-i18n="ui.prompt_studio.dept_fabric_code">Fabric Code &amp; IT</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">2</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Content, Copy &amp; Schreiben')" data-cat="Fabric Content, Copy &amp; Schreiben" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_content_title" title="Fabric Content, Copy &amp; Schreiben" data-i18n="ui.prompt_studio.dept_fabric_content">Fabric Content &amp; Copy</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">68</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Extraktion &amp; Wissensgewinnung')" data-cat="Fabric Extraktion &amp; Wissensgewinnung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_extraction_title" title="Fabric Extraktion &amp; Wissensgewinnung" data-i18n="ui.prompt_studio.dept_fabric_extraction">Fabric Extraktion</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">75</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Fabric Persönliche Entwicklung &amp; Bildung')" data-cat="Fabric Persönliche Entwicklung &amp; Bildung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_fabric_development_title" title="Fabric Persönliche Entwicklung &amp; Bildung" data-i18n="ui.prompt_studio.dept_fabric_development">Fabric Entwicklung</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">5</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Finanzen &amp; Controlling')" data-cat="Finanzen &amp; Controlling" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_finance" title="Finanzen &amp; Controlling" data-i18n="ui.prompt_studio.dept_finance">Finanzen &amp; Controlling</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">43</span>
            </button>
            <button data-legacy-click="filterSurePrompts('HR &amp; Mitarbeiterführung')" data-cat="HR &amp; Mitarbeiterführung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_hr_title" title="HR &amp; Mitarbeiterführung" data-i18n="ui.prompt_studio.dept_hr">HR &amp; Mitarbeiter</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">35</span>
            </button>
            <button data-legacy-click="filterSurePrompts('KI &amp; Automatisierung')" data-cat="KI &amp; Automatisierung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_ai" title="KI &amp; Automatisierung" data-i18n="ui.prompt_studio.dept_ai">KI &amp; Automatisierung</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">67</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Marketing &amp; Vertrieb')" data-cat="Marketing &amp; Vertrieb" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_marketing" title="Marketing &amp; Vertrieb" data-i18n="ui.prompt_studio.dept_marketing">Marketing &amp; Vertrieb</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">113</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Online-Business &amp; Funnels')" data-cat="Online-Business &amp; Funnels" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_online" title="Online-Business &amp; Funnels" data-i18n="ui.prompt_studio.dept_online">Online-Business &amp; Funnels</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">33</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Operations &amp; Prozesse')" data-cat="Operations &amp; Prozesse" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_operations" title="Operations &amp; Prozesse" data-i18n="ui.prompt_studio.dept_operations">Operations &amp; Prozesse</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">133</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Recherche &amp; Analyse')" data-cat="Recherche &amp; Analyse" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_research" title="Recherche &amp; Analyse" data-i18n="ui.prompt_studio.dept_research">Recherche &amp; Analyse</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">18</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Recht &amp; Compliance')" data-cat="Recht &amp; Compliance" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_legal" title="Recht &amp; Compliance" data-i18n="ui.prompt_studio.dept_legal">Recht &amp; Compliance</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">82</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Technik &amp; Entwicklung')" data-cat="Technik &amp; Entwicklung" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_tech" title="Technik &amp; Entwicklung" data-i18n="ui.prompt_studio.dept_tech">Technik &amp; Entwicklung</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">89</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Technik &amp; Projektmanagement')" data-cat="Technik &amp; Projektmanagement" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_tech_pm_title" title="Technik &amp; Projektmanagement" data-i18n="ui.prompt_studio.dept_tech_pm">Technik &amp; Projektmgmt</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">10</span>
            </button>
            <button data-legacy-click="filterSurePrompts('Video &amp; Medienproduktion')" data-cat="Video &amp; Medienproduktion" className="sp-cat-btn w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium border border-transparent bg-transparent text-[var(--foreground)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:text-black dark:text-[var(--foreground)] hover:shadow-2xs transition cursor-pointer flex items-center justify-between">
              <span className="truncate" data-i18n-title="ui.prompt_studio.dept_video_title" title="Video &amp; Medienproduktion" data-i18n="ui.prompt_studio.dept_video">Video &amp; Media</span>
              <span className="text-[10px] text-[var(--muted-foreground)] font-mono">17</span>
            </button>
          </div>
        </div>
        <div id="sp-list-container" className="w-[21%] min-w-[200px] max-w-[270px] shrink-0 border-r border-[var(--border)] p-2.5 flex flex-col min-h-0 bg-[var(--secondary)]/30">
          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)] px-1 mb-1.5 shrink-0 flex items-center justify-between">
            <span data-i18n="ui.prompt_studio.list_heading">Vorlagen</span>
            <span id="sp-cards-count-label" className="text-[var(--muted-foreground)] font-normal">--</span>
          </div>
          <div id="sp-list-loading" className="text-center py-10 text-xs text-[var(--muted-foreground)]">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-loader w-5 h-5 animate-spin mx-auto mb-2 text-black dark:text-[var(--foreground)]" data-lucide-rendered="loader"><path d="M12 2v4" /><path d="m16.2 7.8 2.9-2.9" /><path d="M18 12h4" /><path d="m16.2 16.2 2.9 2.9" /><path d="M12 18v4" /><path d="m4.9 19.1 2.9-2.9" /><path d="M2 12h4" /><path d="m4.9 4.9 2.9 2.9" /></svg>
            <span data-i18n="ui.prompt_studio.loading">Lade Vorlagen...</span>
          </div>
          <div id="sp-cards-wrapper" className="space-y-2 overflow-y-auto custom-scrollbar flex-1 pr-1"></div>
        </div>
        <div id="sp-form-panel" className="flex-1 min-w-[280px] border-r border-[var(--border)] p-3.5 flex flex-col min-h-0 overflow-y-auto custom-scrollbar bg-[var(--card)]">
          <div id="sp-form-empty" className="flex-1 flex flex-col items-center justify-center text-center text-[var(--muted-foreground)] py-16">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-12 h-12 text-[var(--foreground)] stroke-1 mb-3" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
            <p className="text-xs font-semibold text-[var(--muted-foreground)]" data-i18n="ui.prompt_studio.empty_title">Keine Vorlage ausgewählt</p>
            <p className="text-[11px] text-[var(--muted-foreground)] max-w-xs mt-1" data-i18n="ui.prompt_studio.form_empty_hint">Wähle links eine Vorlage oder SOP aus, um das Eingabeformular zu öffnen.</p>
          </div>
          <div id="sp-form-content" className="hidden space-y-3.5">
            <div className="border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2 mb-1">
                <span id="sp-detail-category" className="inline-block px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded-md bg-[var(--secondary)] text-red-700 border border-[var(--border)]">Kategorie</span>
                <button type="button" id="sp-detail-fav-btn" data-legacy-click="toggleCurrentSurePromptsFavorite()" className="p-1 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-amber-500 transition cursor-pointer" data-i18n-title="ui.prompt_studio.favorite_title" title="Als Favorit speichern / entfernen" aria-label="Als Favorit speichern / entfernen">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-star w-4 h-4" data-lucide-rendered="star"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" /></svg>
                </button>
              </div>
              <h3 id="sp-detail-title" className="text-base font-extrabold text-[var(--foreground)] truncate">Template Titel</h3>
              <p id="sp-detail-desc" className="text-xs text-[var(--muted-foreground)] mt-0.5 leading-relaxed">Beschreibung</p>
            </div>
            <div className="border border-red-100 rounded-2xl p-3 bg-[var(--secondary)]/20 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders-horizontal w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="sliders-horizontal"><path d="M10 5H3" /><path d="M12 19H3" /><path d="M14 3v4" /><path d="M16 17v4" /><path d="M21 12h-9" /><path d="M21 19h-5" /><path d="M21 5h-7" /><path d="M8 10v4" /><path d="M8 12H3" /></svg>
                  <span data-i18n="ui.prompt_studio.form_vars_title">Formular-Variablen</span>
                </span>
                <span data-i18n="ui.prompt_studio.optional_fields_hint" className="text-[10px] text-[var(--muted-foreground)] font-normal">Optionale leere Felder fallen weg</span>
              </div>
              <div id="sp-dynamic-fields-container" className="space-y-2.5"></div>
            </div>
            <div className="border border-[var(--border)] rounded-2xl p-3 bg-[var(--secondary)] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
                  <span data-i18n="ui.prompt_studio.attachments_title">Dateianhänge &amp; Dokumenten-Kontext</span>
                </span>
                <span id="sp-upload-char-count" className="text-[10px] text-[var(--muted-foreground)] font-mono">0 / 25.000 Zeichen</span>
              </div>
              <div id="sp-file-dropzone" data-legacy-click="document.getElementById('sp-file-input').click()" data-legacy-dragover="handleSpDragOver(event)" data-legacy-dragleave="handleSpDragLeave(event)" data-legacy-drop="handleSpDrop(event)" className="border-2 border-dashed border-[var(--border)] hover:border-red-500 bg-[var(--card)] hover:bg-[var(--secondary)]/20 rounded-xl p-3 text-center cursor-pointer transition flex flex-col items-center justify-center gap-1 group">
                <input type="file" id="sp-file-input" multiple accept=".pdf,.docx,.doc,.txt,.csv,.json,.md,.py,.js,.html,.yaml,.yml" data-legacy-change="handleSpFileSelect(event)" className="hidden" />
                <div className="p-1.5 rounded-full bg-[var(--secondary)] group-hover:bg-red-100 text-[var(--muted-foreground)] group-hover:text-black dark:text-[var(--foreground)] transition">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload-cloud w-4 h-4" data-lucide-rendered="upload-cloud"><path d="M12 13v8" /><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m8 17 4-4 4 4" /></svg>
                </div>
                <div className="text-[11px] font-semibold text-[var(--foreground)] group-hover:text-black dark:text-[var(--foreground)] transition">
                  <span data-i18n="ui.prompt_studio.drop_prefix">Dateien hier ablegen oder</span> <span className="underline" data-i18n="ui.prompt_studio.drop_action">auswählen</span>
                </div>
                <div className="text-[9.5px] text-[var(--muted-foreground)]">
                  <span data-i18n="ui.prompt_studio.drop_formats">PDF, DOCX, TXT, CSV, JSON, MD, PY (automatische Text-Extraktion)</span>
                </div>
              </div>
              <div id="sp-file-uploading" className="hidden flex items-center justify-center gap-2 py-1.5 text-xs text-black dark:text-[var(--foreground)] font-medium">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-loader w-3.5 h-3.5 animate-spin" data-lucide-rendered="loader"><path d="M12 2v4" /><path d="m16.2 7.8 2.9-2.9" /><path d="M18 12h4" /><path d="m16.2 16.2 2.9 2.9" /><path d="M12 18v4" /><path d="m4.9 19.1 2.9-2.9" /><path d="M2 12h4" /><path d="m4.9 4.9 2.9 2.9" /></svg>
                <span data-i18n="ui.prompt_studio.extracting">Extrahiere Dokumententext...</span>
              </div>
              <div id="sp-uploaded-files-list" className="space-y-1.5 empty:hidden"></div>
            </div>
            <div className="border border-[var(--border)] rounded-2xl p-3 bg-[var(--secondary)]/60 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                  <span data-i18n="ui.prompt_studio.advanced_title">Erweiterte Optionen &amp; Denk-Modi</span>
                </span>
                <button type="button" data-legacy-click="resetSurePromptsAdvancedOptions()" className="text-[10px] font-normal text-[var(--muted-foreground)] hover:text-black dark:text-[var(--foreground)] transition cursor-pointer" data-i18n="ui.prompt_studio.reset_advanced">Zurücksetzen</button>
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider" data-i18n="ui.prompt_studio.presets">Quick Presets</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" data-legacy-click="applySurePromptsPreset('analytical')" className="sp-preset-btn p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-md text-left transition cursor-pointer shadow-2xs group" data-preset="analytical">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)] group-hover:text-black dark:text-[var(--foreground)]">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-4 h-4 text-black dark:text-[var(--foreground)] shrink-0" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                      <span data-i18n="ui.prompt_studio.preset_analytical">Analytisch</span>
                    </div>
                    <p className="text-[9.5px] text-[var(--muted-foreground)] mt-0.5 leading-tight" data-i18n="ui.prompt_studio.preset_analytical_desc">Forschung, Analyse &amp; Daten</p>
                  </button>
                  <button type="button" data-legacy-click="applySurePromptsPreset('creative')" className="sp-preset-btn p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-md text-left transition cursor-pointer shadow-2xs group" data-preset="creative">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)] group-hover:text-black dark:text-[var(--foreground)]">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-palette w-4 h-4 text-black dark:text-[var(--foreground)] shrink-0" data-lucide-rendered="palette"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /></svg>
                      <span data-i18n="ui.prompt_studio.preset_creative">Kreativ</span>
                    </div>
                    <p className="text-[9.5px] text-[var(--muted-foreground)] mt-0.5 leading-tight" data-i18n="ui.prompt_studio.preset_creative_desc">Storytelling &amp; Inspiration</p>
                  </button>
                  <button type="button" data-legacy-click="applySurePromptsPreset('professional')" className="sp-preset-btn p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-md text-left transition cursor-pointer shadow-2xs group" data-preset="professional">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)] group-hover:text-black dark:text-[var(--foreground)]">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-briefcase w-4 h-4 text-black dark:text-[var(--foreground)] shrink-0" data-lucide-rendered="briefcase"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /><rect width={20} height={14} x="2" y="6" rx="2" /></svg>
                      <span data-i18n="ui.prompt_studio.preset_professional">Professionell</span>
                    </div>
                    <p className="text-[9.5px] text-[var(--muted-foreground)] mt-0.5 leading-tight" data-i18n="ui.prompt_studio.preset_professional_desc">Business, B2B &amp; Strategie</p>
                  </button>
                  <button type="button" data-legacy-click="applySurePromptsPreset('thorough')" className="sp-preset-btn p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-md text-left transition cursor-pointer shadow-2xs group" data-preset="thorough">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--foreground)] group-hover:text-black dark:text-[var(--foreground)]">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-bar-chart-2 w-4 h-4 text-black dark:text-[var(--foreground)] shrink-0" data-lucide-rendered="bar-chart-2"><path d="M5 21v-6" /><path d="M12 21V3" /><path d="M19 21V9" /></svg>
                      <span data-i18n="ui.prompt_studio.preset_thorough">Gründlich</span>
                    </div>
                    <p className="text-[9.5px] text-[var(--muted-foreground)] mt-0.5 leading-tight" data-i18n="ui.prompt_studio.preset_thorough_desc">Maximale Qualität &amp; Tiefe</p>
                  </button>
                </div>
              </div>
              <div className="space-y-1.5 pt-1 border-t border-[var(--border)]/60">
                <span className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider" data-i18n="ui.prompt_studio.thinking_title">Denk-Methodik</span>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-stepbystep" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_stepbystep">Schritt für Schritt denken</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-reasoning" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_reasoning">Begründung darlegen</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-perspectives" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_perspectives">Mehrere Perspektiven</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-systematic" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_systematic">Systematischer Ansatz</span>
                  </label>
                </div>
              </div>
              <div className="space-y-1.5 pt-1 border-t border-[var(--border)]/60">
                <span className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider" data-i18n="ui.prompt_studio.output_title">Ausgabe &amp; Techniken</span>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-confidence" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_confidence">Konfidenz-Rating</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-citations" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_citations">Zitate &amp; Quellen</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-cot" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_cot">Chain-of-Thought</span>
                  </label>
                  <label className="flex items-center gap-2 p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--card)] hover:border-[var(--border)] hover:shadow-sm cursor-pointer transition">
                    <input type="checkbox" id="sp-opt-roleplay" data-legacy-change="updateSurePromptLivePreview()" className="rounded text-black dark:text-[var(--foreground)] focus:ring-red-500" />
                    <span className="text-[var(--foreground)] leading-tight" data-i18n="ui.prompt_studio.opt_roleplay">Vertieftes Rollenspiel</span>
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <label htmlFor="sp-opt-examples-count" className="text-[var(--muted-foreground)]" data-i18n="ui.prompt_studio.examples_count">Anzahl Beispiele:</label>
                  <input type="number" id="sp-opt-examples-count" min="0" max="10" value="0" data-legacy-input="updateSurePromptLivePreview()" className="w-16 px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--card)] text-center font-mono focus:border-red-500" />
                </div>
              </div>
              <div className="space-y-2 pt-1 border-t border-[var(--border)]/60">
                <span className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider" data-i18n="ui.prompt_studio.context_title">Kontext &amp; Erfolgskriterien</span>
                <div className="space-y-1">
                  <label htmlFor="sp-opt-context" className="text-[10.5px] font-medium text-[var(--foreground)] block" data-i18n="ui.prompt_studio.label_context">Zusätzlicher Kontext / Vorwissen:</label>
                  <textarea id="sp-opt-context" rows={2} data-legacy-input="updateSurePromptLivePreview()" data-i18n-placeholder="ui.prompt_studio.ph_context" placeholder="Relevanter Hintergrund, Dokumente oder bisherige Konversation..." className="w-full text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-red-500 shadow-2xs resize-y"></textarea>
                </div>
                <div className="space-y-1">
                  <label htmlFor="sp-opt-examples" className="text-[10.5px] font-medium text-[var(--foreground)] block" data-i18n="ui.prompt_studio.label_examples">Beispiel-Ausgaben / Ziel-Stil:</label>
                  <textarea id="sp-opt-examples" rows={2} data-legacy-input="updateSurePromptLivePreview()" data-i18n-placeholder="ui.prompt_studio.ph_examples" placeholder="Beispiele für das gewünschte Format oder Stilistik..." className="w-full text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-red-500 shadow-2xs resize-y"></textarea>
                </div>
                <div className="space-y-1">
                  <label htmlFor="sp-opt-success" className="text-[10.5px] font-medium text-[var(--foreground)] block" data-i18n="ui.prompt_studio.label_success">Erfolgskriterien &amp; Gütemaßstab:</label>
                  <textarea id="sp-opt-success" rows={2} data-legacy-input="updateSurePromptLivePreview()" data-i18n-placeholder="ui.prompt_studio.ph_success" placeholder="Woran wird ein erfolgreiches Ergebnis gemessen (Definition of Done)..." className="w-full text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-red-500 shadow-2xs resize-y"></textarea>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="sp-preview-panel" className="flex-1 min-w-[280px] p-3.5 flex flex-col min-h-0 bg-[var(--secondary)]/40">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]/80 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-[var(--foreground)] uppercase tracking-wide flex items-center gap-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg>
                <span data-i18n="ui.prompt_studio.preview_live">Live-Vorschau</span>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="text-[11px] font-mono text-[var(--muted-foreground)]" id="sp-preview-stats">
                <span data-i18n="ui.prompt_studio.preview_stats_ready">Einsatzbereit</span>
              </div>
              <button type="button" data-legacy-click="copySurePromptPreview(this)" className="px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer shadow-xs bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] flex items-center gap-1.5" data-i18n-title="ui.prompt_studio.prompt_copy_title" title="Prompt kopieren">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                <span data-i18n="ui.prompt_studio.copy">Kopieren</span>
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 pt-2.5 flex flex-col relative group">
            <pre id="sp-live-preview" className="flex-1 min-h-0 whitespace-pre-wrap font-mono text-[11px] text-[var(--foreground)] bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 pr-12 overflow-y-auto custom-scrollbar leading-relaxed shadow-2xs"></pre>
            <button type="button" data-legacy-click="copySurePromptPreview(this)" className="absolute top-4 right-3 p-1.5 rounded-lg bg-[var(--card)]/90 hover:bg-[var(--secondary)] border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] shadow-xs transition opacity-70 group-hover:opacity-100 flex items-center gap-1 text-[11px] font-mono cursor-pointer z-10" data-i18n-title="ui.prompt_studio.prompt_copy_text_title" title="Prompt-Text kopieren" aria-label="Prompt-Text kopieren">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
