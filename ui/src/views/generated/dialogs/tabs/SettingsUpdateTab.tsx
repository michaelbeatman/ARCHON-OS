export function SettingsUpdateTab() {
  return (
    <>
        <div id="settings-tab-update" className="hidden space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cloud-download w-5 h-5" data-lucide-rendered="cloud-download"><path d="M12 13v8l-4-4" /><path d="m12 21 4-4" /><path d="M4.393 15.269A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.436 8.284" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.update.title">System-Update &amp; Server-Sync</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.update.desc">Synchronisiere Archon OS zwischen Entwicklungsrechner und Homeserver mit 1 Klick.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="checkSystemUpdateStatus(true)" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.update.check_btn">Auf Updates prüfen</span>
              </button>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.update.current_version_state">Aktueller Versionsstand</span>
                <span id="update-system-version-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">Lade...</span>
              </div>
              <span id="update-status-badge" className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-500/10 text-[var(--foreground)] border border-[var(--border)]">Wird geprüft...</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]">
                <div className="text-[10px] font-mono text-[var(--muted-foreground)] uppercase" data-i18n="settings.update.system_version">System-Version</div>
                <div id="update-current-version" className="font-mono font-bold text-xs text-indigo-600 dark:text-indigo-400 truncate mt-0.5">Lade...</div>
              </div>
              <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]">
                <div className="text-[10px] font-mono text-[var(--muted-foreground)] uppercase" data-i18n="settings.update.active_commit">Aktiver Commit</div>
                <div id="update-current-commit" className="font-mono font-bold text-xs text-[var(--foreground)] truncate mt-0.5">-</div>
              </div>
              <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)]">
                <div className="text-[10px] font-mono text-[var(--muted-foreground)] uppercase" data-i18n="settings.update.branch_remote">Branch / Remote</div>
                <div id="update-current-branch" className="font-mono font-bold text-xs text-[var(--foreground)] truncate mt-0.5">main (GitHub)</div>
              </div>
              <div id="update-dirty-card" data-legacy-click="openLocalChangesModal()" className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] transition group cursor-pointer hover:border-amber-500/40 hover:bg-amber-500/5" title="Klicken, um modifizierte Dateien anzuzeigen" data-i18n-title="settings.update.dirty_card_title">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[var(--muted-foreground)] uppercase" data-i18n="settings.update.local_status">Lokaler Status</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" id="update-dirty-icon" className="lucide lucide-external-link w-3 h-3 text-[var(--muted-foreground)] opacity-40 group-hover:opacity-100 transition" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
                </div>
                <div id="update-dirty-status" className="font-mono font-bold text-xs text-[var(--foreground)] truncate mt-0.5">Sauber</div>
              </div>
            </div>
            <div id="update-incoming-box" className="hidden p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-arrow-down-circle w-4 h-4 text-amber-500" data-lucide-rendered="arrow-down-circle"><circle cx="12" cy="12" r="10" /><path d="M12 8v8" /><path d="m8 12 4 4 4-4" /></svg>
                  <span id="update-incoming-title" className="font-bold text-xs text-[var(--foreground)]">Neue Commits verfügbar</span>
                </div>
                <button type="button" data-legacy-click="applySystemUpdate()" id="btn-apply-update" className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shadow-sm bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> <span data-i18n="settings.update.apply_btn">Update jetzt installieren &amp; anwenden</span>
                </button>
              </div>
              <div id="update-incoming-list" className="font-mono text-[11px] text-[var(--muted-foreground)] space-y-1 pl-6">
              </div>
            </div>
            <div id="update-error-box" className="hidden p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 space-y-1 text-rose-600 dark:text-rose-400 font-mono text-[11px]">
              <div className="flex items-center gap-2 font-bold text-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-alert-triangle w-4 h-4 text-rose-500" data-lucide-rendered="alert-triangle"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                <span id="update-error-title" data-i18n="settings.update.error_title">GitHub-Verbindungsfehler</span>
              </div>
              <p id="update-error-hint">Authentifizierung fehlgeschlagen: Private Repositories erfordern ein GITHUB_TOKEN in der .env-Datei auf dem Server.</p>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.update.push_title">Entwicklungsrechner: Sync zu GitHub (Push &amp; Release)</span>
                  <span id="push-role-badge" className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">👑 Admin (Master: Push autorisiert)</span>
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.update.push_desc">Veröffentliche Änderungen gezielt auf GitHub. Du kannst die Versionsnummer frei anpassen oder feine Sub-Steps wählen.</p>
              </div>
              <span id="push-status-badge" className="px-2.5 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-500/10 text-[var(--foreground)] border border-[var(--border)]">Bereit</span>
            </div>
            <div className="space-y-2 p-3 rounded-lg border border-[var(--border)] bg-[var(--background)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-[11px] font-bold font-mono text-[var(--foreground)] flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-tag w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="tag"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" /><circle cx="7.5" cy="7.5" r=".5" fill="currentColor" /></svg> <span data-i18n="settings.update.release_version_label">Release-Version (frei editierbar):</span>
                </label>
                <div className="flex flex-wrap items-center gap-1.5" id="version-step-pills">
                  <button type="button" data-legacy-click="selectVersionStep('none')" id="step-btn-none" className="px-2 py-1 rounded text-[10px] font-mono font-semibold border border-[var(--border)] hover:bg-[var(--secondary)] transition cursor-pointer" title="Keine Versionsänderung (nur Code pushen)" data-i18n-title="settings.update.btn_none_title">
                    <span data-i18n="settings.update.step_none">⚪ Gleichbleibend (</span><span id="step-label-none">v0.5.1</span><span>)</span>
                  </button>
                  <button type="button" data-legacy-click="selectVersionStep('subpatch')" id="step-btn-subpatch" className="px-2 py-1 rounded text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-600 border border-indigo-500/30 hover:bg-indigo-500/20 transition cursor-pointer" title="Kleiner Subpatch-Schritt (+0.0.0.1)" data-i18n-title="settings.update.btn_subpatch_title">
                    <span data-i18n="settings.update.step_subpatch">🟢 +1 Subpatch (</span><span id="step-label-subpatch">v0.5.1.1</span><span>)</span>
                  </button>
                  <button type="button" data-legacy-click="selectVersionStep('patch')" id="step-btn-patch" className="px-2 py-1 rounded text-[10px] font-mono font-semibold border border-[var(--border)] hover:bg-[var(--secondary)] transition cursor-pointer" title="Regulärer Patch (+0.0.1)" data-i18n-title="settings.update.btn_patch_title">
                    <span data-i18n="settings.update.step_patch">🔵 +1 Patch (</span><span id="step-label-patch">v0.5.2</span><span>)</span>
                  </button>
                  <button type="button" data-legacy-click="selectVersionStep('minor')" id="step-btn-minor" className="px-2 py-1 rounded text-[10px] font-mono font-semibold border border-[var(--border)] hover:bg-[var(--secondary)] transition cursor-pointer" title="Minor-Sprung (+0.1.0)" data-i18n-title="settings.update.btn_minor_title">
                    <span data-i18n="settings.update.step_minor">🟣 +1 Minor (</span><span id="step-label-minor">v0.6.0</span><span>)</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="text" id="push-target-version" data-legacy-input="onCustomVersionInput()" placeholder="z. B. v0.3.8.1 oder freie Kennung..." data-i18n-placeholder="settings.update.ph_target_version" className="w-48 bg-[var(--card)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400" />
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.update.version_hint">Tipp: Du kannst die Versionsnummer jederzeit manuell überschreiben.</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input type="text" id="push-commit-message" placeholder="Optionale Release-Notiz (z. B. Neuerungen am Dashboard)..." data-i18n-placeholder="settings.update.ph_commit_message" className="flex-1 bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400" />
              <button type="button" data-legacy-click="pushChangesToGitHub()" id="btn-push-github" className="px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm bg-indigo-600 text-white hover:bg-indigo-700 shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload-cloud w-3.5 h-3.5" data-lucide-rendered="upload-cloud"><path d="M12 13v8" /><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m8 17 4-4 4 4" /></svg> <span id="btn-push-label">Release <span id="btn-push-version-label">v0.5.2</span> zu GitHub pushen</span>
              </button>
            </div>
            <div id="push-auth-hint" className="hidden text-[11px] font-mono text-amber-600 dark:text-amber-400 p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5">
              <span data-i18n="settings.update.auth_hint">🔒 Diese Instanz ist als Read-Only Client konfiguriert oder besitzt keinen autorisierten Master-Token. Der Push nach GitHub ist gesperrt, um dein zentrales Repository vor fremden Änderungen zu schützen.</span>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]" data-i18n="settings.update.snapshots_title">Sicherheits-Snapshots (SQLite &amp; Configs)</span>
                <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5" data-i18n="settings.update.snapshots_desc">Vor jedem Update wird automatisch ein Snapshot aller Datenbanken und Einstellungen angelegt.</p>
              </div>
              <button type="button" data-legacy-click="createManualSnapshot()" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-3.5 h-3.5" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg> <span data-i18n="settings.update.snapshot_now_btn">Snapshot jetzt anlegen</span>
              </button>
            </div>
            <div id="update-snapshots-list" className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
              <div className="text-[11px] text-[var(--muted-foreground)] italic p-2" data-i18n="settings.update.snapshots_loading">Lade Snapshots...</div>
            </div>
          </div>
          <div id="modal-local-changes" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 animate-in fade-in duration-150 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="modal-local-changes-heading-mwnqe">
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden" data-legacy-click="event.stopPropagation()">
              <div className="p-4 border-b border-[var(--border)] flex items-center justify-between bg-[var(--muted)]/20">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-code w-4 h-4" data-lucide-rendered="file-code"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 12.5 8 15l2 2.5" /><path d="m14 12.5 2 2.5-2 2.5" /></svg>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-[var(--foreground)] flex items-center gap-2" id="modal-local-changes-heading-mwnqe">
                      <span data-i18n="settings.update.local_changes_title">Ungespeicherte lokale Änderungen</span>
                      <span id="local-changes-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">0 Dateien</span>
                    </h3>
                    <p className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.update.local_changes_desc">Dateien mit lokalen Modifikationen gegenüber HEAD (origin/main)</p>
                  </div>
                </div>
                <button type="button" data-legacy-click="closeLocalChangesModal()" className="w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center transition cursor-pointer" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                </button>
              </div>
              <div className="p-3 border-b border-[var(--border)] bg-[var(--background)] flex items-center gap-2">
                <div className="relative flex-1">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input type="text" id="local-changes-search" data-legacy-input="filterLocalChangesList()" placeholder="Dateipfad oder Name filtern..." data-i18n-placeholder="settings.update.ph_local_changes_search" className="w-full bg-[var(--card)] border border-[var(--border)] rounded-lg pl-9 pr-3 py-1.5 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-zinc-400" />
                </div>
                <button type="button" data-legacy-click="refreshLocalChangesModal()" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono text-[var(--foreground)] flex items-center gap-1.5 transition cursor-pointer" title="Neu laden" data-i18n-title="settings.update.reload_title" aria-label="Neu laden">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
                </button>
              </div>
              <div id="local-changes-list" className="flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs divide-y divide-[var(--border)]/40 max-h-[50vh]">
              </div>
              <div className="p-3 border-t border-[var(--border)] bg-[var(--muted)]/20 flex items-center justify-between gap-3">
                <div className="text-[11px] text-[var(--muted-foreground)]">
                  <span data-i18n="settings.update.tip_prefix">Tipp: Klicke auf</span> <i data-i18n="settings.update.tip_link">Jetzt zu GitHub pushen</i><span data-i18n="settings.update.tip_suffix">, um diese Änderungen zu sichern.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" data-legacy-click="closeLocalChangesModal()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-mono hover:bg-[var(--secondary)] transition cursor-pointer" data-i18n="common.close">Schließen</button>
                  <button type="button" data-legacy-click="closeLocalChangesModal(); pushChangesToGitHub();" className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-upload-cloud w-3.5 h-3.5" data-lucide-rendered="upload-cloud"><path d="M12 13v8" /><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m8 17 4-4 4 4" /></svg> <span data-i18n="settings.update.push_now_btn">Zu GitHub pushen</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsUpdateTab;
