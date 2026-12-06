export function SettingsCorporateTab() {
  return (
    <>
        <div id="settings-tab-corporate" className="hidden space-y-4 text-xs">
  <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--background)] space-y-3 shadow-xs">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h4 data-i18n="view.corporate.title" id="corporate-main-title" className="text-sm font-extrabold text-[var(--foreground)] tracking-tight">Corporate &amp; Mandanten</h4>
          <button data-i18n-title="view.corporate.title_help" type="button" data-legacy-click="openContextHelp('corporate')" title="Hilfe zu Corporate &amp; Mandanten" className="w-4 h-4 rounded-full hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0" aria-label="Hilfe zu Corporate &amp; Mandanten">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3 h-3" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
          </button>
        </div>
        <p data-i18n="view.corporate.subtitle" className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Unternehmensdaten, Corporate Design &amp; Rechtssichere Vorlagen</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
      <div className="flex items-center gap-1">
        <button id="tab-btn-corp-master" data-legacy-click="switchCorporateSubTab('master')" className="px-3 py-1.5 text-xs font-semibold border-b-2 border-indigo-500 text-indigo-600 dark:text-indigo-400 transition flex items-center gap-1.5 cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg>
          <span data-i18n="view.corporate.tab_master">Stammdaten &amp; Design</span>
        </button>
        <button id="tab-btn-corp-templates" data-legacy-click="switchCorporateSubTab('templates')" className="px-3 py-1.5 text-xs font-medium border-b-2 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition flex items-center gap-1.5 cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-printer w-3.5 h-3.5" data-lucide-rendered="printer"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" /><rect x="6" y="14" width={12} height={8} rx="1" /></svg>
          <span data-i18n="view.corporate.tab_templates">Formulare &amp; Vorlagen-Studio</span>
        </button>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs">
          <span data-i18n="view.corporate.company_label" className="text-[var(--muted-foreground)] text-[11px] font-mono hidden sm:inline">Unternehmen:</span>
          <select id="corp-company-select" data-legacy-change="onCorporateCompanySelect(this.value)" className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer">
            <option value="archon-systems">Archon Systems GmbH (Standard)</option>
          </select>
        </div>
        <button data-i18n-title="view.corporate.title_new_company" type="button" data-legacy-click="openNewCompanyModal()" className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition cursor-pointer" title="Weiteres Unternehmen oder Tochtergesellschaft anlegen">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3.5 h-3.5" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
          <span data-i18n="view.corporate.btn_new">Neu</span>
        </button>
        <button type="button" id="btn-save-corporate" data-legacy-click="saveCorporateCompany()" className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-save w-3.5 h-3.5" data-lucide-rendered="save"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></svg>
          <span data-i18n="view.corporate.btn_save">Speichern</span>
        </button>
      </div>
    </div>
  </div>
  <div id="corp-subview-master" className="flex-1 overflow-y-auto p-4 space-y-4">
    <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-building w-4 h-4 text-indigo-500" data-lucide-rendered="building"><path d="M12 10h.01" /><path d="M12 14h.01" /><path d="M12 6h.01" /><path d="M16 10h.01" /><path d="M16 14h.01" /><path d="M16 6h.01" /><path d="M8 10h.01" /><path d="M8 14h.01" /><path d="M8 6h.01" /><path d="M9 22v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" /><rect x="4" y="2" width={16} height={20} rx="2" /></svg>
            <span data-i18n="view.corporate.card_master_title" className="font-bold text-xs text-[var(--foreground)] uppercase tracking-wider">Unternehmens-Stammdaten</span>
          </div>
          <span data-i18n="view.corporate.card_master_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">Rechtsform &amp; Sitz</span>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          <div className="col-span-2">
            <label data-i18n="view.corporate.field_name" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Firmenname (offiziell)</label>
            <input data-i18n-placeholder="view.corporate.ph_name" type="text" id="corp-input-name" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] focus:ring-1 focus:ring-indigo-500" placeholder="z. B. Archon Systems GmbH" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_legal" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Rechtsform</label>
            <input data-i18n-placeholder="view.corporate.ph_legal" type="text" id="corp-input-legal" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] focus:ring-1 focus:ring-indigo-500" placeholder="GmbH, AG, UG..." />
          </div>
        </div>
        <div>
          <label data-i18n="view.corporate.field_slogan" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Unternehmens-Slogan / Claim</label>
          <input data-i18n-placeholder="view.corporate.ph_slogan" type="text" id="corp-input-slogan" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] focus:ring-1 focus:ring-indigo-500" placeholder="Autonomous Agentic Operating System" />
        </div>
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <div className="col-span-2">
            <label data-i18n="view.corporate.field_street" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Straße &amp; Hausnummer</label>
            <input type="text" id="corp-input-street" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Friedrichstraße 123" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_zip" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">PLZ</label>
            <input type="text" id="corp-input-zip" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="10117" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label data-i18n="view.corporate.field_city" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Stadt / Ort</label>
            <input type="text" id="corp-input-city" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Berlin" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_country" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Land</label>
            <input data-i18n-placeholder="view.corporate.ph_country" type="text" id="corp-input-country" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Deutschland" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2.5 pt-1 border-t border-[var(--border)]/60">
          <div>
            <label data-i18n="view.corporate.field_phone" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Telefon</label>
            <input type="text" id="corp-input-phone" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="+49 30 123456" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_email" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">E-Mail</label>
            <input type="text" id="corp-input-email" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="kontakt@firma.de" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_web" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Website</label>
            <input type="text" id="corp-input-web" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="https://firma.de" />
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-scale w-4 h-4 text-emerald-500" data-lucide-rendered="scale"><path d="M12 3v18" /><path d="m19 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" /><path d="m5 8 3 8a5 5 0 0 1-6 0zV7" /><path d="M7 21h10" /></svg>
            <span data-i18n="view.corporate.card_registry_title" className="font-bold text-xs text-[var(--foreground)] uppercase tracking-wider">Handelsregister &amp; Steuern</span>
          </div>
          <span data-i18n="view.corporate.card_registry_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">HGB &amp; UStG konform</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label data-i18n="view.corporate.field_court" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Registergericht</label>
            <input type="text" id="corp-input-court" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Amtsgericht Charlottenburg" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_hrb" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Handelsregisternummer</label>
            <input type="text" id="corp-input-hrb" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="HRB 248910 B" />
          </div>
        </div>
        <div>
          <label data-i18n="view.corporate.field_directors" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Vertretungsberechtigte Geschäftsführer</label>
          <input type="text" id="corp-input-directors" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Michael Mustermann, Dr. Anna Schmidt" />
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div>
            <label data-i18n="view.corporate.field_vatid" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Umsatzsteuer-ID (USt-IdNr.)</label>
            <input type="text" id="corp-input-vatid" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" placeholder="DE345678901" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_taxnum" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Steuernummer</label>
            <input type="text" id="corp-input-taxnum" className="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" placeholder="30/215/12345" />
          </div>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <input type="checkbox" id="corp-check-smallbiz" className="rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
          <label data-i18n="view.corporate.field_smallbiz" htmlFor="corp-check-smallbiz" className="text-xs text-[var(--foreground)] cursor-pointer select-none">Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer ausweisen)</label>
        </div>
        <div className="pt-2 border-t border-[var(--border)]/60 space-y-2">
          <div className="text-[11px] font-bold text-[var(--foreground)] flex items-center gap-1.5">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-credit-card w-3.5 h-3.5 text-indigo-500" data-lucide-rendered="credit-card"><rect width={20} height={14} x="2" y="5" rx="2" /><line x1="2" x2="22" y1="10" y2="10" /><path d="M6 14h2" /></svg>
            <span data-i18n="view.corporate.card_bank_title">Geschäftskonto / Bankverbindung</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label data-i18n="view.corporate.field_bankname" className="block text-[10.5px] text-[var(--muted-foreground)] mb-0.5">Bankname</label>
              <input type="text" id="corp-input-bankname" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="Deutsche Bank Berlin" />
            </div>
            <div>
              <label data-i18n="view.corporate.field_iban" className="block text-[10.5px] text-[var(--muted-foreground)] mb-0.5">IBAN</label>
              <input type="text" id="corp-input-iban" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" placeholder="DE89 1007 0000 0123 4567 89" />
            </div>
            <div>
              <label data-i18n="view.corporate.field_bic" className="block text-[10.5px] text-[var(--muted-foreground)] mb-0.5">BIC / SWIFT</label>
              <input type="text" id="corp-input-bic" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" placeholder="DEUTDEDDBER" />
            </div>
          </div>
        </div>
      </div>
      <div className="col-span-1 md:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-palette w-4 h-4 text-purple-500" data-lucide-rendered="palette"><path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" /><circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /></svg>
            <span data-i18n="view.corporate.card_design_title" className="font-bold text-xs text-[var(--foreground)] uppercase tracking-wider">Corporate Design &amp; Farbpalette</span>
          </div>
          <span data-i18n="view.corporate.card_design_sub" className="text-[10px] font-mono text-[var(--muted-foreground)]">Visuelle Identität</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-center">
          <div>
            <label data-i18n="view.corporate.field_primary_color" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Primärfarbe (Markenfarbe)</label>
            <div className="flex items-center gap-2">
              <input type="color" id="corp-picker-primary" data-legacy-change="document.getElementById('corp-input-primary').value = this.value" className="w-8 h-8 rounded border border-[var(--border)] cursor-pointer" />
              <input type="text" id="corp-input-primary" data-legacy-input="document.getElementById('corp-picker-primary').value = this.value" className="w-24 px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" value="#4f46e5" />
            </div>
          </div>
          <div>
            <label data-i18n="view.corporate.field_secondary_color" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Sekundärfarbe</label>
            <div className="flex items-center gap-2">
              <input type="color" id="corp-picker-secondary" data-legacy-change="document.getElementById('corp-input-secondary').value = this.value" className="w-8 h-8 rounded border border-[var(--border)] cursor-pointer" />
              <input type="text" id="corp-input-secondary" data-legacy-input="document.getElementById('corp-picker-secondary').value = this.value" className="w-24 px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" value="#06b6d4" />
            </div>
          </div>
          <div>
            <label data-i18n="view.corporate.field_logo" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Firmenlogo (URL / Pfad)</label>
            <input type="text" id="corp-input-logo" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" placeholder="/static/img/logo.png" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_font" className="block text-[11px] font-medium text-[var(--muted-foreground)] mb-1">Schriftart (Typografie)</label>
            <select id="corp-select-font" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]">
              <option data-i18n="view.corporate.font_inter" value="Inter, system-ui, sans-serif">Inter (Modern &amp; Klar)</option>
              <option data-i18n="view.corporate.font_roboto" value="'Roboto', sans-serif">Roboto</option>
              <option data-i18n="view.corporate.font_segoe" value="'Segoe UI', system-ui, sans-serif">Segoe UI</option>
              <option data-i18n="view.corporate.font_times" value="'Times New Roman', serif">Times New Roman (Klassisch)</option>
              <option data-i18n="view.corporate.font_mono" value="monospace">Monospace (Code / Nerd)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div id="corp-subview-templates" className="hidden flex-1 overflow-hidden flex flex-col md:flex-row h-full">
    <div className="w-full md:w-80 lg:w-96 border-r border-[var(--border)] bg-[var(--card)] p-4 flex flex-col gap-3 overflow-y-auto shrink-0">
      <div>
        <label data-i18n="view.corporate.field_template" className="block text-[11px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider mb-1">Vorlage auswählen</label>
        <select id="tmpl-select-type" data-legacy-change="onTemplateTypeChanged(this.value)" className="w-full px-2.5 py-1.5 rounded-md text-xs font-semibold bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] focus:ring-1 focus:ring-indigo-500 cursor-pointer">
          <option data-i18n="view.corporate.opt_letterhead" value="letterhead">DIN 5008 Geschäftsbrief (Briefkopf)</option>
          <option data-i18n="view.corporate.opt_offer" value="offer">Angebot (DIN 5008)</option>
          <option data-i18n="view.corporate.opt_order" value="order_confirmation">Auftragsbestätigung (AB)</option>
          <option data-i18n="view.corporate.opt_invoice" value="invoice">Ausgangsrechnung (§ 14 UStG)</option>
          <option data-i18n="view.corporate.opt_dunning" value="dunning">Mahnung / Zahlungserinnerung</option>
          <option data-i18n="view.corporate.opt_nda" value="nda">Geheimhaltungsvereinbarung (NDA)</option>
        </select>
      </div>
      <div className="p-2.5 rounded-lg border border-indigo-500/20 bg-indigo-500/5 space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="tmpl-select-erp-doc" data-i18n="view.corporate.field_erp_doc" className="text-[10.5px] font-bold text-indigo-500 uppercase tracking-wider">ERP-Beleg verknüpfen</label>
          <span data-i18n="view.corporate.badge_live_sync" className="text-[9.5px] font-mono text-[var(--muted-foreground)]">Live-Sync</span>
        </div>
        <select id="tmpl-select-erp-doc" data-legacy-change="onCorporateErpDocumentSelected(this.value)" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] cursor-pointer">
          <option data-i18n="view.corporate.opt_erp_doc_placeholder" value="">-- Optional: Live-Beleg aus ERP laden --</option>
        </select>
      </div>
      <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 space-y-2">
        <div className="flex items-center justify-between">
          <span data-i18n="view.corporate.recipient_title" className="text-[11px] font-bold text-[var(--foreground)]">Empfänger / Vertragspartner</span>
          <span data-i18n="view.corporate.recipient_badge" className="text-[9.5px] font-mono text-indigo-500">Live-CRM</span>
        </div>
        <div>
          <label data-i18n="view.corporate.field_crm_pick" className="block text-[10px] text-[var(--muted-foreground)]">Aus Adressstamm (Mandanten-DB) übernehmen</label>
          <select id="tmpl-select-crm-entity" data-legacy-change="onCorporateCrmEntitySelected(this.value)" className="w-full px-2 py-1 text-xs rounded border border-indigo-500/30 bg-[var(--card)] text-[var(--foreground)] font-semibold cursor-pointer">
            <option data-i18n="view.corporate.opt_crm_placeholder" value="">-- Adresse aus CRM wählen --</option>
          </select>
        </div>
        <div>
          <label data-i18n="view.corporate.field_rec_name" className="block text-[10px] text-[var(--muted-foreground)]">Firma / Name</label>
          <input type="text" id="tmpl-input-rec-name" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" value="Musterempfänger GmbH" />
        </div>
        <div>
          <label data-i18n="view.corporate.field_rec_contact" className="block text-[10px] text-[var(--muted-foreground)]">Zu Händen / Ansprechpartner</label>
          <input type="text" id="tmpl-input-rec-contact" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" value="Herrn Max Mustermann" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label data-i18n="view.corporate.field_rec_street" className="block text-[10px] text-[var(--muted-foreground)]">Straße &amp; Nr.</label>
            <input type="text" id="tmpl-input-rec-street" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" value="Musterweg 42" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_rec_city" className="block text-[10px] text-[var(--muted-foreground)]">PLZ &amp; Ort</label>
            <input type="text" id="tmpl-input-rec-city" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" value="10115 Berlin" />
          </div>
        </div>
      </div>
      <div id="tmpl-controls-letter" className="space-y-2">
        <div>
          <label data-i18n="view.corporate.field_subject" className="block text-[10.5px] font-medium text-[var(--muted-foreground)]">Betreffzeile</label>
          <input type="text" id="tmpl-input-subject" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" value="Projekt-Update Archon OS 2026" />
        </div>
        <div>
          <label data-i18n="view.corporate.field_body" className="block text-[10.5px] font-medium text-[var(--muted-foreground)]">Nachrichtentext</label>
          <textarea data-i18n-placeholder="view.corporate.ph_body" data-i18n="view.corporate.body_default" id="tmpl-input-body" data-legacy-input="renderTemplateLivePreview()" rows={6} className="w-full px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-sans" placeholder="Sehr geehrte Damen und Herren...">Sehr geehrte Damen und Herren,
wir freuen uns, Ihnen die aktuellen Fortschritte unseres autonomen Agentic Operating Systems vorstellen zu dürfen.
Gerne stehen wir für Rückfragen jederzeit zur Verfügung.
Mit besten Grüßen,</textarea>
        </div>
      </div>
      <div id="tmpl-controls-invoice" className="hidden space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label data-i18n="view.corporate.field_inv_num" className="block text-[10px] text-[var(--muted-foreground)]">Rechnungs-Nr.</label>
            <input type="text" id="tmpl-input-inv-num" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-mono" value="RE-2026-001" />
          </div>
          <div>
            <label data-i18n="view.corporate.field_inv_due" className="block text-[10px] text-[var(--muted-foreground)]">Zahlungsziel</label>
            <input type="text" id="tmpl-input-inv-due" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)]" value="14.11.2026" />
          </div>
        </div>
        <div id="tmpl-controls-dunning" className="hidden grid grid-cols-2 gap-2 p-2 rounded border border-amber-500/30 bg-amber-500/5">
          <div>
            <label htmlFor="tmpl-dunning-level" data-i18n="view.corporate.field_dunning_level" className="block text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Mahnstufe</label>
            <select id="tmpl-dunning-level" data-legacy-change="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
              <option data-i18n="view.corporate.opt_dun_1" value="1">1 · Erinnerung (0 €)</option>
              <option data-i18n="view.corporate.opt_dun_2" value="2">2 · 2. Mahnung (§ 288 BGB)</option>
              <option data-i18n="view.corporate.opt_dun_3" value="3">3 · Letzte Mahnung</option>
            </select>
          </div>
          <div>
            <label htmlFor="tmpl-dunning-fee" data-i18n="view.corporate.field_dunning_fee" className="block text-[10px] text-amber-600 dark:text-amber-400 font-semibold">Mahngebühr (€)</label>
            <input type="number" step="0.50" min="0" id="tmpl-dunning-fee" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] font-mono" value="0.00" />
          </div>
        </div>
        <div data-i18n="view.corporate.hint_auto_items" className="text-[11px] text-[var(--muted-foreground)]">Standard-Leistungsposten werden automatisch aus dem Mandantenkatalog berechnet (19% MwSt. bzw. § 19 UStG).</div>
      </div>
      <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/40 space-y-2.5">
        <div className="flex items-center justify-between">
          <span data-i18n="view.corporate.layout_title" className="text-[11px] font-bold text-[var(--foreground)]">Layout, Blöcke &amp; Platzhalter</span>
          <button type="button" data-legacy-click="saveCorporateTemplateLayout()" className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer" data-i18n="view.corporate.btn_save_layout">Vorlage speichern</button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label htmlFor="tmpl-layout-margin" data-i18n="view.corporate.field_margin_mm" className="block text-[10px] text-[var(--muted-foreground)]">Rand (mm)</label>
            <input type="number" id="tmpl-layout-margin" min="8" max="30" value="15" data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] font-mono" />
          </div>
          <div>
            <label htmlFor="tmpl-layout-footer-cols" data-i18n="view.corporate.field_footer_cols" className="block text-[10px] text-[var(--muted-foreground)]">Fußzeile</label>
            <select id="tmpl-layout-footer-cols" data-legacy-change="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
              <option data-i18n="view.corporate.opt_cols_3" value="3">3 Spalten</option>
              <option data-i18n="view.corporate.opt_cols_2" value="2">2 Spalten</option>
            </select>
          </div>
          <div>
            <label htmlFor="tmpl-layout-header-style" data-i18n="view.corporate.field_header_style" className="block text-[10px] text-[var(--muted-foreground)]">Kopfzeile</label>
            <select id="tmpl-layout-header-style" data-legacy-change="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]">
              <option data-i18n="view.corporate.opt_hdr_bar" value="bar">CI-Balken</option>
              <option data-i18n="view.corporate.opt_hdr_min" value="minimal">Minimal</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[var(--foreground)]">
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="tmpl-layout-show-logo" checked data-legacy-change="renderTemplateLivePreview()" /> <span data-i18n="view.corporate.opt_show_logo">Firmenlogo</span></label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="tmpl-layout-show-girocode" checked data-legacy-change="renderTemplateLivePreview()" /> <span data-i18n="view.corporate.opt_show_girocode">GiroCode EPC-QR</span></label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="tmpl-layout-show-foldmarks" checked data-legacy-change="renderTemplateLivePreview()" /> <span data-i18n="view.corporate.opt_show_foldmarks">DIN-Falzmarken</span></label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" id="tmpl-layout-show-bankfooter" checked data-legacy-change="renderTemplateLivePreview()" /> <span data-i18n="view.corporate.opt_show_bankfooter">Bank-Fußzeile</span></label>
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="tmpl-input-intro" data-i18n="view.corporate.field_intro_block" className="text-[10px] text-[var(--muted-foreground)]">Einleitung / Zusatzblock</label>
            <div id="tmpl-placeholder-chips" className="flex flex-wrap gap-1"></div>
          </div>
          <textarea data-i18n-placeholder="view.corporate.ph_intro_block" id="tmpl-input-intro" rows={2} data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" placeholder="Optionaler Einleitungstext mit {{customer.name}}..."></textarea>
        </div>
        <div>
          <label htmlFor="tmpl-input-outro" data-i18n="view.corporate.field_outro_block" className="block text-[10px] text-[var(--muted-foreground)]">Schlusssatz / Steuer-Hinweis</label>
          <textarea data-i18n-placeholder="view.corporate.ph_outro_block" id="tmpl-input-outro" rows={2} data-legacy-input="renderTemplateLivePreview()" className="w-full px-2 py-1 text-xs rounded border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)]" placeholder="Optionaler Schlusstext z.B. Reverse-Charge / Skonto..."></textarea>
        </div>
      </div>
      <div id="tmpl-ustg-compliance-panel" className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span data-i18n="view.corporate.ustg_check_title">§ 14 UStG Pflichtfeld-Prüfung</span>
          <span id="tmpl-ustg-badge" className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-500">--%</span>
        </div>
        <ul id="tmpl-ustg-check-list" className="space-y-1 text-[10.5px] text-[var(--muted-foreground)]"></ul>
      </div>
      <div className="mt-auto pt-3 border-t border-[var(--border)] flex gap-2">
        <button type="button" data-legacy-click="printTemplatePreview()" className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-printer w-3.5 h-3.5" data-lucide-rendered="printer"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" /><rect x="6" y="14" width={12} height={8} rx="1" /></svg>
          <span data-i18n="view.corporate.btn_print">Drucken / PDF</span>
        </button>
        <button type="button" data-legacy-click="downloadCorporateTemplatePdf()" className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[var(--foreground)] border border-[var(--border)] text-xs font-semibold cursor-pointer">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-down w-3.5 h-3.5" data-lucide-rendered="file-down"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M12 18v-6" /><path d="m9 15 3 3 3-3" /></svg>
          <span data-i18n="view.corporate.btn_pdf_download">A4-PDF</span>
        </button>
      </div>
    </div>
    <div className="flex-1 bg-zinc-100 dark:bg-zinc-950 p-4 overflow-y-auto flex flex-col items-center gap-3">
      <div className="w-full max-w-[850px] flex justify-end">
        <button type="button" id="btn-corp-template-fullscreen" data-legacy-click="toggleCorporateTemplateFullscreen()" className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-bold text-[var(--foreground)] flex items-center gap-1.5 cursor-pointer shadow-2xs">
          <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-maximize-2 w-3.5 h-3.5" data-lucide-rendered="maximize-2"><path d="M15 3h6v6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /><path d="M9 21H3v-6" /></svg> <span id="btn-corp-template-fullscreen-label">Vollbild</span>
        </button>
      </div>
      <div id="tmpl-preview-container" className="w-full max-w-[850px] transition-all">
      </div>
    </div>
  </div>
        </div>
    </>
  );
}

export default SettingsCorporateTab;
