/* Tab 6 — Backup & Update.
 *
 * Composes the two halves and owns the destructive-confirmation state:
 *
 *   1. System update  → `useSystemUpdate`      (system.py + system_updater.py)
 *      check / local changes / snapshot / apply / rollback
 *   2. Hermes + DB    → `useBackupRestore`     (updater.py + operations_sysops.py)
 *      hermes check+apply, db backup list+create, restore dry-run+restore,
 *      automated restore test
 *
 * Both hooks are kept separate because the RBAC walls differ: tab 6.1 answers
 * **503** on write (require_admin_or_503), the Hermes apply answers **403**
 * (explicit role check). Sharing one hook would blur that distinction.
 *
 * The pending intent lives *here* so every destructive path funnels through one
 * `setPending` — there is no second place that can open a dialog.
 */

import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import { ErrorBanner, LoadingBlock, ResultBanner } from "./SettingsKit";
import { SystemUpdatePanel, SystemUpdateDialogs, type UpdatePending } from "./SystemUpdatePanel";
import { HermesUpdatePanel, HermesChannelSelect } from "./HermesUpdatePanel";
import { DbBackupPanel, RestoreTestPanel, RestoreVerificationPanel } from "./DbBackupPanels";
import { HermesConfirmDialog, RestoreConfirmDialog } from "./BackupConfirmDialogs";
import { useSystemUpdate } from "./useSystemUpdate";
import { useBackupRestore } from "./useBackupRestore";
import { useI18n } from "@/lib/i18n";

export function BackupUpdateTab() {
  const { t } = useI18n();
  const updater = useSystemUpdate();
  const backups = useBackupRestore();

  // Exactly one destructive intent at a time, across both halves.
  const [pending, setPending] = useState<UpdatePending>(null);
  const [restoreFile, setRestoreFile] = useState<string | null>(null);
  const [hermesOpen, setHermesOpen] = useState(false);
  const [hermesChannel, setHermesChannel] = useState("latest");

  if (updater.isLoading && backups.isLoading) {
    return <LoadingBlock t={t} label={t("settings.backup.loading", "Lade Update- und Backup-Status…")} />;
  }

  /**
   * Restore is two-phase: the button always starts with the dry-run. Only a
   * green dry-run opens the confirm dialog — that is the whole point of the
   * endpoint's `confirmed` flag.
   */
  const startRestore = async (fileName: string) => {
    const dry = await backups.dryRunRestore(fileName);
    if (dry?.integrity === "ok") setRestoreFile(fileName);
  };

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {updater.error && (
        <ErrorBanner error={updater.error} t={t} onDismiss={updater.dismissError} />
      )}
      {backups.error && (
        <ErrorBanner error={backups.error} t={t} onDismiss={backups.dismissError} />
      )}
      {updater.notice && (
        <ResultBanner tone="success" message={updater.notice} onDismiss={updater.dismissNotice} />
      )}
      {backups.notice && (
        <ResultBanner tone="success" message={backups.notice} onDismiss={backups.dismissNotice} />
      )}

      <header className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {t("settings.backup.title", "Backup & Update")}
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs leading-snug text-[var(--text-muted)]">
            {t(
              "settings.backup.subtitle",
              "Alle schreibenden Aktionen dieser Seite sind bestätigungspflichtig. Ein Update verlangt anschließend einen Container-Neustart, ein Restore ohne GoBD-Nachweis gilt als blockiert.",
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Badge tone={updater.hasUpdate ? "warning" : updater.isChecked ? "success" : "neutral"}>
            {updater.hasUpdate
              ? t("settings.backup.badge_update", "Update verfügbar")
              : updater.isChecked
                ? t("settings.backup.up_to_date", "Aktuell")
                : t("settings.backup.unchecked", "Nicht geprüft")}
          </Badge>
          <Badge tone={backups.backups.length > 0 ? "neutral" : "warning"}>
            {t("settings.backup.db_count", "{n} Backups", {
              n: String(backups.backups.length),
            })}
          </Badge>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => {
              void updater.refresh();
              void backups.loadHermes(true);
            }}
            disabled={updater.isChecking}
          >
            {t("settings.backup.refresh_all", "Alles aktualisieren")}
          </Button>
        </div>
      </header>

      <SystemUpdatePanel
        state={updater}
        t={t}
        onRequestApply={() => setPending({ kind: "apply" })}
        onRequestRollback={(snapshotId) => setPending({ kind: "rollback", snapshotId })}
      />

      <HermesUpdatePanel
        state={backups}
        t={t}
        onRequestApply={() => setHermesOpen(true)}
        channelPicker={
          <HermesChannelSelect channel={hermesChannel} onChange={setHermesChannel} t={t} />
        }
      />

      <DbBackupPanel state={backups} t={t} onRequestRestore={(file) => void startRestore(file)} />

      <RestoreVerificationPanel state={backups} t={t} />

      <RestoreTestPanel state={backups} t={t} />

      <SystemUpdateDialogs state={updater} pending={pending} setPending={setPending} t={t} />

      <RestoreConfirmDialog
        state={backups}
        fileName={restoreFile}
        onClose={() => setRestoreFile(null)}
        t={t}
      />

      <HermesConfirmDialog
        state={backups}
        open={hermesOpen}
        channel={hermesChannel}
        onClose={() => setHermesOpen(false)}
        t={t}
      />
    </div>
  );
}

export default BackupUpdateTab;
