/* Placeholder for the three tabs that arrive in S2.
 *
 * `SETTINGS_TABS` already lists LLM-Provider, Zero-Egress & Privacy and Backup &
 * Update with `ready: false`. They are rendered through this component and are
 * not selectable in the tab bar, so the shell can ship without dead links.
 */

import { Construction } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Panel } from "./SettingsKit";
import type { SettingsTabDef } from "./shared";

export function SettingsPlaceholder({ tab }: { tab: SettingsTabDef }) {
  const { t } = useI18n();
  return (
    <Panel title={t(tab.labelKey, tab.labelFallback)}>
      <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-3">
        <Construction className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <div className="space-y-1">
          <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
            {t("view.settings.tab_pending_title", "Dieser Tab folgt in Session S2.")}
          </p>
          <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
            {t(
              "view.settings.tab_pending_desc",
              "Die Route und der Tab-Eintrag sind bereits registriert, die Ansicht wird in der nächsten Session eingehängt.",
            )}
          </p>
        </div>
      </div>
    </Panel>
  );
}
