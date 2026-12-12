// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ApprovalPoliciesView() {
  return (
    <>
<div id="view-approval-policies" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: '0px', maxHeight: 'none', display: 'flex', height: '100%', flex: '1 1 0%', overflow: 'hidden' }}>
  <header id="approvals-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible z-20" style={{ borderWidth: '0px' }}>
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 data-i18n="view.approval_policies.title" id="approvals-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>Approval-Policies &amp; Freigaberegeln</h2>
          <button type="button" data-legacy-click="openContextHelp('approvals')" data-i18n-title="view.approval_policies.title_help" title="Hilfe zu Freigaberegeln" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
          <span id="approvals-pending-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 shrink-0">
            0 Ausstehend
          </span>
          <span id="approvals-integrity-badge" data-legacy-click="verifyApprovalsAuditChain()" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0 cursor-pointer hover:opacity-80 transition" data-i18n-title="view.approval_policies.pending_hint_title" title="Klicken zur Integritätsprüfung">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-3 h-3" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
            <span data-i18n="view.approval_policies.integrity_ok">GoBD SHA-256 Valide</span>
          </span>
        </div>
        <p data-i18n="view.approval_policies.subtitle" id="approvals-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">Schwellenwerte, 4-Augen-Prinzip, 24h-Eskalationsfristen &amp; lückenlose SHA-256 Hashverkettung</p>
      </div>
    </div>
    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <div className="hidden md:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--secondary)]/40 border border-[var(--border)] text-xs font-mono">
        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input type="checkbox" id="approvals-vacation-toggle" data-legacy-change="toggleVacationMode(this.checked)" className="rounded border-[var(--border)] text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
          <span data-i18n="view.approval_policies.vacation_mode" className="font-semibold text-[11px] text-[var(--foreground)]">Urlaubsmodus</span>
        </label>
        <span className="text-[var(--border)]">|</span>
        <select id="approvals-substitute-select" data-legacy-change="updateSubstituteAgent(this.value)" className="text-[11px] bg-transparent border-0 font-medium text-[var(--muted-foreground)] focus:outline-hidden cursor-pointer">
          <option value="katharina">i.V. Katharina Völk (QM)</option>
          <option value="robert">i.V. Robert (CEO)</option>
          <option value="eva">i.V. Eva (Operations)</option>
        </select>
      </div>
      <button type="button" id="approvals-subtab-btn-finance" data-legacy-click="setApprovalsSubTab('finance')" className="approvals-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.approval_policies.tab_finance_title" title="Finanzen &amp; Belegschwellen">
        <div className="tile-icon-wrap active-tile w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/approval_finance.png" alt="Finanzen" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.approval_policies.tab_finance" className="approvals-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none">Finanzen</span>
      </button>
      <button type="button" id="approvals-subtab-btn-autonomy" data-legacy-click="setApprovalsSubTab('autonomy')" className="approvals-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.approval_policies.tab_autonomy_title" title="36 Autonomie-, Resilienz- &amp; Enterprise-Module">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/approval_autonomy.png" alt="Autonomie" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.approval_policies.tab_autonomy" className="approvals-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">Autonomie</span>
      </button>
      <button type="button" id="approvals-subtab-btn-email" data-legacy-click="setApprovalsSubTab('email')" className="approvals-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.approval_policies.tab_email_title" title="Kommunikation &amp; E-Mails">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/approval_email.png" alt="E-Mail" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.approval_policies.tab_email" className="approvals-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">E-Mail</span>
      </button>
      <button type="button" id="approvals-subtab-btn-system" data-legacy-click="setApprovalsSubTab('system')" className="approvals-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150" data-i18n-title="view.approval_policies.tab_system_title" title="System, API-Keys &amp; Deployments">
        <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5">
          <img src="/static/img/cadre_icons/approval_system.png" alt="System &amp; IT" className="w-full h-full object-contain drop-shadow-xs pointer-events-none" />
        </div>
        <span data-i18n="view.approval_policies.tab_system" className="approvals-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">System &amp; IT</span>
      </button><button type="button" id="approvals-subtab-compliance" data-legacy-click="setApprovalsSubTab('compliance')" title="EU AI Act &amp; GoBD Verfahrensdokumentation (M49)" className="approvals-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[66px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-85 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150">
      <div className="tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative">
    <svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" stroke="#ef4444" stroke-width="2.1" />
    </svg>
      </div>
      <span className="approvals-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none">AI Act / GoBD</span></button>
    <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
  </header>
  <div id="approvals-split-wrap" className="flex-1 min-h-0 w-full p-2 flex flex-col lg:flex-row gap-2 overflow-hidden">
    <div className="w-full lg:w-1/2 flex flex-col gap-2 min-h-0 overflow-y-auto pr-1">
      <div id="approvals-tab-finance" className="flex flex-col gap-2">
        <div className="p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-calculator w-4 h-4 text-emerald-500" data-lucide-rendered="calculator"><rect width={16} height={20} x="4" y="2" rx="2" /><line x1="8" x2="16" y1="6" y2="6" /><line x1="16" x2="16" y1="14" y2="18" /><path d="M16 10h.01" /><path d="M12 10h.01" /><path d="M8 10h.01" /><path d="M12 14h.01" /><path d="M8 14h.01" /><path d="M12 18h.01" /><path d="M8 18h.01" /></svg>
                <span data-i18n="view.approval_policies.finance_card_title">Finanz-Schwellenwerte &amp; Freigabestufen</span>
              </h3>
              <p data-i18n="view.approval_policies.finance_card_desc" className="text-[11px] text-[var(--muted-foreground)]">Betragsgrenzen für Eingangsbelege, Ausgangsrechnungen und Überweisungen</p>
            </div>
            <span data-i18n="view.approval_policies.gobd_active" className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">GoBD Aktiv</span>
          </div>
          <div className="space-y-3 text-xs">
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <div className="flex items-center justify-between">
                <label data-i18n="view.approval_policies.finance_auto_label" className="font-bold text-[var(--foreground)]">Auto-Freigabe Höchstgrenze (EUR)</label>
                <span className="font-mono text-emerald-500 font-bold" id="val-finance_auto_approval_max">50.00 €</span>
              </div>
              <p data-i18n="view.approval_policies.finance_auto_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Beträge unter dieser Schwelle werden ohne manuelle Prüfung direkt verbucht.</p>
              <div className="flex items-center gap-2 pt-1">
                <input type="number" step="5" min="0" max="500" id="input-finance_auto_approval_max" value="50.00" className="w-28 px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold" />
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('finance_auto_approval_max')" className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <div className="flex items-center justify-between">
                <label data-i18n="view.approval_policies.finance_four_eyes_label" className="font-bold text-[var(--foreground)]">4-Augen-Prüfung Mindestbetrag (EUR)</label>
                <span className="font-mono text-amber-500 font-bold" id="val-finance_four_eyes_min">500.00 €</span>
              </div>
              <p data-i18n="view.approval_policies.finance_four_eyes_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Ab diesem Betrag sind zwei unabhängige Freigaben (z. B. Initiator + Controller) zwingend erforderlich.</p>
              <div className="flex items-center gap-2 pt-1">
                <input type="number" step="50" min="100" max="10000" id="input-finance_four_eyes_min" value="500.00" className="w-28 px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold" />
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('finance_four_eyes_min')" className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <div className="flex items-center justify-between">
                <label data-i18n="view.approval_policies.finance_timeout_label" className="font-bold text-[var(--foreground)]">Eskalationsfrist ohne Rückmeldung (Stunden)</label>
                <span className="font-mono text-sky-500 font-bold" id="val-finance_timeout_hours">24 h</span>
              </div>
              <p data-i18n="view.approval_policies.finance_timeout_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Nach dieser Frist eskaliert der Eintrag mit Alarm-Push an den Admin oder die definierte Urlaubsvertretung.</p>
              <div className="flex items-center gap-2 pt-1">
                <input type="number" step="1" min="1" max="168" id="input-finance_timeout_hours" value="24" className="w-28 px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold" />
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('finance_timeout_hours')" className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div id="approvals-tab-email" className="hidden flex-col gap-2">
        <div className="p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mail-warning w-4 h-4 text-sky-500" data-lucide-rendered="mail-warning"><path d="M22 10.5V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h12.5" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /><path d="M20 14v4" /><path d="M20 22v.01" /></svg>
                <span data-i18n="view.approval_policies.email_card_title">E-Mail-Freigaben &amp; Versandrichtlinien</span>
              </h3>
              <p data-i18n="view.approval_policies.email_card_desc" className="text-[11px] text-[var(--muted-foreground)]">Steuerung der KI-Antwortentwürfe und Whitelists</p>
            </div>
            <span data-i18n="view.approval_policies.queue_active" className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-500 border border-sky-500/20">Queue Aktiv</span>
          </div>
          <div className="space-y-3 text-xs">
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <label data-i18n="view.approval_policies.email_require_label" className="font-bold text-[var(--foreground)]">Freigabepflicht für externe E-Mail-Entwürfe</label>
              <p data-i18n="view.approval_policies.email_require_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Verlangt manuelle 1-Klick-Freigabe in der Inbox vor dem SMTP-Versand.</p>
              <div className="flex items-center gap-2 pt-1">
                <select id="input-email_require_approval" className="px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono">
                  <option data-i18n="view.approval_policies.opt_enabled_check_all" value="true">Aktiviert (Alle externen Mails prüfen)</option>
                  <option data-i18n="view.approval_policies.opt_disabled_auto" value="false">Deaktiviert (Auto-Versand)</option>
                </select>
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('email_require_approval')" className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <label data-i18n="view.approval_policies.email_timeout_label" className="font-bold text-[var(--foreground)]">E-Mail-Eskalationsfrist (Stunden)</label>
              <p data-i18n="view.approval_policies.email_timeout_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Frist bis zur Erinnerung für unbeantwortete E-Mails.</p>
              <div className="flex items-center gap-2 pt-1">
                <input type="number" id="input-email_timeout_hours" value="12" className="w-28 px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono font-bold" />
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('email_timeout_hours')" className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <label data-i18n="view.approval_policies.email_whitelist_label" className="font-bold text-[var(--foreground)]">Whitelist für internen Direktversand</label>
              <p data-i18n="view.approval_policies.email_whitelist_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Kommagetrennte Liste vertrauenswürdiger Domains.</p>
              <div className="flex items-center gap-2 pt-1">
                <input type="text" id="input-email_whitelist_domains" value="internal,archon-os.internal" className="flex-1 px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono" />
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('email_whitelist_domains')" className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div id="approvals-tab-system" className="hidden flex-col gap-2">
        <div className="p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-cpu w-4 h-4 text-indigo-500" data-lucide-rendered="cpu"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width={16} height={16} rx="2" /><rect x="8" y="8" width={8} height={8} rx="1" /></svg>
                <span data-i18n="view.approval_policies.system_card_title">System- &amp; Sicherheits-Policies</span>
              </h3>
              <p data-i18n="view.approval_policies.system_card_desc" className="text-[11px] text-[var(--muted-foreground)]">Freigaberegeln für API-Keys, Scopes &amp; Notfall-Overrides</p>
            </div>
            <span data-i18n="view.approval_policies.rbac_safe" className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">RBAC Safe</span>
          </div>
          <div className="space-y-3 text-xs">
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <label data-i18n="view.approval_policies.system_keys_label" className="font-bold text-[var(--foreground)]">Bestätigung für neue API-Keys mit Schreibrechten</label>
              <p data-i18n="view.approval_policies.system_keys_desc" className="text-[10.5px] text-[var(--muted-foreground)]">Verhindert die ungeprüfte Ausgabe von Administrator- und Kanban-Write Tokens.</p>
              <div className="flex items-center gap-2 pt-1">
                <select id="input-system_require_approval_keys" className="px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono">
                  <option data-i18n="view.approval_policies.opt_require_confirm" value="true">Zwingende Bestätigung erforderlich</option>
                  <option data-i18n="view.approval_policies.opt_allow_direct" value="false">Direkte Erstellung erlauben</option>
                </select>
                <button data-i18n="view.approval_policies.save" type="button" data-legacy-click="savePolicySetting('system_require_approval_keys')" className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-[11px] font-bold cursor-pointer transition">Speichern</button>
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--secondary)]/30 border border-[var(--border)] space-y-1">
              <label data-i18n="view.approval_policies.bypass_label" className="font-bold text-[var(--foreground)]">Notfall-Bypass (Emergency Override)</label>
              <p className="text-[10.5px] text-rose-400">NICHT IMPLEMENTIERT (Audit W4): dieses Gate hat keinen Backend-Consumer. Ein Aktivieren löst keinen Bypass und keinen Alarm aus.</p>
              <div className="flex items-center gap-2 pt-1 opacity-50">
                <select id="input-system_emergency_bypass" disabled className="px-2 py-1 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs font-mono">
                  <option data-i18n="view.approval_policies.opt_normal_operation" value="false">Normalbetrieb (Bypass Inaktiv)</option>
                  <option data-i18n="view.approval_policies.opt_bypass_active" value="true">Notfall-Bypass (Aktiviert - Achtung!)</option>
                </select>
                <button data-i18n="view.approval_policies.save" type="button" disabled data-legacy-click="savePolicySetting('system_emergency_bypass')" className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono text-[11px] font-bold cursor-not-allowed transition">Speichern</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-[var(--foreground)] flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-link w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="link"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
            <span data-i18n="view.approval_policies.audit_title">GoBD SHA-256 Hashverkettung (Letzte Revisionsänderungen)</span>
          </h4>
          <button type="button" data-legacy-click="verifyApprovalsAuditChain()" className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle w-3 h-3" data-lucide-rendered="check-circle"><path d="M21.801 10A10 10 0 1 1 17 3.335" /><path d="m9 11 3 3L22 4" /></svg> <span data-i18n="view.approval_policies.verify_chain">Kette prüfen</span>
          </button>
        </div>
        <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-1.5 font-mono text-[9.5px]">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[var(--muted-foreground)] border-b border-[var(--border)]">
                <th data-i18n="view.approval_policies.th_time" className="p-1">Zeit</th>
                <th data-i18n="view.approval_policies.th_action" className="p-1">Aktion</th>
                <th data-i18n="view.approval_policies.th_user" className="p-1">User</th>
                <th data-i18n="view.approval_policies.th_hash" className="p-1">Hash</th>
              </tr>
            </thead>
            <tbody id="approvals-audit-tbody">
            </tbody>
          </table>
        </div>
      </div>
    </div>
    <div className="w-full lg:w-1/2 flex flex-col gap-2 min-h-0 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs p-3 overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border)] pb-2 shrink-0">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-inbox w-4 h-4 text-amber-500" data-lucide-rendered="inbox"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12" /><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></svg>
            <span data-i18n="view.approval_policies.queue_title">Warteschlange &amp; Offene Freigaben</span>
          </h3>
          <span id="approvals-queue-count" className="px-2 py-0.2 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)]">0</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" data-legacy-click="loadApprovalRequests()" className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition cursor-pointer" data-i18n-title="view.approval_policies.refresh_title" title="Aktualisieren">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5 text-sky-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg>
          </button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 bg-[var(--card)] z-10 text-[11px] font-mono text-[var(--muted-foreground)] border-b border-[var(--border)]">
            <tr>
              <th data-i18n="view.approval_policies.th_id_title" className="py-1.5 px-2">ID &amp; Titel</th>
              <th data-i18n="view.approval_policies.th_area" className="py-1.5 px-2">Bereich</th>
              <th data-i18n="view.approval_policies.th_amount" className="py-1.5 px-2 text-right">Betrag</th>
              <th data-i18n="view.approval_policies.th_status" className="py-1.5 px-2 text-center">Status</th>
              <th data-i18n="view.approval_policies.th_action" className="py-1.5 px-2 text-right">Aktion</th>
            </tr>
          </thead>
          <tbody id="approvals-queue-tbody" className="divide-y divide-[var(--border)] font-sans">
          </tbody>
        </table>
      </div>
      <div id="approvals-reject-dialog" className="hidden p-2.5 rounded-xl border border-rose-500/30 bg-rose-500/5 space-y-2 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-rose-500 flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x-circle w-3.5 h-3.5" data-lucide-rendered="x-circle"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg> <span data-i18n="view.approval_policies.reject_title">Freigabe ablehnen</span>
          </span>
          <button type="button" data-legacy-click="closeRejectDialog()" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">×</button>
        </div>
        <input type="hidden" id="reject-target-req-id" />
        <input type="text" id="reject-reason-input" data-i18n-placeholder="view.approval_policies.ph_reject_reason" placeholder="Begründung für die Ablehnung eingeben..." className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-[var(--border)] text-xs" />
        <div className="flex justify-end gap-1.5">
          <button data-i18n="view.approval_policies.cancel" type="button" data-legacy-click="closeRejectDialog()" className="px-2.5 py-1 rounded-lg border border-[var(--border)] text-xs">Abbrechen</button>
          <button data-i18n="view.approval_policies.reject_confirm" type="button" data-legacy-click="confirmRejectRequest()" className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs">Unwiderruflich ablehnen</button>
        </div>
      </div>
    </div>
  </div>
  <div id="approvals-autonomy-wrap" className="hidden flex-1 min-h-0 w-full overflow-y-auto p-4 custom-scrollbar">
    <div className="max-w-7xl mx-auto">
<div id="approvals-tab-autonomy" className="space-y-4 text-xs">
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/10 text-indigo-600 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-5 h-5" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
              </div>
              <div>
                <h4 className="font-bold text-xs uppercase font-mono tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.autonomie_resilienz_enterprise_module_36_s">Autonomie-, Resilienz- &amp; Enterprise-Module (36 Subsysteme)</h4>
                <p className="text-[11px] text-[var(--muted-foreground)]" data-i18n="settings.autonomy.36_module_gegliedert_in_8_bereiche_modul_1">36 Module gegliedert in 8 Bereiche: Modul 1 (Sleep-Cycle), Module 2–6 (Kernel &amp; Resilienz), Module 7–11 (Governance &amp; Flotte) und Module 12–36 (Performance, Gedächtnis, Durable Execution, Security &amp; Schwarm-Intelligenz).</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" data-legacy-click="loadAutonomyModulesSettings(); loadMemoryConsolidationSettings();" className="shadcn-btn-outline px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3.5 h-3.5" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="settings.autonomy.neu_laden">Neu laden</span>
              </button>
              <button type="button" data-legacy-click="saveAutonomyModulesSettings(true); saveMemoryConsolidationSettings();" className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg> <span data-i18n="settings.autonomy.alle_36_module_speichern">Alle 36 Module speichern</span>
              </button>
            </div>
          </div>
          <div id="section-memory-consolidation" className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-moon w-4 h-4 text-indigo-500" data-lucide-rendered="moon"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_1_naechtliche_gedaechtnis_konsolid">Bereich 1: Nächtliche Gedächtnis-Konsolidierung &amp; Sleep-Cycle Wartung (Modul 1)</h5>
              </div>
              <span id="memory-consolidation-last-run-badge" className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 font-semibold" data-i18n="settings.autonomy.kein_durchlauf_vermerkt">Kein Durchlauf vermerkt</span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] leading-snug" data-i18n="settings.autonomy.konsolidiert_temporaere_traces_bereinigt_a">Konsolidiert temporäre Traces, bereinigt alte Heartbeat-Audit-Logs und komprimiert das Langzeitgedächtnis während inaktiver Ruhephasen.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="flex items-center justify-between p-3 rounded-lg border border-[var(--border)] bg-[var(--card)]">
                <div>
                  <span className="font-bold text-xs text-[var(--foreground)] block" data-i18n="settings.autonomy.modul_1_sleep_cycle_aktiv">Modul 1: Sleep-Cycle aktiv</span>
                  <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.autonomy.automatische_ausfuehrung">Automatische Ausführung</span>
                </div>
                <input type="checkbox" id="cfg-memory-consolidation-enabled" className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)]">
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.autonomy.ausfuehrungszeit">Ausführungszeit</label>
                <input type="time" id="cfg-memory-consolidation-time" value="03:00" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1 text-xs text-[var(--foreground)] font-mono focus:outline-none cursor-pointer" />
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.autonomy.taeglicher_ruhe_zeitpunkt">Täglicher Ruhe-Zeitpunkt</span>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)]">
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.autonomy.aufbewahrungs_frist">Aufbewahrungs-Frist</label>
                <div className="flex items-center gap-1.5">
                  <input type="number" id="cfg-memory-consolidation-retention" min="1" max="365" step="1" value="14" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2.5 py-1 text-xs text-[var(--foreground)] font-mono focus:outline-none" />
                  <span className="text-[10px] font-mono text-[var(--muted-foreground)] shrink-0" data-i18n="settings.autonomy.tage">Tage</span>
                </div>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.autonomy.logs_aelter_als_n_tage_loeschen">Logs älter als n Tage löschen</span>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)]">
                <label className="block text-[10.5px] font-mono uppercase font-bold text-[var(--muted-foreground)] mb-1" data-i18n="settings.autonomy.pruning_schwelle">Pruning-Schwelle</label>
                <select id="cfg-memory-consolidation-similarity" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs text-[var(--foreground)] font-mono focus:outline-none cursor-pointer">
                  <option value="0.95" data-i18n="settings.autonomy.0_95_sehr_konservativ">0.95 (Sehr konservativ)</option>
                  <option value="0.92" selected data-i18n="settings.autonomy.0_92_ausgewogen_standard">0.92 (Ausgewogen / Standard)</option>
                  <option value="0.88" data-i18n="settings.autonomy.0_88_aggressive_bereinigung">0.88 (Aggressive Bereinigung)</option>
                </select>
                <span className="text-[10px] text-[var(--muted-foreground)]" data-i18n="settings.autonomy.deduplizierungs_filter">Deduplizierungs-Filter</span>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-[var(--border)]/60 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-muted-custom">
                <input type="checkbox" id="cfg-memory-consolidation-prune-logs" checked className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500" />
                <span className="text-[11px]" data-i18n="settings.autonomy.unkritische_heartbeat_logs_alte_traces_sof">Unkritische Heartbeat-Logs &amp; alte Traces sofort freigeben</span>
              </label>
              <button type="button" data-legacy-click="triggerManualMemoryConsolidation()" id="btn-manual-consolidation" className="shadcn-btn-outline px-3 py-1.5 text-xs flex items-center gap-1.5 font-bold cursor-pointer text-indigo-600 dark:text-indigo-400 border-indigo-500/30 hover:bg-indigo-500/10">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-3.5 h-3.5" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg> <span data-i18n="settings.autonomy.jetzt_manuell_konsolidieren">Jetzt manuell konsolidieren</span>
              </button>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sliders w-4 h-4 text-emerald-500" data-lucide-rendered="sliders"><path d="M10 8h4" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M17 16h4" /><path d="M19 12V3" /><path d="M19 21v-5" /><path d="M3 14h4" /><path d="M5 10V3" /><path d="M5 21v-7" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_2_kernel_resilienz_sandbox_debugge">Bereich 2: Kernel-, Resilienz-, Sandbox- &amp; Debugger-Steuerung (Paket A — Module 2 bis 6)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.schwellenwerte_hauptschalter">Schwellenwerte &amp; Hauptschalter</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_2_concurrency_deadlock_waechter">Modul 2: Concurrency &amp; Deadlock-Wächter</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="aut-deadlock-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.auto_recovery">Auto-Recovery</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_worker">Max Worker</label>
                    <input type="number" id="aut-conc-max-agents" min="1" max="16" value="4" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.queue_limit_s">Queue-Limit (s)</label>
                    <input type="number" id="aut-conc-queue-timeout" min="10" max="600" value="60" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.stagnation_s">Stagnation (s)</label>
                    <input type="number" id="aut-deadlock-stagnation" min="15" max="600" value="45" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_3_loop_killer_circuit_breaker">Modul 3: Loop-Killer &amp; Circuit-Breaker</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-cb-loop-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.loop_guard">Loop-Guard</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-cb-clipper-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.clipper">Clipper</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_identisch">Max Identisch</label>
                    <input type="number" id="aut-cb-identical-turns" min="2" max="10" value="3" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.jaccard_limit">Jaccard-Limit</label>
                    <input type="number" id="aut-cb-jaccard" step="0.02" min="0.70" max="0.99" value="0.90" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_schritte">Max Schritte</label>
                    <input type="number" id="aut-cb-max-steps" min="5" max="100" value="15" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_4_autonome_task_selbstheilung_git_ro">Modul 4: Autonome Task-Selbstheilung &amp; Git-Rollback</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-healer-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-healer-git-rollback" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.git_rollback">Git-Rollback</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_reparaturversuche">Max Reparaturversuche</label>
                    <input type="number" id="aut-healer-max-attempts" min="1" max="10" value="3" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.reparatur_modell">Reparatur-Modell</label>
                    <input type="text" id="aut-healer-model" value="deepseek/deepseek-chat" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_5_ephemeral_docker_sandbox">Modul 5: Ephemeral Docker Sandbox</span>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-sandbox-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-sandbox-network" className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.netzwerk">Netzwerk</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono" title="Verbindet Worker mit archon-worker-zero-egress_net (--internal, ohne Internet-Route, mit Zugriff auf lokales On-Premise Ollama)" data-i18n-title="settings.autonomy.worker_zero_egress_title">
                      <input type="checkbox" id="aut-sandbox-zero-egress-net" className="rounded text-emerald-600" />
                      <span data-i18n="settings.autonomy.worker_zero_egress">Worker Zero-Egress</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.ram_mb">RAM (MB)</label>
                    <input type="number" id="aut-sandbox-ram" min="128" max="4096" step="128" value="512" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.cpu_kerne">CPU-Kerne</label>
                    <input type="number" id="aut-sandbox-cpu" min="0.5" max="8.0" step="0.5" value="1.0" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.timeout_s">Timeout (s)</label>
                    <input type="number" id="aut-sandbox-timeout" min="5" max="300" value="30" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_6_time_travel_debugger_pre_write_sna">Modul 6: Time-Travel Debugger &amp; Pre-Write Snapshots</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-tt-tracing-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.step_tracing_aktiv">Step-Tracing aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-tt-snapshots-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_gzip_snapshots_vor_schreibzugriffen">Auto Gzip-Snapshots vor Schreibzugriffen</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_gespeicherte_datei_snapshots_ringpuffe">Max. gespeicherte Datei-Snapshots (Ringpuffer)</label>
                    <input type="number" id="aut-tt-max-snapshots" min="10" max="500" value="50" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_aufgezeichnete_trace_schritte_pro_task">Max. aufgezeichnete Trace-Schritte pro Task</label>
                    <input type="number" id="aut-tt-max-steps" min="10" max="1000" value="100" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield w-4 h-4 text-amber-500" data-lucide-rendered="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_3_governance_schiedsgericht_war_ro">Bereich 3: Governance, Schiedsgericht, War-Room, SLAs &amp; Flotten-Hygiene (Paket B — Module 7 bis 11)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.zero_trust_hintergrund_automatisierung">Zero-Trust &amp; Hintergrund-Automatisierung</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_7_konsens_gate_tri_agent_schiedsgeri">Modul 7: Konsens-Gate &amp; Tri-Agent Schiedsgericht</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="aut-cons-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.gate_aktiv">Gate aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.ab_prioritaet">Ab Priorität</label>
                    <select id="aut-cons-min-prio" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-1 text-xs font-mono">
                      <option value="1" data-i18n="settings.autonomy.p1_alle">P1 (Alle)</option>
                      <option value="2" data-i18n="settings.autonomy.p2_wichtig">P2 (Wichtig)</option>
                      <option value="3" selected data-i18n="settings.autonomy.p3_kritisch">P3 (Kritisch)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.modus">Modus</label>
                    <select id="aut-cons-mode" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-1 text-xs font-mono">
                      <option value="dual_gate" data-i18n="settings.autonomy.dual_critic">Dual-Critic</option>
                      <option value="tri_agent_council" selected data-i18n="settings.autonomy.3er_rat">3er-Rat</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.mehrheit">Mehrheit</label>
                    <select id="aut-cons-majority" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-1.5 py-1 text-xs font-mono">
                      <option value="two_thirds" selected data-i18n="settings.autonomy.2_3_mehrheit">2/3 Mehrheit</option>
                      <option value="unanimous" data-i18n="settings.autonomy.einstimmig_3_3">Einstimmig (3/3)</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_8_war_room_pre_mortem_risiko_simulat">Modul 8: War-Room &amp; Pre-Mortem Risiko-Simulation</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-war-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-war-auto" className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_vor_p3">Auto vor P3</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.blockade_ab_risiko">Blockade ab Risiko</label>
                    <select id="aut-war-threshold" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono">
                      <option value="MEDIUM" data-i18n="settings.autonomy.medium">MEDIUM</option>
                      <option value="HIGH" selected data-i18n="settings.autonomy.high">HIGH</option>
                      <option value="CRITICAL" data-i18n="settings.autonomy.critical">CRITICAL</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.simulations_modell">Simulations-Modell</label>
                    <input type="text" id="aut-war-model" value="deepseek/deepseek-chat" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_9_sla_vertraege_inter_agent_handoff">Modul 9: SLA-Verträge &amp; Inter-Agent Handoff-Desk</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-sla-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-sla-autoreject" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_reject">Auto-Reject</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.min_lieferlaenge_zeichen">Min. Lieferlänge (Zeichen)</label>
                    <input type="number" id="aut-sla-min-len" min="10" max="5000" value="100" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_turnaround_min">Max. Turnaround (Min.)</label>
                    <input type="number" id="aut-sla-turnaround" min="5" max="1440" value="60" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_10_inbox_watcher_proaktives_morgen_s">Modul 10: Inbox-Watcher &amp; Proaktives Morgen-Standup</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-inbox-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.watcher">Watcher</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-standup-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.standup">Standup</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.scan_intervall_sek">Scan-Intervall (Sek.)</label>
                    <input type="number" id="aut-inbox-interval" min="2" max="300" value="5" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.standup_uhrzeit">Standup-Uhrzeit</label>
                    <input type="time" id="aut-standup-time" value="08:00" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-2">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_11_flotten_selbstheilung_db_backups">Modul 11: Flotten-Selbstheilung, DB-Backups, Secret-Masker &amp; Browser-Audit</span>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-fleet-autorestart" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_container_restart">Auto-Container-Restart</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-fleet-secret-mask" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.secret_schwaerzung">Secret-Schwärzung</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="aut-fleet-browser-audit" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.browser_screenshot_audit">Browser Screenshot-Audit</span>
                    </label>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.sqlite_backup_aufbewahrung_tage">SQLite-Backup Aufbewahrung (Tage):</label>
                    <input type="number" id="aut-fleet-backup-days" min="1" max="90" value="7" className="w-20 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.module_2_bis_11_sichern">Module 2 bis 11 sichern</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-zap w-4 h-4 text-emerald-500" data-lucide-rendered="zap"><path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_4_performance_core_durchsatz_skali">Bereich 4: Performance-Core, Durchsatz-Skalierung &amp; Token-Effizienz (Paket 1 — Module 12 bis 16)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.semantic_cache_map_reduce_hedging_batch_i">Semantic-Cache, Map-Reduce, Hedging &amp; Batch-I/O</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_12_semantischer_prompt_response_cach">Modul 12: Semantischer Prompt- &amp; Response-Cache</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="perf-semcache-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.cache_aktiv">Cache aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.cosine_schwelle">Cosine-Schwelle</label>
                    <input type="number" id="perf-semcache-similarity" min="0.70" max="1.00" step="0.01" value="0.95" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.ttl_stunden">TTL (Stunden)</label>
                    <input type="number" id="perf-semcache-ttl" min="1" max="720" value="24" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_eintraege">Max. Einträge</label>
                    <input type="number" id="perf-semcache-max" min="50" max="10000" value="500" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_13_paralleles_map_reduce_fan_out_fan">Modul 13: Paralleles Map-Reduce (Fan-Out / Fan-In)</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="perf-mapreduce-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.fan_out_aktiv">Fan-Out aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_worker_2">Max. Worker</label>
                    <input type="number" id="perf-mapreduce-workers" min="1" max="16" value="4" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.chunk_timeout_s">Chunk-Timeout (s)</label>
                    <input type="number" id="perf-mapreduce-timeout" min="5" max="300" value="30" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.ab_elementen">Ab Elementen</label>
                    <input type="number" id="perf-mapreduce-min-items" min="2" max="20" value="3" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_14_speculative_fast_routing_latenz_h">Modul 14: Speculative Fast-Routing &amp; Latenz-Hedging</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="perf-hedge-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.hedging_aktiv">Hedging aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.hedge_verzoegerung_sek">Hedge-Verzögerung (Sek.)</label>
                    <input type="number" id="perf-hedge-delay" min="0.5" max="30.0" step="0.5" value="2.5" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.schnelles_fallback_modell">Schnelles Fallback-Modell</label>
                    <input type="text" id="perf-hedge-model" value="deepseek/deepseek-chat" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_15_dynamisches_context_compaction_tr">Modul 15: Dynamisches Context-Compaction &amp; Truncation</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="perf-compact-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.compactor_aktiv">Compactor aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.trigger_ab_tokens">Trigger ab Tokens</label>
                    <input type="number" id="perf-compact-threshold" min="1000" max="64000" step="500" value="6000" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.original_behaltene_turns">Original behaltene Turns</label>
                    <input type="number" id="perf-compact-keep" min="1" max="20" value="4" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_16_sqlite_wal_connection_pool_async">Modul 16: SQLite WAL Connection-Pool &amp; Async Write-Batching</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="perf-batch-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.ram_write_batching_aktiv">RAM Write-Batching aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.batch_groesse_events_pro_commit">Batch-Größe (Events pro Commit)</label>
                    <input type="number" id="perf-batch-size" min="5" max="500" value="25" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_flush_intervall_sek">Max. Flush-Intervall (Sek.)</label>
                    <input type="number" id="perf-batch-interval" min="0.5" max="60.0" step="0.5" value="2.0" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div className="flex justify-end">
                    <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.module_12_bis_16_sichern">Module 12 bis 16 sichern</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-database w-4 h-4 text-purple-500" data-lucide-rendered="database"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5V19A9 3 0 0 0 21 19V5" /><path d="M3 12A9 3 0 0 0 21 12" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_5_moderne_gedaechtnis_rag_architek">Bereich 5: Moderne Gedächtnis- &amp; RAG-Architektur (Paket 2 — Module 17 bis 21)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.hybrid_fts5_knowledge_graph_crag_core_memo">Hybrid-FTS5, Knowledge-Graph, CRAG, Core-Memory &amp; Citations</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_17_hybrid_search_bm25_fts5_vektor_rr">Modul 17: Hybrid-Search (BM25 FTS5 + Vektor RRF)</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="mem2-hybrid-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.rrf_fusion_aktiv">RRF-Fusion aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.rrf_konstante_k">RRF-Konstante (k)</label>
                    <input type="number" id="mem2-hybrid-rrfk" min="10" max="200" value="60" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.bm25_gewicht">BM25-Gewicht</label>
                    <input type="number" id="mem2-hybrid-bm25w" min="0.0" max="1.0" step="0.1" value="0.5" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.top_k_treffer">Top-K Treffer</label>
                    <input type="number" id="mem2-hybrid-topk" min="1" max="25" value="5" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_18_lokaler_knowledge_graph_tripel_st">Modul 18: Lokaler Knowledge-Graph (Tripel-Store)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-kg-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-kg-autoextract" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_tripel">Auto-Tripel</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_graph_hops">Max. Graph-Hops</label>
                    <input type="number" id="mem2-kg-hops" min="1" max="5" value="2" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.min_konfidenz">Min. Konfidenz</label>
                    <input type="number" id="mem2-kg-conf" min="0.1" max="1.0" step="0.05" value="0.70" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_19_agentic_corrective_rag_crag">Modul 19: Agentic Corrective RAG (CRAG)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-crag-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-crag-rewrite" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_rewrite">Auto-Rewrite</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.min_relevanz_score">Min. Relevanz-Score</label>
                    <input type="number" id="mem2-crag-threshold" min="0.10" max="0.95" step="0.05" value="0.45" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_rewrite_versuche">Max. Rewrite-Versuche</label>
                    <input type="number" id="mem2-crag-attempts" min="0" max="5" value="2" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_20_2_stufen_core_memory_memgpt_pinne">Modul 20: 2-Stufen Core-Memory (MemGPT Pinned Blocks)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-core-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-core-inject" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.prompt_inject">Prompt-Inject</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_pinned_bloecke">Max. Pinned-Blöcke</label>
                    <input type="number" id="mem2-core-maxblocks" min="1" max="30" value="10" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.zeichen_pro_block">Zeichen pro Block</label>
                    <input type="number" id="mem2-core-maxchars" min="100" max="5000" step="100" value="800" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-2">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_21_automatisches_citation_quellen_pi">Modul 21: Automatisches Citation- &amp; Quellen-Pinning (Anti-Halluzination)</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-cit-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.pinning_aktiv">Pinning aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-cit-inline" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.inline_quelle_id">Inline [Quelle: ID]</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="mem2-cit-footer" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.quellen_footer_anhaengen">Quellen-Footer anhängen</span>
                    </label>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.min_beleg_abdeckungsquote">Min. Beleg-Abdeckungsquote (%):</label>
                    <input type="number" id="mem2-cit-coverage" min="10" max="100" value="60" className="w-20 bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.module_17_bis_21_sichern">Module 17 bis 21 sichern</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check-circle-2 w-4 h-4 text-sky-500" data-lucide-rendered="check-circle-2"><circle cx="12" cy="12" r="10" /><path d="m16 9-5.5 5.5L8 12" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_6_zuverlaessige_ausfuehrung_determ">Bereich 6: Zuverlässige Ausführung &amp; Determinismus (Paket 3 — Module 22 bis 26)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.json_grammar_checkpoints_idempotency_dry_r">JSON-Grammar, Checkpoints, Idempotency, Dry-Run &amp; DLQ</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_22_structured_outputs_json_schema_ga">Modul 22: Structured Outputs &amp; JSON-Schema-Garantie</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-json-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-json-repair" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_repair">Auto-Repair</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.strikte_schema_pruefung">Strikte Schema-Prüfung</label>
                    <select id="dur3-json-strict" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono">
                      <option value="true" selected data-i18n="settings.autonomy.ja_default_fill_cast">Ja (Default-Fill &amp; Cast)</option>
                      <option value="false" data-i18n="settings.autonomy.nein_nur_syntax">Nein (Nur Syntax)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_repair_versuche">Max. Repair-Versuche</label>
                    <input type="number" id="dur3-json-attempts" min="1" max="5" value="2" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_23_durable_workflow_checkpointing">Modul 23: Durable Workflow Checkpointing</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-cp-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-cp-autoresume" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_resume">Auto-Resume</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.checkpoint_alle_n_schritte">Checkpoint alle N Schritte</label>
                    <input type="number" id="dur3-cp-steps" min="1" max="20" value="1" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.aufbewahrung_tage">Aufbewahrung (Tage)</label>
                    <input type="number" id="dur3-cp-retention" min="1" max="90" value="14" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_24_idempotency_guard_deduplizierung">Modul 24: Idempotency-Guard (Deduplizierung)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-idem-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-idem-block" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.duplikate_blockieren">Duplikate blockieren</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.sperrfrist_fuer_identische_tool_calls_stun">Sperrfrist für identische Tool-Calls (Stunden)</label>
                  <input type="number" id="dur3-idem-ttl" min="1" max="720" value="24" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_25_dry_run_shadow_mode">Modul 25: Dry-Run / Shadow-Mode</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="dur3-shadow-enabled" className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.globaler_shadow_mode">Globaler Shadow-Mode</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="dur3-shadow-writes" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.schreib_tools_abfangen">Schreib-Tools abfangen</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="dur3-shadow-apis" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.externe_apis_abfangen">Externe APIs abfangen</span>
                  </label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-2">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_26_dead_letter_queue_dlq_auto_replay">Modul 26: Dead-Letter-Queue (DLQ) &amp; Auto-Replay-Manager</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-dlq-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.dlq_aktiv">DLQ aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="dur3-dlq-autoreplay" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_replay_mit_backoff">Auto-Replay mit Backoff</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_replay_versuche">Max. Replay-Versuche</label>
                    <input type="number" id="dur3-dlq-retries" min="1" max="20" value="3" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.basis_backoff_sek">Basis-Backoff (Sek.)</label>
                    <input type="number" id="dur3-dlq-backoff" min="2" max="600" value="10" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div className="flex justify-end">
                    <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.module_22_bis_26_sichern">Module 22 bis 26 sichern</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-lock w-4 h-4 text-rose-500" data-lucide-rendered="lock"><rect width={18} height={11} x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_7_sicherheit_datenschutz_enterpris">Bereich 7: Sicherheit, Datenschutz &amp; Enterprise-Governance (Paket 4 — Module 27 bis 31)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.pii_scrubber_egress_firewall_rbac_jails_li">PII-Scrubber, Egress-Firewall, RBAC-Jails, Linter &amp; Receipts</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_27_bidirektionaler_pii_scrubber_dsgv">Modul 27: Bidirektionaler PII-Scrubber (DSGVO)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-pii-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-pii-rehydrate" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.re_hydrate">Re-Hydrate</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-pii-emails" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.e_mails">E-Mails</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-pii-phones" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.telefon">Telefon</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-pii-ibans" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.ibans">IBANs</span>
                  </label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_28_ausgehende_netzwerk_allowlist_egr">Modul 28: Ausgehende Netzwerk-Allowlist (Egress-Firewall)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-egress-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-egress-blockip" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.raw_ips_sperren">Raw-IPs sperren</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.erlaubte_ziel_domains_kommagetrennt">Erlaubte Ziel-Domains (kommagetrennt)</label>
                  <input type="text" id="sec4-egress-domains" value="openrouter.ai, api.openai.com, generativelanguage.googleapis.com, api.anthropic.com, api.groq.com, github.com, localhost, 127.0.0.1" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_29_granulare_agenten_rbac_datei_scop">Modul 29: Granulare Agenten-RBAC &amp; Datei-Scope-Jails</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-rbac-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.rbac_aktiv">RBAC aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-rbac-jail" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.path_jail">Path-Jail</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-rbac-dotenv" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.env_sperre">.env Sperre</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-rbac-sysdirs" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.system_dirs">System-Dirs</span>
                  </label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_30_deterministischer_output_linter_p">Modul 30: Deterministischer Output-Linter &amp; Policy-Checker</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-lint-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.linter_aktiv">Linter aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-lint-slop" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.anti_ai_slop">Anti-AI-Slop</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-lint-destr" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.shell_blocker">Shell-Blocker</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="sec4-lint-autoclean" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.auto_clean">Auto-Clean</span>
                  </label>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-2">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_31_manipulationssichere_execution_re">Modul 31: Manipulationssichere Execution Receipts (SHA-256 Hash-Kette)</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-rcpt-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.quittungen_aktiv">Quittungen aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-rcpt-chain" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.sha_256_hash_verkettung">SHA-256 Hash-Verkettung</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-rcpt-cost" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.usd_kostenaufschluesselung">USD-Kostenaufschlüsselung</span>
                    </label>
                  </div>
                </div>
              </div>
              <div id="sec4-zero-egress-governance-card" className="p-3.5 rounded-lg border border-emerald-500/30 bg-[var(--card)] space-y-3 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-2 flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.mod32_title">Modul 32: Zero-Egress Gate, Privacy-Router Hard-Block &amp; LLM-Dispatch SHA-256 Ledger</span>
                    <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-400 border border-teal-500/30 text-[9.5px] font-mono font-bold" title="Revisionspflicht nach GoBD / ISO 27001: Jeder LLM-Dispatch protokolliert Provider, Modell, Ziel-Host &amp; Ziel-Endpunkt unveränderbar in der SHA-256-Hashkette" data-i18n-title="settings.autonomy.mod32_audit_enforced_title" data-i18n="settings.autonomy.mod32_audit_enforced">SHA-256 Dispatch-Audit: ERZWUNGEN</span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-ze-sensitive" checked className="rounded text-emerald-600" />
                      <span data-i18n="settings.autonomy.ze_sensitive_routing">Sensibles Lokal-Routing</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-ze-hardblock" checked className="rounded text-rose-600" />
                      <span data-i18n="settings.autonomy.ze_hard_block">Hard-Block (Lokal offline)</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-ze-strict" className="rounded text-amber-600" />
                      <span data-i18n="settings.autonomy.ze_strict">Strict Zero-Egress (Alle)</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="sec4-ze-noprefetch" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.ze_no_prefetch">Cloud-Prefetch-Sperre</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)] mb-0.5" data-i18n="settings.autonomy.ze_local_url_label">Lokaler On-Premise Endpunkt (`LOCAL_ON_PREM`)</label>
                    <input type="text" id="sec4-ze-local-url" value="http://127.0.0.1:11434/v1" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)] mb-0.5" data-i18n="settings.autonomy.ze_local_model_label">Lokales On-Premise Modell</label>
                    <input type="text" id="sec4-ze-local-model" value="llama3.2" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)] mb-0.5" data-i18n="settings.autonomy.ze_worker_net_label">Isoliertes Worker-Docker-Netz (`Internal=true`)</label>
                    <input type="text" id="sec4-ze-worker-net" value="archon-worker-zero-egress_net" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--muted-foreground)] mb-0.5" data-i18n="settings.autonomy.ze_categories_label">Geschützte Kategorien für Hard-Block (kommagetrennt)</label>
                  <input type="text" id="sec4-ze-categories" value="finance, finanzen, receipts, buchhaltung, erp, invoices, contracts, verträge, crm, kunden, gdpr, dsgvo, personalakte, hr" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                </div>
                <div id="sec4-ze-posture-box" className="hidden p-2 rounded text-[10.5px] font-mono border border-[var(--border)] bg-[var(--background)]"></div>
                <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                  <button type="button" data-legacy-click="window.verifyZeroEgressSettingsPosture &amp;&amp; window.verifyZeroEgressSettingsPosture('sec4-ze-posture-box')" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-semibold transition flex items-center gap-1.5 cursor-pointer">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-shield-check w-3.5 h-3.5 text-emerald-500" data-lucide-rendered="shield-check"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg> <span data-i18n="settings.autonomy.ze_verify_btn">Zero-Egress, Worker-Netz &amp; SHA-256-Kette prüfen</span>
                  </button>
                  <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.module_27_bis_31_sichern">Module 27 bis 31 sichern</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-sparkles w-4 h-4 text-teal-500" data-lucide-rendered="sparkles"><path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" /><path d="M20 2v4" /><path d="M22 4h-4" /><circle cx="4" cy="20" r="2" /></svg>
                <h5 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]" data-i18n="settings.autonomy.bereich_8_selbst_optimierung_evaluation_sc">Bereich 8: Selbst-Optimierung, Evaluation &amp; Schwarm-Intelligenz (Paket 5 — Module 32 bis 36)</h5>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.textgrad_gold_evals_bandit_router_squads_b">TextGrad, Gold-Evals, Bandit-Router, Squads &amp; Backpressure</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_32_autonome_prompt_selbstoptimierung">Modul 32: Autonome Prompt-Selbstoptimierung (DSPy / TextGrad)</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-popt-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-popt-autoapply" className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_apply">Auto-Apply</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.ab_fehleranzahl">Ab Fehleranzahl</label>
                    <input type="number" id="evo5-popt-minfail" min="1" max="20" value="3" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_neue_regeln">Max. neue Regeln</label>
                    <input type="number" id="evo5-popt-maxrules" min="1" max="15" value="5" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_33_gold_standard_eval_regression_sui">Modul 33: Gold-Standard Eval-Regression-Suite</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-eval-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-eval-block" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.block_bei_regression">Block bei Regression</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.mindest_bestehensquote_fuer_release">Mindest-Bestehensquote für Release (%)</label>
                  <input type="number" id="evo5-eval-passrate" min="50" max="100" value="90" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_34_adaptiver_multi_armed_bandit_mode">Modul 34: Adaptiver Multi-Armed-Bandit Modell-Router</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="evo5-bandit-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.bandit_aktiv">Bandit aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.exploration">Exploration (ε)</label>
                    <input type="number" id="evo5-bandit-eps" min="0.0" max="0.5" step="0.05" value="0.15" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.erfolgs_gewicht">Erfolgs-Gewicht</label>
                    <input type="number" id="evo5-bandit-succw" min="0.1" max="0.9" step="0.1" value="0.6" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.latenz_gewicht">Latenz-Gewicht</label>
                    <input type="number" id="evo5-bandit-latw" min="0.1" max="0.9" step="0.1" value="0.4" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_35_ephemeral_task_force_spawner">Modul 35: Ephemeral Task-Force Spawner</span>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-team-enabled" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.aktiv">Aktiv</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] font-mono">
                      <input type="checkbox" id="evo5-team-dissolve" checked className="rounded text-indigo-600" />
                      <span data-i18n="settings.autonomy.auto_dissolve">Auto-Dissolve</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_spezialisten_pro_ad_hoc_task_force">Max. Spezialisten pro Ad-hoc Task-Force</label>
                  <input type="number" id="evo5-team-maxsize" min="2" max="10" value="4" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--card)] space-y-2.5 md:col-span-2">
                <div className="flex items-center justify-between border-b border-[var(--border)]/60 pb-1.5 flex-wrap gap-2">
                  <span className="font-bold font-mono text-[11px] uppercase text-[var(--foreground)]" data-i18n="settings.autonomy.modul_36_live_ressourcen_protector_host_cp">Modul 36: Live-Ressourcen-Protector (Host CPU-, RAM- &amp; Disk-Backpressure)</span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono">
                    <input type="checkbox" id="evo5-bp-enabled" checked className="rounded text-indigo-600" />
                    <span data-i18n="settings.autonomy.backpressure_waechter_aktiv">Backpressure-Wächter aktiv</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_cpu_last">Max. CPU-Last (%)</label>
                    <input type="number" id="evo5-bp-cpu" min="50" max="99" value="85" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.max_ram_belegung">Max. RAM-Belegung (%)</label>
                    <input type="number" id="evo5-bp-ram" min="50" max="99" value="85" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="settings.autonomy.min_freier_disk_speicher_gb">Min. freier Disk-Speicher (GB)</label>
                    <input type="number" id="evo5-bp-disk" min="0.5" max="100.0" step="0.5" value="2.0" className="w-full bg-[var(--background)] border border-[var(--border)] rounded px-2 py-1 text-xs font-mono" />
                  </div>
                  <div className="flex justify-end">
                    <button type="button" data-legacy-click="saveAutonomyModulesSettings(true)" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-check w-3.5 h-3.5" data-lucide-rendered="check"><path d="M20 6 9 17l-5-5" /></svg> <span data-i18n="settings.autonomy.alle_36_state_of_the_art_module_sichern">Alle 36 State-of-the-Art Module sichern</span>
                    </button>
                  </div>
                </div>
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
