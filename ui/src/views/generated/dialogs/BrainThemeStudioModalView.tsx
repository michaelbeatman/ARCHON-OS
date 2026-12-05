// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function BrainThemeStudioModalView() {
  return (
    <>
<div id="brain-theme-studio-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-200 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="brain-theme-studio-modal-heading-fg1fo">
    <div className="bg-[var(--card-bg)] text-[var(--text-primary)] border border-cyan-500/40 rounded-2xl p-6 w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden space-y-4">
      <div className="flex items-center justify-between border-b theme-border-strong pb-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-5 h-5" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
          </div>
          <div>
            <h3 data-i18n="ui.theme_studio.title" className="text-sm font-bold uppercase text-primary-custom tracking-wider flex items-center gap-2" id="brain-theme-studio-modal-heading-fg1fo">Visual Studio &amp; Parameter Control</h3>
            <p className="text-[11px] text-muted-custom" data-i18n="ui.theme_studio.subtitle">Passe Sphären-Größen, Wiki-Sichtbarkeit, 3D-Textfarben, Dynamik und das Quartz Obsidian Theme live an.</p>
          </div>
        </div>
        <button data-legacy-click="closeBrainThemeStudioModal()" className="text-muted-custom hover:text-primary-custom p-1.5 rounded-lg hover:bg-neutral-800/30 transition cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="flex border-b theme-border gap-2 shrink-0 select-none">
        <button data-legacy-click="setBrainStudioTab('galaxy')" id="btn-studio-tab-galaxy" className="py-2 px-4 text-xs font-bold border-b-2 border-cyan-500 text-cyan-400 bg-cyan-500/10 rounded-t-lg transition flex items-center gap-2 cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
          <span data-i18n="ui.theme_studio.tab_galaxy">🌌 3D Sphären, Wiki &amp; Kosmos Parameter</span>
        </button>
        <button data-legacy-click="setBrainStudioTab('quartz')" id="btn-studio-tab-quartz" className="py-2 px-4 text-xs font-medium border-b-2 border-transparent text-muted-custom hover:text-primary-custom rounded-t-lg transition flex items-center gap-2 cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-book-open w-3.5 h-3.5" data-lucide-rendered="book-open"><path d="M12 5v16" /><path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" /></svg>
          <span data-i18n="ui.theme_studio.tab_quartz">📚 Quartz Obsidian Garden Theme &amp; Textfarben</span>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto space-y-5 pr-1 custom-scrollbar">
        <div id="studio-pane-galaxy" className="space-y-5 text-xs">
          <div className="space-y-2">
            <label className="block font-bold text-primary-custom uppercase tracking-wider text-[11px]" data-i18n="ui.theme_studio.presets_title">Farb- &amp; Theme Presets</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <button data-legacy-click="applyGalaxyPreset('deep_space')" className="p-2.5 rounded-xl border theme-border hover:border-cyan-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-300" data-i18n="ui.theme_studio.preset_deep_space">🌌 Deep Space</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#38bdf8]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#22c55e]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#eab308]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_deep_space_desc">Dunkler Kosmos &amp; Leuchtfarben</span>
              </button>
              <button data-legacy-click="applyGalaxyPreset('cyberpunk')" className="p-2.5 rounded-xl border theme-border hover:border-rose-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-rose-400" data-i18n="ui.theme_studio.preset_cyberpunk">🟣 Cyberpunk</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#f43f5e]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#facc15]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#06b6d4]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_cyberpunk_desc">Magenta, Electric Cyan &amp; Gelb</span>
              </button>
              <button data-legacy-click="applyGalaxyPreset('matrix')" className="p-2.5 rounded-xl border theme-border hover:border-emerald-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-400" data-i18n="ui.theme_studio.preset_matrix">🟢 Matrix</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#10b981]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#059669]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_matrix_desc">Phosphor-Matrixgrün</span>
              </button>
              <button data-legacy-click="applyGalaxyPreset('solar')" className="p-2.5 rounded-xl border theme-border hover:border-amber-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-400" data-i18n="ui.theme_studio.preset_solar">☀️ Solar Gold</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#f59e0b]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#ea580c]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_solar_desc">Gold &amp; Sonnenflammen</span>
              </button>
              <button data-legacy-click="applyGalaxyPreset('obsidian')" className="p-2.5 rounded-xl border theme-border hover:border-slate-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--foreground)]" data-i18n="ui.theme_studio.preset_obsidian">🌑 Obsidian</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#94a3b8]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#cbd5e1]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_obsidian_desc">Dezentes Graphit &amp; Pastell</span>
              </button>
              <button data-legacy-click="applyGalaxyPreset('crimson')" className="p-2.5 rounded-xl border theme-border hover:border-red-400 bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-red-500" data-i18n="ui.theme_studio.preset_crimson">🔴 Archon Crimson</span>
                  <div className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#ef233c]"></span>
                    <span className="w-2 h-2 rounded-full bg-[#e2e8f0]"></span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.preset_crimson_desc">Archon Rot &amp; Polarweiß</span>
              </button>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-4 h-4 text-cyan-400" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg> <span data-i18n="ui.theme_studio.spheres_title">Sphären-Kategorien &amp; Wiki-Kontrolle (Größe, Farbe &amp; An/Aus)</span>
              </h4>
              <span className="text-[10px] text-muted-custom" data-i18n="ui.theme_studio.spheres_hint">Schalte Wiki-Sphären aus oder passe Kugelgrößen individuell an</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-sky-400 text-xs">
                    <input type="checkbox" id="cat-vis-vault_note" checked data-legacy-change="toggleCategoryVisibility('vault_note', this.checked)" className="w-4 h-4 rounded accent-sky-500 cursor-pointer" />
                    <span data-i18n="ui.theme_studio.cat_wiki">📄 Wiki / Vault Docs Sphären</span>
                  </label>
                  <input type="color" id="cat-color-vault_note" value="#06b6d4" data-legacy-change="updateCategoryColor('vault_note', this.value)" className="w-6 h-6 rounded border theme-border cursor-pointer p-0" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted-custom" data-i18n="ui.theme_studio.size_wiki">Wiki-Sphären Größe:</span>
                    <span id="label-cat-size-vault_note" className="font-mono text-sky-400 font-bold">3.5</span>
                  </div>
                  <input type="range" id="cat-size-vault_note" min="0.5" max="15.0" step="0.5" value="3.5" data-legacy-input="updateCategorySize('vault_note', this.value)" className="w-full cursor-pointer accent-sky-400" />
                </div>
              </div>
              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-400 text-xs">
                    <input type="checkbox" id="cat-vis-agent" checked data-legacy-change="toggleCategoryVisibility('agent', this.checked)" className="w-4 h-4 rounded accent-emerald-500 cursor-pointer" />
                    <span data-i18n="ui.theme_studio.cat_agent">🤖 Agenten-Sphären</span>
                  </label>
                  <input type="color" id="cat-color-agent" value="#22c55e" data-legacy-change="updateCategoryColor('agent', this.value)" className="w-6 h-6 rounded border theme-border cursor-pointer p-0" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted-custom" data-i18n="ui.theme_studio.size_agent">Agenten-Sphären Größe:</span>
                    <span id="label-cat-size-agent" className="font-mono text-emerald-400 font-bold">6.0</span>
                  </div>
                  <input type="range" id="cat-size-agent" min="1.0" max="20.0" step="0.5" value="6.0" data-legacy-input="updateCategorySize('agent', this.value)" className="w-full cursor-pointer accent-emerald-400" />
                </div>
              </div>
              <div className="p-3 rounded-xl border border-purple-500/30 bg-purple-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-purple-400 text-xs">
                    <input type="checkbox" id="cat-vis-skill" checked data-legacy-change="toggleCategoryVisibility('skill', this.checked)" className="w-4 h-4 rounded accent-purple-500 cursor-pointer" />
                    <span data-i18n="ui.theme_studio.cat_skill">⚡ Skill-Sphären</span>
                  </label>
                  <input type="color" id="cat-color-skill" value="#a855f7" data-legacy-change="updateCategoryColor('skill', this.value)" className="w-6 h-6 rounded border theme-border cursor-pointer p-0" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted-custom" data-i18n="ui.theme_studio.size_skill">Skill-Sphären Größe:</span>
                    <span id="label-cat-size-skill" className="font-mono text-purple-400 font-bold">4.0</span>
                  </div>
                  <input type="range" id="cat-size-skill" min="0.5" max="15.0" step="0.5" value="4.0" data-legacy-input="updateCategorySize('skill', this.value)" className="w-full cursor-pointer accent-purple-400" />
                </div>
              </div>
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-400 text-xs">
                    <input type="checkbox" id="cat-vis-personalakte" checked data-legacy-change="toggleCategoryVisibility('personalakte', this.checked)" className="w-4 h-4 rounded accent-amber-500 cursor-pointer" />
                    <span data-i18n="ui.theme_studio.cat_personnel">📋 Personalakten-Sphären</span>
                  </label>
                  <input type="color" id="cat-color-personalakte" value="#eab308" data-legacy-change="updateCategoryColor('personalakte', this.value)" className="w-6 h-6 rounded border theme-border cursor-pointer p-0" />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-muted-custom" data-i18n="ui.theme_studio.size_personnel">Personalakten-Größe:</span>
                    <span id="label-cat-size-personalakte" className="font-mono text-amber-400 font-bold">5.0</span>
                  </div>
                  <input type="range" id="cat-size-personalakte" min="0.5" max="15.0" step="0.5" value="5.0" data-legacy-input="updateCategorySize('personalakte', this.value)" className="w-full cursor-pointer accent-amber-400" />
                </div>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-type w-3.5 h-3.5 text-cyan-400" data-lucide-rendered="type"><path d="M12 4v16" /><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" /><path d="M9 20h6" /></svg> <span data-i18n="ui.theme_studio.text_section_title">3D Textfarben &amp; Beschriftung</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.label_tooltip_color">Tooltip Textfarbe</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="param-galaxy-text-color" value="#ffffff" data-legacy-change="updateGalaxyTextColor(this.value)" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="hex-galaxy-text-color" value="#ffffff" data-legacy-input="updateGalaxyTextColor(this.value)" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.label_tooltip_bg">Tooltip Hintergrund</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="param-galaxy-tooltip-bg" value="#0f172a" data-legacy-change="updateGalaxyTooltipBg(this.value)" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="hex-galaxy-tooltip-bg" value="#0f172a" data-legacy-input="updateGalaxyTooltipBg(this.value)" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.label_canvas_bg">Canvas Hintergrund</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="param-galaxy-bg-color" value="#030712" data-legacy-change="updateGalaxySetting('bgColor', this.value)" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="hex-galaxy-bg-color" value="#030712" data-legacy-input="updateGalaxySetting('bgColor', this.value)" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-amber-400" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="ui.theme_studio.particles_title">Partikel &amp; Datenfluss</span>
              </h4>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-muted-custom" data-i18n="ui.theme_studio.label_particles">Partikel-Dichte (Anzahl / Link)</span>
                  <span id="label-galaxy-particles" className="font-mono text-cyan-400 font-bold">2</span>
                </div>
                <input type="range" id="param-galaxy-particles" min="0" max="6" step="1" value="2" data-legacy-input="updateGalaxySetting('particles', this.value)" className="w-full cursor-pointer accent-cyan-400" />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-muted-custom" data-i18n="ui.theme_studio.label_speed">Partikel-Geschwindigkeit</span>
                  <span id="label-galaxy-speed" className="font-mono text-cyan-400 font-bold">0.006</span>
                </div>
                <input type="range" id="param-galaxy-speed" min="0.001" max="0.03" step="0.001" value="0.006" data-legacy-input="updateGalaxySetting('speed', this.value)" className="w-full cursor-pointer accent-cyan-400" />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-muted-custom" data-i18n="ui.theme_studio.label_part_width">Partikel-Breite</span>
                  <span id="label-galaxy-part-width" className="font-mono text-cyan-400 font-bold">1.8</span>
                </div>
                <input type="range" id="param-galaxy-part-width" min="0.5" max="5.0" step="0.1" value="1.8" data-legacy-input="updateGalaxySetting('partWidth', this.value)" className="w-full cursor-pointer accent-cyan-400" />
              </div>
            </div>
            <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-globe w-3.5 h-3.5 text-cyan-400" data-lucide-rendered="globe"><circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" /></svg> <span data-i18n="ui.theme_studio.edges_title">Kanten, Kamera &amp; Dynamik</span>
              </h4>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-muted-custom" data-i18n="ui.theme_studio.label_link_width">Kanten-Breite (Linienstärke)</span>
                  <span id="label-galaxy-link-width" className="font-mono text-cyan-400 font-bold">1.0</span>
                </div>
                <input type="range" id="param-galaxy-link-width" min="0.5" max="4.0" step="0.5" value="1.0" data-legacy-input="updateGalaxySetting('linkWidth', this.value)" className="w-full cursor-pointer accent-cyan-400" />
              </div>
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-muted-custom" data-i18n="ui.theme_studio.label_rotate_speed">Auto-Rotations-Geschwindigkeit</span>
                  <span id="label-galaxy-rotate-speed" className="font-mono text-cyan-400 font-bold">0.6</span>
                </div>
                <input type="range" id="param-galaxy-rotate-speed" min="0.0" max="3.0" step="0.1" value="0.6" data-legacy-input="updateGalaxySetting('rotateSpeed', this.value)" className="w-full cursor-pointer accent-cyan-400" />
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end pt-1">
            <button data-legacy-click="resetGalaxyDefaults()" className="text-xs text-muted-custom hover:text-rose-400 underline cursor-pointer">
              <span data-i18n="ui.theme_studio.reset_defaults">Standardwerte wiederherstellen</span>
            </button>
          </div>
        </div>
        <div id="studio-pane-quartz" className="hidden space-y-5 text-xs">
          <p className="text-muted-custom text-[11px]" data-i18n="ui.theme_studio.quartz_intro">Konfiguriere hier alle visuellen Parameter, Textfarben und Schriftarten der Quartz Obsidian Digital Garden Engine (quartz.config.default.yaml).</p>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-type w-3.5 h-3.5 text-amber-400" data-lucide-rendered="type"><path d="M12 4v16" /><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" /><path d="M9 20h6" /></svg> <span data-i18n="ui.theme_studio.quartz_general_title">Allgemeine Einstellungen</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_page_title">Seitentitel (Page Title)</label>
                <input type="text" id="quartz-cfg-page-title" value="Archon OS - Digital Knowledge Vault" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none font-sans" />
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_page_title_suffix">Titel-Suffix (Page Title Suffix)</label>
                <input type="text" id="quartz-cfg-page-suffix" placeholder=" | Archon OS" value=" | Archon OS" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none font-sans" />
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-feather w-3.5 h-3.5 text-purple-400" data-lucide-rendered="feather"><path d="M14.086 18.412A2 2 0 0112.67 19H5v-7.672a2 2 0 01.586-1.414L11.75 3.75a6 6 0 118.49 8.49z" /><path d="M16 8 2 22" /><path d="M17.488 15H9" /></svg> <span data-i18n="ui.theme_studio.quartz_typography_title">Typografie (Google Fonts)</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_font_headers">Überschriften Font</label>
                <select id="quartz-cfg-font-header" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none cursor-pointer">
                  <option value="Outfit" selected>Outfit</option>
                  <option value="Cinzel">Cinzel (Archon OS)</option>
                  <option value="Schibsted Grotesk">Schibsted Grotesk</option>
                  <option value="Montserrat">Montserrat</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Inter">Inter</option>
                  <option value="Playfair Display">Playfair Display</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_font_body">Fließtext Font</label>
                <select id="quartz-cfg-font-body" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none cursor-pointer">
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Source Sans Pro">Source Sans Pro</option>
                  <option value="Inter">Inter</option>
                  <option value="Outfit" selected>Outfit</option>
                  <option value="Montserrat">Montserrat</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_font_code">Code / Monospace Font</label>
                <select id="quartz-cfg-font-code" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none cursor-pointer">
                  <option value="JetBrains Mono">JetBrains Mono</option>
                  <option value="IBM Plex Mono">IBM Plex Mono</option>
                  <option value="Fira Code">Fira Code</option>
                </select>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5 text-amber-400" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg> <span data-i18n="ui.theme_studio.quartz_presets_title">Quartz 1-Click Farbschemas</span>
              </h4>
              <span className="text-[10px] text-muted-custom font-mono" data-i18n="ui.theme_studio.quartz_presets_hint">Schnellvorlagen</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button type="button" data-legacy-click="applyQuartzPreset('light')" className="p-2.5 rounded-lg border border-slate-300 bg-white hover:border-cyan-500 transition text-left cursor-pointer shadow-sm group">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs" data-i18n="ui.theme_studio.quartz_preset_light">☀️ Heller Modus</div>
                <div className="text-[10px] text-slate-500 mt-1" data-i18n="ui.theme_studio.quartz_preset_light_desc">Klares Weiß &amp; dunkler Text</div>
              </button>
              <button type="button" data-legacy-click="applyQuartzPreset('dark')" className="p-2.5 rounded-lg border border-[var(--border)] bg-slate-900 hover:border-cyan-500 transition text-left cursor-pointer shadow-sm group">
                <div className="flex items-center gap-1.5 font-bold text-slate-100 text-xs" data-i18n="ui.theme_studio.quartz_preset_dark">🌙 Dunkler Kosmos</div>
                <div className="text-[10px] text-slate-400 mt-1" data-i18n="ui.theme_studio.quartz_preset_dark_desc">Dark Slate &amp; Cyan Akzent</div>
              </button>
              <button type="button" data-legacy-click="applyQuartzPreset('oled')" className="p-2.5 rounded-lg border border-neutral-800 bg-black hover:border-cyan-500 transition text-left cursor-pointer shadow-sm group">
                <div className="flex items-center gap-1.5 font-bold text-[var(--foreground)] text-xs" data-i18n="ui.theme_studio.quartz_preset_oled">🖤 OLED Deep Black</div>
                <div className="text-[10px] text-neutral-400 mt-1" data-i18n="ui.theme_studio.quartz_preset_oled_desc">Tiefschwarz &amp; Weißer Text</div>
              </button>
              <button type="button" data-legacy-click="applyQuartzPreset('sepia')" className="p-2.5 rounded-lg border border-amber-300 bg-[#fefae0] hover:border-amber-500 transition text-left cursor-pointer shadow-sm group">
                <div className="flex items-center gap-1.5 font-bold text-[#283618] text-xs" data-i18n="ui.theme_studio.quartz_preset_sepia">📜 Warmes Papier</div>
                <div className="text-[10px] text-[#606c38] mt-1" data-i18n="ui.theme_studio.quartz_preset_sepia_desc">Sanftes Sepia &amp; Oliv</div>
              </button>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-palette w-3.5 h-3.5 text-emerald-400" data-lucide-rendered="palette"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /></svg> <span data-i18n="ui.theme_studio.quartz_palette_title">Quartz Farbpalette &amp; Textfarben</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-emerald-400 font-bold block" data-i18n="ui.theme_studio.quartz_color_body">✍️ Fließtext-Farbe (darkgray)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-darkgray" value="#cbd5e1" data-legacy-change="document.getElementById('quartz-hex-darkgray').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-darkgray" value="#cbd5e1" data-legacy-input="document.getElementById('quartz-color-darkgray').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-emerald-400 font-bold block" data-i18n="ui.theme_studio.quartz_color_headings">🏷️ Titel &amp; Headings (dark)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-dark" value="#f8fafc" data-legacy-change="document.getElementById('quartz-hex-dark').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-dark" value="#f8fafc" data-legacy-input="document.getElementById('quartz-color-dark').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-emerald-400 font-bold block" data-i18n="ui.theme_studio.quartz_color_subtext">📅 Subtext &amp; Datum (gray)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-gray" value="#64748b" data-legacy-change="document.getElementById('quartz-hex-gray').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-gray" value="#64748b" data-legacy-input="document.getElementById('quartz-color-gray').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-amber-400 font-bold block" data-i18n="ui.theme_studio.quartz_color_highlight">✨ Text-Marker Highlight</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-texthighlight" value="#facc15" data-legacy-change="document.getElementById('quartz-hex-texthighlight').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-texthighlight" value="#facc15" data-legacy-input="document.getElementById('quartz-color-texthighlight').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.quartz_color_background">Hintergrund (light)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-bg" value="#0f172a" data-legacy-change="document.getElementById('quartz-hex-bg').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-bg" value="#0f172a" data-legacy-input="document.getElementById('quartz-color-bg').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.quartz_color_border">Rahmen / Border (lightgray)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-border" value="#1e293b" data-legacy-change="document.getElementById('quartz-hex-border').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-border" value="#1e293b" data-legacy-input="document.getElementById('quartz-color-border').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-cyan-400 font-bold block" data-i18n="ui.theme_studio.quartz_color_links">🔗 Links &amp; Akzente (secondary)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-accent" value="#38bdf8" data-legacy-change="document.getElementById('quartz-hex-accent').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-accent" value="#38bdf8" data-legacy-input="document.getElementById('quartz-color-accent').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
              <div className="p-2.5 rounded-lg border theme-border bg-[var(--card-bg)] space-y-1.5">
                <span className="text-[10px] font-mono text-muted-custom block" data-i18n="ui.theme_studio.quartz_color_hover">Hover &amp; Tags (tertiary)</span>
                <div className="flex items-center gap-2">
                  <input type="color" id="quartz-color-tertiary" value="#22c55e" data-legacy-change="document.getElementById('quartz-hex-tertiary').value=this.value" className="w-7 h-7 rounded border theme-border cursor-pointer p-0" />
                  <input type="text" id="quartz-hex-tertiary" value="#22c55e" data-legacy-input="document.getElementById('quartz-color-tertiary').value=this.value" className="w-20 bg-[var(--page-bg)] border theme-border rounded px-1.5 py-0.5 font-mono text-[11px]" />
                </div>
              </div>
            </div>
          </div>
          <div className="p-4 rounded-xl border theme-border bg-[var(--page-bg)] space-y-3">
            <h4 className="font-bold text-primary-custom flex items-center gap-1.5 text-xs">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-code w-3.5 h-3.5 text-cyan-400" data-lucide-rendered="code"><path d="m16 18 6-6-6-6" /><path d="m8 6-6 6 6 6" /></svg> <span data-i18n="ui.theme_studio.quartz_code_theme_title">Code Syntax-Highlighting Theme</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_code_theme_dark">Dark Mode Theme</label>
                <select id="quartz-cfg-code-dark" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none cursor-pointer">
                  <option value="github-dark">GitHub Dark</option>
                  <option value="dracula">Dracula</option>
                  <option value="tokyo-night">Tokyo Night</option>
                  <option value="nord">Nord</option>
                  <option value="catppuccin-macchiato">Catppuccin Macchiato</option>
                  <option value="monokai">Monokai</option>
                  <option value="solarized-dark">Solarized Dark</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono" data-i18n="ui.theme_studio.quartz_code_theme_light">Light Mode Theme</label>
                <select id="quartz-cfg-code-light" className="w-full bg-[var(--card-bg)] border theme-border rounded-lg py-2 px-3 text-xs text-primary-custom focus:outline-none cursor-pointer">
                  <option value="github-light">GitHub Light</option>
                  <option value="nord">Nord Light</option>
                  <option value="solarized-light">Solarized Light</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t theme-border">
            <span id="quartz-save-status" className="text-[11px] font-mono text-muted-custom"></span>
            <button type="button" data-legacy-click="saveQuartzThemeConfig()" id="btn-save-quartz-cfg" className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-[var(--foreground)] font-bold text-xs transition flex items-center gap-2 cursor-pointer shadow-md">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
              <span data-i18n="ui.theme_studio.quartz_save_rebuild">In Quartz speichern &amp; neu bauen</span>
            </button>
          </div>
        </div>
      </div>
      <div className="pt-3 border-t theme-border flex items-center justify-between shrink-0">
        <button data-legacy-click="closeBrainThemeStudioModal()" className="px-4 py-2 rounded-xl border theme-border text-xs font-bold text-muted-custom hover:text-primary-custom transition cursor-pointer" data-i18n="ui.common.close">Schließen</button>
        <span className="text-[11px] font-mono text-cyan-400" data-i18n="ui.theme_studio.quartz_live_sync">✨ Live Parameter Synchronisation aktiv</span>
      </div>
    </div>
  </div>
    </>
  );
}
