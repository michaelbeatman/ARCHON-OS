// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function SystemUpdateDialogModalView() {
  return (
    <>
<div id="system-update-dialog-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" data-legacy-click="if(event.target === this) closeSystemUpdateDialog()" aria-hidden="true" aria-labelledby="system-update-dialog-modal-heading-n8k9e">
    <div className="w-full max-w-xl bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl p-5 text-sans text-[var(--foreground)] space-y-4 animate-in zoom-in-95 duration-150">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-500 border border-sky-500/20 flex items-center justify-center shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-4 h-4" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
          </div>
          <div>
            <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2" data-i18n="ui.update_dialog.title" id="system-update-dialog-modal-heading-n8k9e">Hermes Agent Core Update</h3>
            <p className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="ui.update_dialog.subtitle">NousResearch/hermes-agent · Kernsystem-Updates</p>
          </div>
        </div>
        <button type="button" data-legacy-click="closeSystemUpdateDialog()" className="w-7 h-7 rounded-lg hover:bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer transition">
          ✕
        </button>
      </div>
      <div className="bg-[var(--secondary)]/40 p-3.5 rounded-xl border border-[var(--border)] space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--muted-foreground)]" data-i18n="ui.update_dialog.core_label">Hermes Core:</span>
            <span id="upd-modal-version" className="text-xs font-mono font-bold text-[var(--foreground)]">Lädt...</span>
          </div>
          <span id="upd-modal-status-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-500/15 text-[var(--muted-foreground)] border border-[var(--border)]">
            Prüfe...
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)]/60">
          <div><span data-i18n="ui.update_dialog.upstream">Upstream:</span> <strong id="upd-modal-branch" className="text-[var(--foreground)]">NousResearch/hermes-agent</strong></div>
          <div><span data-i18n="ui.update_dialog.container">Container:</span> <strong id="upd-modal-commit" className="text-[var(--foreground)]">-</strong></div>
        </div>
        <div className="text-[10.5px] font-mono text-[var(--muted-foreground)] truncate pt-0.5" id="upd-modal-last-commit">
          -
        </div>
      </div>
      <div id="upd-modal-updates-section" className="space-y-2">
      </div>
      <div id="upd-modal-actions-area" className="pt-2 border-t border-[var(--border)] flex flex-col gap-2.5">
      </div>
      <div className="flex items-center justify-between pt-1 text-[11px] font-mono text-[var(--muted-foreground)]">
        <button type="button" data-legacy-click="checkSystemUpdateDialogStatus()" className="hover:text-sky-500 transition cursor-pointer flex items-center gap-1">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="ui.update_dialog.recheck">Erneut prüfen</span>
        </button>
        <div className="flex items-center gap-3">
          <button type="button" data-legacy-click="closeSystemUpdateDialog(); openSystemSettingsModal('update');" className="hover:text-sky-500 transition cursor-pointer flex items-center gap-1" data-i18n="ui.update_dialog.git_settings">Archon Git-Settings →</button>
          <a href="https://github.com/NousResearch/hermes-agent" target="_blank" rel="noopener" className="hover:text-sky-500 transition cursor-pointer flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg> <span data-i18n="ui.update_dialog.github">GitHub ↗</span>
          </a>
        </div>
      </div>
    </div>
  </div>
    </>
  );
}
