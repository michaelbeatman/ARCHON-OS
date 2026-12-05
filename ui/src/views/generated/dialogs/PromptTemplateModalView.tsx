// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function PromptTemplateModalView() {
  return (
    <>
<div id="prompt-template-modal" role="dialog" aria-modal="true" data-legacy-click="if(event.target === this) closePromptTemplateModal()" className="fixed inset-0 flex items-center justify-center p-3 sm:p-6 hidden animate-in fade-in duration-200 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="prompt-template-modal-heading-06asj">
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl w-[72vw] max-w-6xl max-h-[88vh] min-w-[700px] flex flex-col overflow-hidden text-[var(--foreground)] font-sans">
      <div className="p-4 sm:p-5 border-b border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-black dark:text-[var(--foreground)] shrink-0 shadow-xs">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-5 h-5" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--foreground)] flex items-center gap-2" id="prompt-template-modal-heading-06asj">
              <span data-i18n="ui.prompt_studio.title">Fabric Prompt-Studio &amp; SOP-Muster</span>
              <span id="tpl-count-badge" className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">255+ Muster</span>
            </h2>
            <p data-i18n="ui.prompt_studio.subtitle" className="text-xs text-[var(--muted-foreground)] truncate">Spezialisierte System-Patterns, Analyseroutinen &amp; SOPs auf Deutsch mit Live-Variablen</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-legacy-click="togglePromptTemplateCreateForm()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] hover:border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer shadow-sm hover:shadow-md" data-i18n-title="ui.prompt_studio.create_title" title="Eigene Vorlage erstellen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            <span data-i18n="ui.prompt_studio.create" id="tpl-create-btn-label">Neue Vorlage</span>
          </button>
          <button type="button" data-legacy-click="closePromptTemplateModal()" className="p-2 rounded-xl border border-[var(--border)] hover:border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition cursor-pointer shadow-sm" data-i18n-title="ui.common.close" title="Schließen" aria-label="Schließen">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </button>
        </div>
      </div>
      <div className="px-4 py-3 border-b border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between gap-3 overflow-x-auto shrink-0 custom-scrollbar">
        <div id="tpl-category-tabs" className="flex items-center gap-2">
          <button data-legacy-click="filterPromptTemplates('Favoriten')" data-cat="Favoriten" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-bold border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 shadow-xs flex items-center gap-1 transition cursor-pointer shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-star w-3.5 h-3.5 text-amber-500 fill-amber-400" data-lucide-rendered="star"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" /></svg>
            <span data-i18n="ui.prompt_studio.favorites">Favoriten</span>
            <span id="tpl-fav-count" className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-200/70 text-amber-900 font-mono">0</span>
          </button>
          <button data-i18n="ui.prompt_studio.filter_all" data-legacy-click="filterPromptTemplates('all')" data-cat="all" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-bold border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-sm hover:shadow-md transition cursor-pointer shrink-0">Alle (255+)</button>
          <button data-i18n="ui.prompt_studio.cat_analysis" data-legacy-click="filterPromptTemplates('Analyse &amp; Research')" data-cat="Analyse &amp; Research" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Analyse &amp; Research</button>
          <button data-i18n="ui.prompt_studio.cat_extraction" data-legacy-click="filterPromptTemplates('Extraktion &amp; Wissensgewinnung')" data-cat="Extraktion &amp; Wissensgewinnung" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Extraktion &amp; Wissen</button>
          <button data-i18n="ui.prompt_studio.cat_content" data-legacy-click="filterPromptTemplates('Content, Copy &amp; Schreiben')" data-cat="Content, Copy &amp; Schreiben" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Content &amp; Schreiben</button>
          <button data-i18n="ui.prompt_studio.cat_code" data-legacy-click="filterPromptTemplates('Code, IT &amp; Cybersecurity')" data-cat="Code, IT &amp; Cybersecurity" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Code &amp; IT</button>
          <button data-i18n="ui.prompt_studio.cat_business" data-legacy-click="filterPromptTemplates('Business, Strategie &amp; Marketing')" data-cat="Business, Strategie &amp; Marketing" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Business &amp; Strategie</button>
          <button data-i18n="ui.prompt_studio.cat_education" data-legacy-click="filterPromptTemplates('Persönliche Entwicklung &amp; Bildung')" data-cat="Persönliche Entwicklung &amp; Bildung" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Bildung &amp; Coaching</button>
          <button data-i18n="ui.prompt_studio.cat_media" data-legacy-click="filterPromptTemplates('Audio, Video &amp; Medien')" data-cat="Audio, Video &amp; Medien" className="tpl-cat-btn px-3 py-1.5 rounded-xl text-xs font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:text-black dark:text-[var(--foreground)] hover:border-indigo-300 shadow-xs hover:shadow-md transition cursor-pointer shrink-0">Audio &amp; Video</button>
        </div>
        <div className="relative w-64 shrink-0">
          <input type="text" id="tpl-search-input" data-legacy-input="searchPromptTemplates(this.value)" data-i18n-placeholder="ui.prompt_studio.search_placeholder" placeholder="255+ Muster durchsuchen..." className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--card)] border border-[var(--border)] rounded-xl text-[var(--foreground)] focus:outline-none focus:border-indigo-500 shadow-xs" />
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 text-[var(--muted-foreground)] absolute left-2.5 top-2.5" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
        </div>
      </div>
      <div className="flex-1 flex overflow-hidden min-h-[380px]">
        <div id="tpl-list-container" className="w-1/3 border-r border-[var(--border)] p-3 overflow-y-auto space-y-2 custom-scrollbar bg-[var(--secondary)]">
          <div id="tpl-list-loading" className="text-center py-10 text-xs text-[var(--muted-foreground)]">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-loader w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" data-lucide-rendered="loader"><path d="M12 2v4" /><path d="m16.2 7.8 2.9-2.9" /><path d="M18 12h4" /><path d="m16.2 16.2 2.9 2.9" /><path d="M12 18v4" /><path d="m4.9 19.1 2.9-2.9" /><path d="M2 12h4" /><path d="m4.9 4.9 2.9 2.9" /></svg>
            <span data-i18n="ui.prompt_studio.loading">Lade Vorlagen...</span>
          </div>
          <div id="tpl-cards-wrapper" className="space-y-2"></div>
        </div>
        <div id="tpl-preview-panel" className="w-2/3 flex flex-col p-4 overflow-y-auto custom-scrollbar bg-[var(--card)]">
          <div id="tpl-empty-hint" className="flex-1 flex flex-col items-center justify-center text-center text-[var(--muted-foreground)] py-16">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-12 h-12 text-[var(--foreground)] stroke-1 mb-3" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
            <p data-i18n="ui.prompt_studio.empty_title" className="text-xs font-semibold text-[var(--muted-foreground)]">Keine Vorlage ausgewählt</p>
            <p data-i18n="ui.prompt_studio.empty_hint" className="text-[11px] text-[var(--muted-foreground)] max-w-xs mt-1">Wähle links eine strukturierte Vorlage aus oder erstelle ein eigenes Standard-Muster.</p>
          </div>
          <div id="tpl-detail-content" className="hidden flex-1 flex flex-col space-y-3">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span data-i18n="ui.prompt_studio.detail_category" id="tpl-detail-category" className="inline-block px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded-md bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">Kategorie</span>
                  <button type="button" id="tpl-detail-fav-btn" data-legacy-click="toggleCurrentFavorite()" className="p-1 rounded-md hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-amber-500 transition cursor-pointer" data-i18n-title="ui.prompt_studio.favorite_title" title="Als Favorit speichern / entfernen" aria-label="Als Favorit speichern / entfernen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-star w-4 h-4" data-lucide-rendered="star"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" /></svg>
                  </button>
                </div>
                <h3 id="tpl-detail-title" className="text-base font-extrabold text-[var(--foreground)] truncate">Template Titel</h3>
                <p id="tpl-detail-desc" className="text-xs text-[var(--muted-foreground)] mt-0.5 leading-relaxed line-clamp-2">Zweck &amp; Beschreibung</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" data-legacy-click="copyCurrentTemplateToClipboard()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] hover:border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer shadow-xs" data-i18n-title="ui.prompt_studio.copy_title" title="In die Zwischenablage kopieren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3.5 h-3.5" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
                  <span data-i18n="ui.prompt_studio.copy" id="tpl-copy-label">Kopieren</span>
                </button>
                <button type="button" id="tpl-apply-btn" data-legacy-click="applySelectedPromptTemplate()" className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-[var(--secondary)] text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer shadow-sm hover:shadow-md">
                  <span data-i18n="ui.prompt_studio.use_in_chat">In Chat übernehmen</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-corner-down-left w-3.5 h-3.5" data-lucide-rendered="corner-down-left"><path d="M20 4v7a4 4 0 0 1-4 4H4" /><path d="m9 10-5 5 5 5" /></svg>
                </button>
              </div>
            </div>
            <div id="tpl-vars-container" className="border border-indigo-100 rounded-2xl p-3.5 bg-[var(--secondary)]/40 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-indigo-900 uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders-horizontal w-3.5 h-3.5 text-black dark:text-[var(--foreground)]" data-lucide-rendered="sliders-horizontal"><path d="M10 5H3" /><path d="M12 19H3" /><path d="M14 3v4" /><path d="M16 17v4" /><path d="M21 12h-9" /><path d="M21 19h-5" /><path d="M21 5h-7" /><path d="M8 10v4" /><path d="M8 12H3" /></svg>
                  <span data-i18n="ui.prompt_studio.vars_title">Eingabe &amp; Variablen</span>
                </span>
                <span data-i18n="ui.prompt_studio.vars_live_note" className="text-[10px] text-black dark:text-[var(--foreground)] font-normal lowercase">Live in deutschen Prompt integriert</span>
              </div>
              <div>
                <label className="block text-[10.5px] font-bold text-[var(--foreground)] uppercase mb-1 flex items-center gap-1">
                  <span data-i18n="ui.prompt_studio.var_context_label">1. Zu analysierender Inhalt / Text / Code</span>
                  <span className="text-rose-500">*</span>
                </label>
                <textarea id="tpl-var-context" rows={4} data-legacy-input="updateLivePromptPreview()" data-i18n-placeholder="ui.prompt_studio.var_context_placeholder" placeholder="Füge hier den Quelltext, die Fragestellung, das Paper, Transkript oder den zu verarbeitenden Code ein..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl p-2.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-indigo-500 shadow-2xs font-sans leading-relaxed resize-y"></textarea>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label data-i18n="ui.prompt_studio.var_focus_label" className="block text-[10.5px] font-bold text-[var(--foreground)] uppercase mb-1">2. Besonderer Schwerpunkt / Frage (Optional)</label>
                  <input type="text" id="tpl-var-focus" data-legacy-input="updateLivePromptPreview()" data-i18n-placeholder="ui.prompt_studio.var_focus_placeholder" placeholder="z. B. Fokus auf Sicherheitslücken oder ROI..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:border-indigo-500 shadow-2xs" />
                </div>
                <div>
                  <label data-i18n="ui.prompt_studio.var_format_label" className="block text-[10.5px] font-bold text-[var(--foreground)] uppercase mb-1">3. Gewünschtes Ausgabeformat</label>
                  <select id="tpl-var-style" data-legacy-change="updateLivePromptPreview()" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] focus:outline-none focus:border-indigo-500 shadow-2xs">
                    <option data-i18n="ui.prompt_studio.format_report" value="Ausführlicher strukturierter Analysebericht">Ausführlicher Analysebericht</option>
                    <option data-i18n="ui.prompt_studio.format_summary" value="Kompaktes Executive Summary mit Handlungsempfehlungen">Kompaktes Executive Summary</option>
                    <option data-i18n="ui.prompt_studio.format_bullets" value="Übersichtliche Bullet-Point Liste">Bullet-Points / Stichpunkte</option>
                    <option data-i18n="ui.prompt_studio.format_steps" value="Schritt-für-Schritt Umsetzungsanleitung">Schritt-für-Schritt Anleitung</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="border border-[var(--border)] rounded-2xl p-3.5 bg-[var(--secondary)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--foreground)] uppercase tracking-wide">
                <span className="flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-eye w-3.5 h-3.5 text-[var(--muted-foreground)]" data-lucide-rendered="eye"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></svg>
                  <span data-i18n="ui.template_editor.preview_title">Vorschau: Fertig assembliertes deutsches Prompt-Muster</span>
                </span>
                <span className="text-[10px] text-emerald-600 font-bold" data-i18n="ui.template_editor.preview_ready">● Bereit für Chat &amp; 5-Wege-Button</span>
              </div>
              <pre id="tpl-live-preview" className="whitespace-pre-wrap font-mono text-[11px] text-[var(--foreground)] bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 max-h-48 overflow-y-auto custom-scrollbar leading-relaxed"></pre>
            </div>
          </div>
          <div id="tpl-create-form" className="hidden flex-1 flex flex-col space-y-3">
            <div className="border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-bold text-[var(--foreground)]" data-i18n="ui.template_editor.create_title">Neue Prompt-Vorlage anlegen</h3>
              <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="ui.template_editor.create_hint">Erstelle ein wiederverwendbares 5-Felder-Template mit Phrasenverbot.</p>
            </div>
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_category">Kategorie</label>
                  <select id="new-tpl-cat" className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs font-semibold focus:border-indigo-500">
                    <option value="Strategie &amp; Business" data-i18n="ui.template_editor.cat_strategy">Strategie &amp; Business</option>
                    <option value="Marketing &amp; Outreach" data-i18n="ui.template_editor.cat_marketing">Marketing &amp; Outreach</option>
                    <option value="Governance &amp; Recht" data-i18n="ui.template_editor.cat_governance">Governance &amp; Recht</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_template_title">Titel der Vorlage</label>
                  <input type="text" id="new-tpl-title" data-i18n-placeholder="ui.template_editor.ph_template_title" placeholder="z.B. Wettbewerbs-Benchmarking" className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_role">1. Rolle</label>
                <input type="text" id="new-tpl-rolle" data-i18n-placeholder="ui.template_editor.ph_role" placeholder="z.B. Executive Decision Architect" className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500" />
              </div>
              <div>
                <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_goal">2. Ziel</label>
                <input type="text" id="new-tpl-ziel" data-i18n-placeholder="ui.template_editor.ph_goal" placeholder="Konkrete Zieldefinition..." className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500" />
              </div>
              <div>
                <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_sop">3. SOP (Arbeitsschritte)</label>
                <textarea id="new-tpl-sop" rows={3} data-i18n-placeholder="ui.template_editor.ph_sop" placeholder="1. Schritt...
2. Schritt..." className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500 resize-none"></textarea>
              </div>
              <div>
                <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_restrictions">4. Restriktionen (Phrasenverbot)</label>
                <textarea id="new-tpl-restriktionen" rows={2} data-i18n-placeholder="ui.template_editor.ph_restrictions" placeholder="- Phrasenverbot: Keine Begrüßungsfloskeln, kein 'Gerne helfe ich'..." className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500 resize-none"></textarea>
              </div>
              <div>
                <label className="block font-bold text-[10.5px] text-[var(--muted-foreground)] uppercase mb-1" data-i18n="ui.template_editor.field_artifact">5. Ausgabe-Artefakt</label>
                <input type="text" id="new-tpl-artefakt" data-i18n-placeholder="ui.template_editor.ph_artifact" placeholder="z.B. Markdown-Dokument unter /opt/data/obsidian/Projects/..." className="w-full bg-[var(--secondary)] border border-[var(--border)] rounded-lg p-2 text-xs focus:border-indigo-500" />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" data-legacy-click="togglePromptTemplateCreateForm()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[var(--muted-foreground)] text-xs font-semibold hover:bg-[var(--secondary)]" data-i18n="ui.template_editor.cancel">Abbrechen</button>
                <button type="button" data-legacy-click="submitNewPromptTemplate()" className="px-4 py-1.5 rounded-lg bg-zinc-900 text-[var(--foreground)] dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 text-xs font-bold shadow-xs" data-i18n="ui.template_editor.save">Vorlage speichern</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
