// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.
export function ArchonLiabilityDisclaimerModalView() {
  return (
    <>
<div id="archon-liability-disclaimer-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="liability-modal-title">
          <div className="bg-[var(--card)] border border-amber-500/40 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2.5">
                <div id="liability-modal-icon-box" className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0 text-base font-bold">
                  ⚖️
                </div>
                <div>
                  <h4 id="liability-modal-title" className="text-sm font-black uppercase tracking-wider text-[var(--foreground)] font-mono" data-i18n="view.agent_profiles.rechtlicher_berufsrechtlicher_hinweis">Rechtlicher &amp; Berufsrechtlicher Hinweis</h4>
                  <p id="liability-modal-subtitle" className="text-[11px] text-[var(--muted-foreground)] font-semibold" data-i18n="view.agent_profiles.spezialisten_profil_decision_support_entwu">Spezialisten-Profil (Decision Support &amp; Entwurfswerkzeug)</p>
                </div>
              </div>
              <span data-i18n="view.agent_profiles.haftung_dialog_pflicht_badge" className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Pflicht</span>
            </div>
            <div className="space-y-2.5 text-xs text-[var(--foreground)] leading-relaxed">
              <div id="liability-modal-law-pill" className="inline-block px-2.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25" data-i18n="view.agent_profiles.hinweis_gemaess_3_rdg_5_stberg_2_wphg_art">Hinweis gemäß § 3 RDG, § 5 StBerG, § 2 WpHG &amp; Art. 2 EU-MDR</div>
              <p id="liability-modal-body" className="text-xs text-[var(--foreground)] leading-relaxed" data-i18n="view.agent_profiles.dieses_spezialisten_profil_dient_ausschlie">Dieses Spezialisten-Profil dient ausschließlich als KI-gestütztes Recherche-, Strukturierungs- und Entwurfswerkzeug für Fachanwender.</p>
              <div id="liability-modal-bullets" className="p-3 rounded-xl bg-[var(--secondary)]/60 border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] space-y-1.5">
              </div>
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <span data-i18n="view.agent_profiles.haftung_dialog_bestaetigungstext_label">Bestätigungstext:</span> <span id="liability-modal-confirm-phrase">Ich habe den Haftungs- und Berufsrechts-Hinweis gelesen und bestätige die Nutzung ausschließlich als Entscheidungshilfe.</span>
              </p>
              <p id="liability-modal-status" className="text-[11px] font-mono text-[var(--muted-foreground)]"></p>
            </div>
            <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-3">
              <span className="text-[10px] font-mono text-[var(--muted-foreground)]" data-i18n="view.agent_profiles.status_ki_entwurfsassistent_kein_berufstra">Status: KI-Entwurfsassistent (Kein Berufsträger)</span>
              <button type="button" data-legacy-click="confirmLiabilityDisclaimer()" className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition shadow-sm cursor-pointer" data-i18n="view.agent_profiles.hinweis_verstanden_fortfahren">Hinweis verstanden &amp; fortfahren</button>
            </div>
          </div>
        </div>
    </>
  );
}
