// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function NewUserModalView() {
  return (
    <>
<div id="new-user-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="new-user-modal-heading-d4n54">
          <div className="w-full max-w-md bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl p-6 text-sans text-[var(--foreground)] space-y-4 archon-modal-surface">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <h4 className="text-sm font-black flex items-center gap-2" id="new-user-modal-heading-d4n54">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-user-plus w-4 h-4 text-sky-500" data-lucide-rendered="user-plus"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="19" x2="19" y1="8" y2="14" /><line x1="22" x2="16" y1="11" y2="11" /></svg> <span data-i18n="settings.users.new_user_title">Neuen Benutzer anlegen</span>
              </h4>
              <button data-legacy-click="document.getElementById('new-user-modal').classList.add('hidden')" className="w-7 h-7 rounded-lg hover:bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)] cursor-pointer">✕</button>
            </div>
            <form data-legacy-submit="window.authManager.handleCreateUserSubmit(event)" className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.users.field_username">Benutzername *</label>
                  <input type="text" id="new-user-username" required placeholder="z. B. lisa" data-i18n-placeholder="settings.users.ph_username" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-sky-500" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.users.field_displayname">Anzeigename *</label>
                  <input type="text" id="new-user-displayname" required placeholder="z. B. Lisa Schmidt" data-i18n-placeholder="settings.users.ph_displayname" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-sky-500" />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.users.col_email">E-Mail</label>
                <input type="email" id="new-user-email" placeholder="lisa@unternehmen.de" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-sky-500" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.users.field_password">Passwort * (min. 6)</label>
                  <input type="password" id="new-user-password" required minLength={6} className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-sky-500" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1" data-i18n="settings.users.field_role">Rolle *</label>
                  <select id="new-user-role" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg px-3 py-2 text-xs font-mono text-[var(--foreground)] focus:outline-none focus:border-sky-500">
                    <option value="operator" selected data-i18n="settings.users.role_operator">Operator (Operativ)</option>
                    <option value="admin" data-i18n="settings.users.role_admin">Admin (Vollzugriff)</option>
                    <option value="viewer" data-i18n="settings.users.role_viewer">Viewer (Nur-Lesen)</option>
                  </select>
                </div>
              </div>
              <div className="pt-3 flex items-center justify-end gap-2 border-t border-[var(--border)]">
                <button type="button" data-legacy-click="document.getElementById('new-user-modal').classList.add('hidden')" className="px-4 py-2 rounded-xl text-xs font-mono font-bold text-[var(--muted-foreground)] hover:bg-[var(--secondary)] cursor-pointer">
                  <span data-i18n="common.cancel">Abbrechen</span>
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl text-xs font-mono font-bold bg-sky-600 hover:bg-sky-500 text-white transition cursor-pointer">
                  <span data-i18n="settings.users.create_user_btn">Benutzer erstellen</span>
                </button>
              </div>
            </form>
          </div>
        </div>
    </>
  );
}
