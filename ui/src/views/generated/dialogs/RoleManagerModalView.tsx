// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function RoleManagerModalView() {
  return (
    <>
<div id="role-manager-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="role-manager-modal-heading-ktl1o">
    <div className="bg-[var(--card-bg)] text-[var(--text-primary)] border border-[var(--border)] rounded-lg p-6 w-full max-w-lg space-y-4 shadow-2xl">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <h3 className="text-sm font-bold uppercase text-[var(--accent)] tracking-wider flex items-center gap-2" id="role-manager-modal-heading-ktl1o">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-settings w-4 h-4" data-lucide-rendered="settings"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><circle cx="12" cy="12" r="3" /></svg> <span data-i18n="ui.roles.title">KI-Rollen &amp; Prompts verwalten</span>
        </h3>
        <button data-legacy-click="closeRoleManagerModal()" className="text-muted-custom hover:text-primary-custom" aria-label="Close">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </button>
      </div>
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <label data-i18n="ui.roles.load_role" className="text-xs font-bold text-muted-custom w-24 flex-shrink-0">Rolle laden:</label>
          <select id="role-manager-select" data-legacy-change="loadRoleIntoEditor(this.value)" className="flex-1 bg-[var(--page-bg)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none cursor-pointer">
          </select>
        </div>
        <hr className="border-[var(--border)]" />
        <div className="space-y-3">
          <div>
            <label data-i18n="ui.roles.field_name" className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono">Rollenname</label>
            <input type="text" id="role-manager-name" className="w-full bg-[var(--page-bg)] border border-[var(--border)] rounded-md py-2 px-3 text-xs focus:outline-none text-[var(--text-primary)] font-semibold" />
          </div>
          <div>
            <label data-i18n="ui.roles.field_prompt" className="block text-[10px] uppercase font-bold text-muted-custom mb-1 font-mono">System Prompt (Verhalten)</label>
            <textarea id="role-manager-prompt" className="w-full bg-[var(--page-bg)] border border-[var(--border)] rounded-md p-3 text-xs text-[var(--text-primary)] h-40 focus:outline-none font-mono leading-relaxed" data-i18n-placeholder="ui.roles.prompt_placeholder" placeholder="Verhalten beschreiben..."></textarea>
          </div>
        </div>
      </div>
      <div className="flex justify-between items-center pt-3 border-t border-[var(--border)]">
        <div className="flex gap-2">
          <button data-i18n="ui.roles.reset" data-legacy-click="resetRolesToDefault()" className="px-2.5 py-1.5 rounded text-[10px] uppercase font-bold font-mono border border-[var(--border)] hover:bg-neutral-200 dark:hover:bg-neutral-800 transition-colors text-orange-500" data-i18n-title="ui.roles.reset_title" title="Auf Standardrollen zurücksetzen">Reset</button>
          <button data-i18n="ui.roles.delete" data-legacy-click="deleteSelectedRole()" className="px-2.5 py-1.5 rounded text-[10px] uppercase font-bold font-mono border border-red-900/30 hover:bg-red-950/20 transition-colors text-red-500" data-i18n-title="ui.roles.delete_title" title="Rolle löschen">Löschen</button>
        </div>
        <div className="flex gap-2">
          <button data-i18n="ui.roles.new" data-legacy-click="createNewRoleInManager()" className="bg-[var(--page-bg)] hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[var(--text-secondary)] border border-[var(--border)] py-1.5 px-4 rounded text-xs transition font-semibold">Neue Rolle</button>
          <button data-i18n="ui.roles.save" data-legacy-click="saveRoleManagerChanges()" className="bg-[var(--accent)] text-[var(--foreground)] py-1.5 px-4 rounded text-xs hover:opacity-90 transition font-semibold shadow-md">Speichern</button>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
