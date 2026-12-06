export function SettingsUsersTab() {
  return (
    <>
        <div id="settings-tab-users" className="hidden space-y-4 text-xs p-1">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-bold text-xs font-mono uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.users.auth_mode">Authentifizierungs-Modus</span>
                <span id="auth-mode-badge" className="px-2 py-0.5 rounded text-[10.5px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                  Einzelplatz (Keine Anmeldung nötig)
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.users.single_seat_desc">Im Einzelplatz-Modus startet Archon OS direkt mit vollen Administrator-Rechten ohne Passwort-Sperre. Erst bei Aktivierung wird das Login-System scharf geschaltet.</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" id="auth-mode-toggle" className="sr-only peer" data-legacy-change="window.authManager.handleToggleAuth(this.checked)" />
                <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                <span id="auth-mode-toggle-text" className="ml-2.5 text-xs font-mono font-semibold text-[var(--foreground)]">Multi-User aktivieren</span>
              </label>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-600/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-5 h-5" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.users.rbac_title">Benutzer &amp; Rollen (RBAC)</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.users.rbac_desc">Verwalte Benutzerkonten mit 3-Stufen-Rollenmodell: Admin (Vollzugriff), Operator (Tasks &amp; CRM), Viewer (Nur-Lesen).</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" data-legacy-click="window.authManager.openOwnPasswordDialog()" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-key-round w-3.5 h-3.5" data-lucide-rendered="key-round"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" /></svg> <span data-i18n="settings.users.change_own_pw_btn">Passwort ändern</span>
              </button>
              <button type="button" data-legacy-click="window.authManager.renderSettingsUsersTable()" className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="common.refresh">Aktualisieren</span>
              </button>
              <button type="button" data-legacy-click="document.getElementById('new-user-modal').classList.remove('hidden')" className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold bg-sky-600 hover:bg-sky-700 text-white transition cursor-pointer flex items-center gap-1.5 shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user-plus w-3.5 h-3.5" data-lucide-rendered="user-plus"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" x2="19" y1="8" y2="14" /><line x1="22" x2="16" y1="11" y2="11" /></svg> <span data-i18n="settings.users.new_user_btn">+ Neuen Benutzer anlegen</span>
              </button>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl bg-[var(--card)] overflow-hidden shadow-xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[var(--secondary)]/60 border-b border-[var(--border)] text-[11px] font-mono uppercase text-[var(--muted-foreground)]">
                  <th className="p-3" data-i18n="settings.users.col_user">Benutzer</th>
                  <th className="p-3" data-i18n="settings.users.col_email">E-Mail</th>
                  <th className="p-3" data-i18n="settings.users.col_role">Rolle</th>
                  <th className="p-3" data-i18n="settings.users.col_status">Status</th>
                  <th className="p-3 text-right" data-i18n="common.actions">Aktionen</th>
                </tr>
              </thead>
              <tbody id="settings-users-table-body" className="divide-y divide-[var(--border)]">
                <tr><td colSpan={5} className="p-4 text-center text-xs text-[var(--muted-foreground)] font-mono" data-i18n="settings.users.loading">Lädt Benutzerliste...</td></tr>
              </tbody>
            </table>
          </div>
          <div id="passkey-hitl-settings-card" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3.5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-fingerprint w-5 h-5" data-lucide-rendered="fingerprint"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" /><path d="M14 13.12c0 2.38 0 6.38-1 8.88" /><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" /><path d="M2 12a10 10 0 0 1 18-6" /><path d="M2 16h.01" /><path d="M21.8 16c.2-2 .131-5.354 0-6" /><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" /><path d="M8.65 22c.21-.66.45-1.32.57-2" /><path d="M9 6.8a6 6 0 0 1 9 5.2v2" /></svg>
                </div>
                <div>
                  <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.users.passkey_title">Passkey / WebAuthn HITL-Verifizierung (M101)</h4>
                  <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.users.passkey_desc">Kryptographische Freigabe-Prüfung pro Benutzer (Google Passkey, Windows Hello, Touch ID, Hardware-Key) – optional &amp; selektiv.</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select id="passkey-user-select" data-legacy-change="window.loadPasskeyHitlSettings &amp;&amp; window.loadPasskeyHitlSettings(this.value)" className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer">
                  <option value="admin" data-i18n="settings.users.col_user">Benutzer</option>
                </select>
                <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] cursor-pointer select-none">
                  <input type="checkbox" id="passkey-hitl-enabled" data-legacy-change="window.savePasskeyHitlSettings &amp;&amp; window.savePasskeyHitlSettings()" className="rounded text-emerald-600 cursor-pointer" />
                  <span className="text-xs font-mono font-bold text-[var(--foreground)]" data-i18n="settings.users.passkey_enable">Aktivieren</span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] space-y-2">
                <label className="block text-[11px] font-mono font-bold uppercase text-[var(--muted-foreground)]" data-i18n="settings.users.passkey_scope_label">Geltungsbereich</label>
                <select id="passkey-hitl-scope" data-legacy-change="window.onPasskeyScopeChange &amp;&amp; window.onPasskeyScopeChange(this.value)" className="w-full h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs font-mono text-[var(--foreground)] focus:outline-none cursor-pointer">
                  <option value="all" data-i18n="settings.users.passkey_scope_all">Für alle HITL-Freigaben erzwingen</option>
                  <option value="selected" data-i18n="settings.users.passkey_scope_selected">Nur für ausgewählte Kategorien</option>
                </select>
                <div id="passkey-categories-box" className="grid grid-cols-2 gap-1.5 pt-1 text-[11px] font-mono">
                  <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="passkey-cat-payments" data-legacy-change="window.savePasskeyHitlSettings &amp;&amp; window.savePasskeyHitlSettings()" checked className="rounded text-emerald-600 cursor-pointer" /><span data-i18n="settings.users.passkey_cat_payments">Zahlungen &amp; Finanzen</span></label>
                  <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="passkey-cat-project_start" data-legacy-change="window.savePasskeyHitlSettings &amp;&amp; window.savePasskeyHitlSettings()" checked className="rounded text-emerald-600 cursor-pointer" /><span data-i18n="settings.users.passkey_cat_project">Projektstart</span></label>
                  <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="passkey-cat-budget_overrun" data-legacy-change="window.savePasskeyHitlSettings &amp;&amp; window.savePasskeyHitlSettings()" checked className="rounded text-emerald-600 cursor-pointer" /><span data-i18n="settings.users.passkey_cat_budget">Budget-Überschreitung</span></label>
                  <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="passkey-cat-destructive_actions" data-legacy-change="window.savePasskeyHitlSettings &amp;&amp; window.savePasskeyHitlSettings()" checked className="rounded text-emerald-600 cursor-pointer" /><span data-i18n="settings.users.passkey_cat_destructive">System-Aktionen</span></label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase text-[var(--muted-foreground)]" data-i18n="settings.users.passkey_devices_label">Registrierte Passkeys</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" data-legacy-click="window.testPasskeyHitlVerification &amp;&amp; window.testPasskeyHitlVerification()" className="px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-mono font-semibold text-[var(--foreground)] transition cursor-pointer" data-i18n="settings.users.passkey_test_btn">Testen</button>
                    <button type="button" data-legacy-click="window.registerUserPasskey &amp;&amp; window.registerUserPasskey()" className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-mono font-bold transition cursor-pointer flex items-center gap-1 shadow-2xs">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-key-round w-3 h-3" data-lucide-rendered="key-round"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><circle cx="16.5" cy="7.5" r=".5" fill="currentColor" /></svg>
                      <span data-i18n="settings.users.passkey_add_btn">+ Passkey registrieren</span>
                    </button>
                  </div>
                </div>
                <div id="passkey-credentials-list" className="space-y-1 max-h-24 overflow-y-auto text-[11px] font-mono text-[var(--muted-foreground)]">
                  <span data-i18n="settings.users.passkey_none">Noch kein Passkey registriert.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
    </>
  );
}

export default SettingsUsersTab;
