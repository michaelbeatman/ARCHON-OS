export function SettingsCommTab() {
  return (
    <>
        <div id="settings-tab-comm" className="hidden space-y-6 text-xs p-1">
          <div id="comm-subtab-smtp" className="space-y-4">
            <div>
              <h4 className="text-sm font-bold text-[var(--foreground)] mb-1 flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mail w-4 h-4 text-blue-500" data-lucide-rendered="mail"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width={20} height={16} rx="2" /></svg> <span data-i18n="settings.comm.smtp_title">E-Mail &amp; SMTP Benachrichtigungen</span>
              </h4>
              <p className="text-[11px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.comm.smtp_desc">Hinterlege hier die SMTP-Zugangsdaten deines Mail-Servers. Fertige Berichte, wichtige Zwischenberichte und HITL-Approval-Anfragen können bei aktiver Option vollautomatisch an deine Adresse versendet werden.</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span id="smtp-status-led" className="w-2.5 h-2.5 rounded-full bg-zinc-400"></span>
                  <span className="font-bold text-xs uppercase font-mono text-[var(--foreground)]" data-i18n="settings.comm.smtp_status">SMTP-Status</span>
                  <span id="smtp-status-text" className="text-[10px] font-mono text-[var(--muted-foreground)]">Wird geladen...</span>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-mono text-[var(--foreground)] flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" id="setting-smtp-enabled" className="rounded border-[var(--border)] accent-blue-600" />
                    <span className="font-semibold" data-i18n="settings.comm.smtp_enable">SMTP-Versand aktivieren</span>
                  </label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 flex items-center justify-between">
                <div>
                  <div className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.comm.auto_report_title">Automatischer Bericht- &amp; Approval-Versand</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.comm.auto_report_desc">Wenn aktiv, werden Berichte bei Fertigstellung, Zwischenberichte und Genehmigungs-Meldungen automatisch an die Empfängeradresse gemailt.</div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer ml-3 shrink-0">
                  <input type="checkbox" id="setting-smtp-auto-send" className="sr-only peer" />
                  <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-zinc-600 peer-checked:bg-blue-600"></div>
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.smtp_host_label">SMTP Server / Host</label>
                  <input type="text" id="setting-smtp-host" placeholder="smtp.gmail.com oder mail.domain.de" data-i18n-placeholder="settings.comm.ph_smtp_host" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.port_label">Port</label>
                  <input type="number" id="setting-smtp-port" placeholder="587" value="587" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.smtp_user_label">Benutzername / Login-E-Mail</label>
                  <input type="text" id="setting-smtp-user" placeholder="deine-mail@domain.de" data-i18n-placeholder="settings.comm.ph_smtp_user" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.smtp_pass_label">Passwort / App-Token</label>
                  <input type="password" id="setting-smtp-pass" placeholder="••••••••••••••••" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.smtp_from_label">Absender E-Mail (From)</label>
                  <input type="email" id="setting-smtp-from" placeholder="archon@domain.de" data-i18n-placeholder="settings.comm.ph_smtp_from" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.smtp_to_label">Standard Empfänger E-Mail (To)</label>
                  <input type="email" id="setting-smtp-to" placeholder="chef@domain.de" data-i18n-placeholder="settings.comm.ph_smtp_to" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <label className="text-[11px] font-mono text-[var(--foreground)] flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" id="setting-smtp-tls" checked className="rounded border-[var(--border)] accent-blue-600" />
                  <span data-i18n="settings.comm.starttls_label">STARTTLS Verschlüsselung erzwingen (empfohlen für Port 587)</span>
                </label>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <button type="button" data-legacy-click="saveSmtpSettings()" className="px-3.5 py-1.5 rounded text-xs font-mono font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 flex items-center gap-1.5 transition cursor-pointer shadow-xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg>
                    <span data-i18n="settings.comm.smtp_save">SMTP Speichern</span>
                  </button>
                  <button type="button" data-legacy-click="testSmtpConnection()" className="px-3 py-1.5 rounded text-xs font-mono font-medium border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center gap-1.5 transition cursor-pointer">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5 text-blue-500" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg>
                    <span data-i18n="settings.comm.smtp_test">Test-E-Mail senden</span>
                  </button>
                </div>
                <div id="smtp-feedback" className="text-xs font-mono"></div>
              </div>
            </div>
          </div>
          <div id="comm-subtab-telegram" className="space-y-4 pt-4 border-t border-[var(--border)]">
            <div>
              <h4 className="text-sm font-bold text-[var(--foreground)] mb-1 flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-4 h-4 text-sky-500" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg> <span data-i18n="settings.comm.telegram_title">Telegram Bot Anbindung &amp; 2-Way Stream</span>
              </h4>
              <p className="text-[11px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.comm.telegram_desc">Der Telegram-Bot streamt mobile Eingaben direkt in den Triage-Eingang und ermöglicht das Steuern von Tasks via Messenger.</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="font-bold text-xs uppercase font-mono text-[var(--foreground)]" data-i18n="settings.comm.telegram_stream">Telegram Stream</span>
                  <span className="text-[10px] font-mono text-emerald-500" data-i18n="settings.comm.telegram_active">Aktiv (/inbox/telegram)</span>
                </div>
                <button type="button" data-legacy-click="switchHermesProfileInEditor('telegram_bot')" className="px-2.5 py-1 rounded bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] border border-[var(--border)] text-[11px] font-mono flex items-center gap-1 transition cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-code w-3 h-3 text-sky-500" data-lucide-rendered="file-code"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 12.5 8 15l2 2.5" /><path d="m14 12.5 2 2.5-2 2.5" /></svg> <span data-i18n="settings.comm.edit_in_core">In Hermes Core bearbeiten</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.bot_token_label">Bot Token (aus BotFather)</label>
                  <input type="password" id="setting-telegram-token" placeholder="••••••••:••••••••••••••••••••••••" value="7984852928:AAGm..." className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.chat_id_label">Standard Empfänger / Chat ID</label>
                  <input type="text" id="setting-telegram-chatid" placeholder="z. B. 123456789" data-i18n-placeholder="settings.comm.ph_chat_id" value="64928172" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] flex items-center justify-between">
                <div>
                  <div className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.comm.audio_title">Eingehende Audios automatisch transkribieren</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.comm.audio_desc">Sprachnachrichten aus Telegram werden über Whisper / Audio-Plugin lokal decodiert.</div>
                </div>
                <input type="checkbox" checked className="rounded border-[var(--border)] accent-sky-500" />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] text-[var(--muted-foreground)] font-mono" data-i18n="settings.comm.telegram_profile_hint">Verbindung über Hermes Profil 'telegram_bot'.</span>
                <button type="button" data-legacy-click="showNotification('Telegram', 'Test-Nachricht an Chat ID gesendet.', 'success')" className="px-3.5 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-send w-3.5 h-3.5" data-lucide-rendered="send"><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" /><path d="m21.854 2.147-10.94 10.939" /></svg> <span data-i18n="settings.comm.telegram_test">Test-Nachricht senden</span>
                </button>
              </div>
            </div>
          </div>
          <div id="comm-subtab-n8n" className="space-y-4 pt-4 border-t border-[var(--border)]">
            <div>
              <h4 className="text-sm font-bold text-[var(--foreground)] mb-1 flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-workflow w-4 h-4 text-orange-500" data-lucide-rendered="workflow"><rect width={8} height={8} x="3" y="3" rx="2" /><path d="M7 11v4a2 2 0 0 0 2 2h4" /><rect width={8} height={8} x="13" y="13" rx="2" /></svg> <span data-i18n="settings.comm.n8n_title">n8n Workflow Automation Mesh</span>
              </h4>
              <p className="text-[11px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.comm.n8n_desc">Autonome Workflows, Webhook-Trigger und Daten-Pipelines. Ermöglicht Agenten das Ausführen komplexer Multi-Step-Automationen ohne eigene API-Keys.</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  <span className="font-bold text-xs uppercase font-mono text-[var(--foreground)]" data-i18n="settings.comm.n8n_gateway">n8n Gateway</span>
                  <span className="text-[10px] font-mono text-emerald-500">Port 5678 (<span data-i18n="settings.comm.connected">Verbunden</span>)</span>
                </div>
                <a href="http://localhost:5678" target="_blank" className="px-2.5 py-1 rounded bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 text-[var(--foreground)] border border-[var(--border)] text-[11px] font-mono flex items-center gap-1 transition cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-external-link w-3 h-3 text-orange-500" data-lucide-rendered="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg> <span data-i18n="settings.comm.n8n_open">n8n Canvas öffnen</span>
                </a>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.webhook_url_label">Webhook Base URL</label>
                  <input type="text" id="setting-n8n-url" value="http://localhost:5678/webhook/" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.comm.webhook_key_label">MCP Webhook API-Key</label>
                  <input type="password" id="setting-n8n-key" placeholder="••••••••••••••••••••••••••••••••" value="n8n_mesh_auth_token_archon" className="w-full bg-[var(--card)] border border-[var(--border)] rounded px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] flex items-center justify-between">
                <div>
                  <div className="font-bold text-xs text-[var(--foreground)]" data-i18n="settings.comm.n8n_trigger_title">Lokale E-Mail &amp; CRM Trigger erlauben</div>
                  <div className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.comm.n8n_trigger_desc">Erlaubt n8n, Webhooks bei Eingang neuer E-Mails oder Kontakte zu triggern.</div>
                </div>
                <input type="checkbox" checked className="rounded border-[var(--border)] accent-orange-500" />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                <span className="text-[11px] text-[var(--muted-foreground)] font-mono">MCP Tool: 'mcp__n8n__trigger_workflow'</span>
                <button type="button" data-legacy-click="showNotification('n8n Mesh', 'Ping an n8n (Port 5678) erfolgreich beantwortet.', 'success')" className="px-3.5 py-1.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-sm">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-3.5 h-3.5 text-orange-400" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg> <span data-i18n="settings.comm.ping">Ping senden</span>
                </button>
              </div>
            </div>
          </div>
        <div id="calendar-settings-card" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--card)] space-y-3 shadow-xs">
      <div>
        <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]">Operations Kalender &amp; Externe Sync-Quellen</h4>
        <p className="text-[11px] text-[var(--muted-foreground)]">Standardansicht, Arbeitszeiten und externe Kalender (Google ICS, Microsoft 365 / Outlook ICS, Apple / Nextcloud CalDAV).</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Standard-Ansicht</span>
          <select id="cal-set-view" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
            <option value="week" selected>Woche</option>
            <option value="month">Monat</option>
            <option value="day">Tag</option>
            <option value="year">Jahr</option>
            <option value="list">Agenda</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Start-Stunde</span>
          <input id="cal-set-min" type="number" min="0" max="12" value="6" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">End-Stunde</span>
          <input id="cal-set-max" type="number" min="14" max="24" value="22" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Fokus-Block (Min)</span>
          <input id="cal-set-focus" type="number" min="30" max="240" step="15" value="90" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Zweit-Zeitzone</span>
          <select id="cal-set-tz2" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
            <option value="none">Aus</option>
            <option value="America/New_York" selected>US-EST (New York)</option>
            <option value="America/Los_Angeles">US-PST (Los Angeles)</option>
            <option value="UTC">UTC</option>
            <option value="Europe/London">London (GMT/BST)</option>
            <option value="Asia/Tokyo">Tokio (JST)</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Feiertage (Bundesland)</span>
          <select id="cal-set-state" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
            <option value="BY" selected>BY</option><option value="BW">BW</option><option value="BE">BE</option><option value="BB">BB</option><option value="HB">HB</option><option value="HH">HH</option><option value="HE">HE</option><option value="MV">MV</option><option value="NI">NI</option><option value="NW">NW</option><option value="RP">RP</option><option value="SL">SL</option><option value="SN">SN</option><option value="ST">ST</option><option value="SH">SH</option><option value="TH">TH</option>
          </select>
        </label>
        <label className="space-y-1 md:col-span-2">
          <span className="text-[10px] font-mono text-[var(--muted-foreground)]">Buchungslink-Slug (Cal.com-Stil)</span>
          <input id="cal-set-slug" value="mein-termin" className="w-full px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </label>
      </div>
      <div className="flex justify-end">
        <button type="button" id="cal-set-save-prefs" className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold">Kalender-Einstellungen speichern</button>
      </div>
      <div className="pt-3 border-t border-[var(--border)] space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">Externe Kalender verbinden &amp; Two-Way-Sync (Google / Outlook / CalDAV)</div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <input id="cal-src-name" placeholder="Name (z. B. Outlook Firma)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]" />
          <select id="cal-src-prov" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]">
            <option value="google_ics">Google Calendar (.ics)</option>
            <option value="google_oauth">Google Calendar (OAuth Two-Way)</option>
            <option value="outlook_ics">Microsoft 365 / Outlook (.ics)</option>
            <option value="outlook_oauth">Microsoft 365 Graph (OAuth Two-Way)</option>
            <option value="caldav">Apple / Nextcloud (CalDAV Writeback)</option>
            <option value="ics_feed">Allgemeiner .ics Feed</option>
          </select>
          <input id="cal-src-url" placeholder="https://... (.ics, CalDAV oder Calendar-ID)" className="md:col-span-2 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs items-center">
          <input id="cal-src-token" type="password" placeholder="OAuth Bearer Token oder CalDAV Basic Auth (optional)" className="md:col-span-2 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" id="cal-src-twoway" />
            <span>Two-Way Writeback aktiv</span>
          </label>
        </div>
        <div className="flex justify-end">
          <button type="button" id="cal-src-add-btn" className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-semibold">+ Quelle hinzufuegen &amp; synchronisieren</button>
        </div>
        <div id="cal-set-sources-list" className="space-y-1.5"></div>
      </div>
      <div className="pt-3 border-t border-[var(--border)] space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">Ressourcen &amp; Raeume (kommagetrennt)</div>
        <div className="flex gap-2 text-xs">
          <input id="cal-set-resources" value="Konferenzraum A, Konferenzraum B, Beamer / Fahrzeug, Team: Micha, Team: Robert" className="flex-1 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]" />
          <button type="button" id="cal-set-save-res" className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold">Speichern</button>
        </div>
      </div>
      <div className="pt-3 border-t border-[var(--border)] space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">OAuth2 Browser-Login (Google &amp; Microsoft 365)</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          <input id="cal-oa-g-cid" placeholder="Google OAuth Client-ID" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-oa-g-sec" type="password" placeholder="Google Client-Secret" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-oa-m-cid" placeholder="Microsoft Azure App Client-ID" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-oa-m-sec" type="password" placeholder="Microsoft Client-Secret" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" id="cal-oa-g-connect" className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-semibold">Mit Google verbinden</button>
            <button type="button" id="cal-oa-m-connect" className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-xs font-semibold">Mit Microsoft 365 verbinden</button>
            <button type="button" id="cal-rsvp-imap-btn" className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold">RSVP-Postfach pruefen</button>
            <button type="button" id="cal-maint-run-btn" className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold">Wartung jetzt ausfuehren</button>
          </div>
          <button type="button" id="cal-oa-save-btn" className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold">OAuth-Daten speichern</button>
        </div>
      </div>
      <div className="pt-3 border-t border-[var(--border)] space-y-2">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--muted-foreground)]">Buchungstypen (Cal.com Multi-Slug, Puffer, Round-Robin, Preis &amp; Fragebogen)</div>
        <div id="cal-set-bt-list" className="space-y-1 text-xs"></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
          <input id="cal-bt-slug" placeholder="Slug (z. B. intro-15)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-title" placeholder="Titel (z. B. 15-Min Intro)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]" />
          <input id="cal-bt-dur" type="number" value="30" placeholder="Dauer (Min)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-max" type="number" value="4" placeholder="Max/Tag" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-bufb" type="number" value="10" placeholder="Puffer vor (Min)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-bufa" type="number" value="10" placeholder="Puffer nach (Min)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-price" type="number" step="0.01" value="0" placeholder="Preis EUR (0=kostenlos)" className="px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)] font-mono" />
          <input id="cal-bt-color" type="color" value="#6366f1" className="w-full h-8 rounded border border-[var(--border)] bg-[var(--background)]" />
          <input id="cal-bt-team" placeholder="Round-Robin Team (kommagetrennt)" className="md:col-span-2 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]" />
          <input id="cal-bt-qs" placeholder="Fragebogen-Felder (kommagetrennt)" className="md:col-span-2 px-2 py-1.5 rounded border border-[var(--border)] bg-[var(--background)]" />
        </div>
        <div className="flex justify-end">
          <button type="button" id="cal-bt-save-btn" className="px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-semibold">Buchungstyp speichern</button>
        </div>
      </div>
    </div></div>
    </>
  );
}

export default SettingsCommTab;
