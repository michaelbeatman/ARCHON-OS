// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function BoardroomMoaModalView() {
  return (
    <>
<div id="boardroom-moa-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="boardroom-moa-modal-heading-3aoty">
    <div className="bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] rounded-2xl p-5 w-[92vw] max-w-lg shadow-2xl overflow-hidden flex flex-col space-y-4 font-sans">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <div className="flex items-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-5 h-5 text-indigo-500" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg>
          <div>
            <h3 className="text-sm font-bold font-mono uppercase tracking-wider text-[var(--foreground)]" data-i18n="view.boardroom.moa_modal_title" id="boardroom-moa-modal-heading-3aoty">Mixture of Agents (MoA) Konfiguration</h3>
            <p className="text-[10.5px] text-[var(--muted-foreground)]">NousResearch / Together-AI Architektur</p>
          </div>
        </div>
        <button type="button" data-legacy-click="closeMoAConfigModal()" className="p-1 rounded hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="space-y-3 text-xs">
        <div>
          <label className="block font-mono font-bold text-[11px] uppercase text-[var(--foreground)] mb-1" data-i18n="view.boardroom.moa_layer1_label">Layer 1: Parallele Referenzmodelle</label>
          <p className="text-[10px] text-[var(--muted-foreground)] mb-2" data-i18n="view.boardroom.moa_layer1_desc">Diese Modelle generieren unabhängig und zeitgleich Lösungsansätze.</p>
          <div className="space-y-1.5" id="moa-reference-models-list">
            <label className="flex items-center gap-2 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer hover:border-indigo-500/40">
              <input type="checkbox" checked value="deepseek/deepseek-chat" className="moa-ref-check accent-indigo-600" />
              <span className="font-mono font-bold text-xs">DeepSeek V3</span>
              <span className="text-[10px] text-[var(--muted-foreground)] ml-auto font-mono">openrouter</span>
            </label>
            <label className="flex items-center gap-2 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer hover:border-indigo-500/40">
              <input type="checkbox" checked value="anthropic/claude-3.5-sonnet" className="moa-ref-check accent-indigo-600" />
              <span className="font-mono font-bold text-xs">Claude 3.5 Sonnet</span>
              <span className="text-[10px] text-[var(--muted-foreground)] ml-auto font-mono">openrouter</span>
            </label>
            <label className="flex items-center gap-2 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer hover:border-indigo-500/40">
              <input type="checkbox" checked value="meta-llama/llama-3.3-70b-instruct" className="moa-ref-check accent-indigo-600" />
              <span className="font-mono font-bold text-xs">Llama 3.3 70B Instruct</span>
              <span className="text-[10px] text-[var(--muted-foreground)] ml-auto font-mono">openrouter</span>
            </label>
            <label className="flex items-center gap-2 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] cursor-pointer hover:border-indigo-500/40">
              <input type="checkbox" value="openai/gpt-4o-mini" className="moa-ref-check accent-indigo-600" />
              <span className="font-mono font-bold text-xs">GPT-4o Mini</span>
              <span className="text-[10px] text-[var(--muted-foreground)] ml-auto font-mono">openrouter</span>
            </label>
          </div>
        </div>
        <div className="pt-2 border-t border-[var(--border)]">
          <label className="block font-mono font-bold text-[11px] uppercase text-[var(--foreground)] mb-1" data-i18n="view.boardroom.moa_layer2_label">Layer 2: Aggregator-Modell</label>
          <p className="text-[10px] text-[var(--muted-foreground)] mb-1.5" data-i18n="view.boardroom.moa_layer2_desc">Evaluiert alle Layer-1 Entwürfe und filtert Widersprüche für die Synthese.</p>
          <select id="moa-aggregator-select" className="w-full p-2 bg-[var(--background)] border border-[var(--border)] rounded-xl font-mono text-xs text-[var(--foreground)]">
            <option value="deepseek/deepseek-chat" selected data-i18n="view.boardroom.moa_deepseek_recommended">DeepSeek V3 (Empfohlen)</option>
            <option value="anthropic/claude-3.7-sonnet">Claude 3.7 Sonnet</option>
            <option value="anthropic/claude-3.5-sonnet">Claude 3.5 Sonnet</option>
            <option value="meta-llama/llama-3.3-70b-instruct">Llama 3.3 70B</option>
          </select>
        </div>
      </div>
      <div className="pt-2 border-t border-[var(--border)] flex items-center justify-end gap-2">
        <button type="button" data-legacy-click="closeMoAConfigModal()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-mono font-bold hover:bg-[var(--secondary)]" data-i18n="common.close">Schließen</button>
        <button type="button" data-legacy-click="saveMoAConfig()" className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-mono font-bold" data-i18n="common.save">Speichern</button>
      </div>
    </div>
  </div>
    </>
  );
}
