/* System Settings — modular shell.
 *
 * S1 shipped the tab navigation plus the first three tabs (Allgemein, Auth &
 * Passkey, SMTP & E-Mail). S2 adds LLM-Provider, Zero-Egress & Privacy and
 * Backup & Update — all six are registered below and `ready: true` in
 * `shared.ts`, so the "S2" badge path only remains as a guard for future tabs.
 *
 * ─────────────────────────── Extension point ───────────────────────────────
 * To hook a new tab in, exactly two edits are needed:
 *
 *   1. `shared.ts` → flip `ready: true` on the `SettingsTabDef` entry (the tab
 *      then becomes selectable; until then it renders `SettingsPlaceholder` and
 *      is marked with an "S2" badge in the tab bar).
 *   2. `TAB_VIEWS` below → register the component.
 *
 * Nothing else in this file has to change: the tab array drives the bar, the
 * active id is validated against it, and unknown ids fall back to
 * `DEFAULT_SETTINGS_TAB`.
 * ──────────────────────────────────────────────────────────────────────────
 */

import { useMemo, useState } from "react";
import { Tabs } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { AuthPasskeyTab } from "./AuthPasskeyTab";
import { BackupUpdateTab } from "./BackupUpdateTab";
import { GeneralSettingsTab } from "./GeneralSettingsTab";
import { LlmProvidersTab } from "./LlmProvidersTab";
import { SmtpSettingsTab } from "./SmtpSettingsTab";
import { SettingsPlaceholder } from "./SettingsPlaceholder";
import { ZeroEgressTab } from "./ZeroEgressTab";
import {
  DEFAULT_SETTINGS_TAB,
  SETTINGS_TABS,
  isTabReady,
  type SettingsTabDef,
  type SettingsTabId,
} from "./shared";

/** Ready tabs → view. Every tab is registered since S2. */
const TAB_VIEWS: Partial<Record<SettingsTabId, React.ReactNode>> = {
  general: <GeneralSettingsTab />,
  auth: <AuthPasskeyTab />,
  smtp: <SmtpSettingsTab />,
  llm: <LlmProvidersTab />,
  privacy: <ZeroEgressTab />,
  backup: <BackupUpdateTab />,
};

function tabById(id: SettingsTabId): SettingsTabDef {
  return SETTINGS_TABS.find((tab) => tab.id === id) ?? SETTINGS_TABS[0]!;
}

export function SystemSettingsView() {
  const { t } = useI18n();
  const [active, setActive] = useState<SettingsTabId>(DEFAULT_SETTINGS_TAB);

  const items = useMemo(
    () =>
      SETTINGS_TABS.map((tab) => ({
        id: tab.id,
        label: t(tab.labelKey, tab.labelFallback),
        // The shared `Tabs` primitive has no disabled prop, so a not-yet-ready
        // tab is marked with an "S2" badge and swallows the click below.
        badge: isTabReady(tab) ? undefined : "S2",
        title: isTabReady(tab)
          ? t(tab.labelKey, tab.labelFallback)
          : `${t(tab.labelKey, tab.labelFallback)} — ${t(
              "view.settings.tab_pending_short",
              "folgt in Session S2",
            )}`,
      })),
    [t],
  );

  const current = tabById(active);
  const view = isTabReady(current) ? TAB_VIEWS[current.id] : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {t("settings.title", "System-Einstellungen")}
          </h1>
          <p className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
            {t(
              "view.settings.subtitle",
              "Zentrale Konfiguration von Gateway, Zugriffen und Mail-Versand. Schreibende Routen verlangen eine Admin-Session.",
            )}
          </p>
        </div>
      </header>

      <div className="overflow-x-auto">
        <Tabs
          items={items}
          value={active}
          onChange={(next) => {
            if (isTabReady(tabById(next))) setActive(next);
          }}
        />
      </div>

      <div className="min-h-0 flex-1">{view ?? <SettingsPlaceholder tab={current} />}</div>
    </div>
  );
}

export default SystemSettingsView;
