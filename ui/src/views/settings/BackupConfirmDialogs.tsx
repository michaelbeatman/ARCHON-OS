/* The two destructive confirmation gates of tab 6, part 2.
 *
 * Both are `ConfirmDialog`s — no `window.confirm`, both keyboard/AT reachable
 * and token-styled. The channel for Hermes is chosen in the card so the value
 * survives a cancelled dialog.
 */

import { ConfirmDialog } from "@/views/credentials/ConfirmDialog";
import type { UseBackupRestore } from "./useBackupRestore";
import type { TFn } from "./shared";

/* -------------------------------------------------------------------------- *
 * The two destructive gates of part 2
 * -------------------------------------------------------------------------- */

/** Restore confirm step — only reachable after a green dry-run. */
export function RestoreConfirmDialog({
  state,
  fileName,
  onClose,
  t,
}: {
  state: UseBackupRestore;
  fileName: string | null;
  onClose: () => void;
  t: TFn;
}) {
  if (!fileName) return null;
  return (
    <ConfirmDialog
      t={t}
      tone="danger"
      title={t("settings.backup.confirm_restore_title", "Datenbank-Restore ausführen?")}
      body={t(
        "settings.backup.confirm_restore_body",
        "{file} ersetzt die Live-Datenbank. Die Vorprüfung ist abgeschlossen; ohne GoBD-Auditnachweis meldet der Server den Restore als blockiert (503). Der Prozess sollte danach neu gestartet werden.",
        { file: fileName },
      )}
      confirmLabel={t("settings.backup.db_restore", "Restore")}
      busy={state.isRestoring}
      onCancel={onClose}
      onConfirm={() => {
        void state.restoreBackup(fileName);
        onClose();
      }}
    />
  );
}

/**
 * Hermes confirm step. The channel is picked by the caller (`HermesChannelSelect`
 * in the card) so the choice survives the dialog being opened and cancelled.
 */
export function HermesConfirmDialog({
  state,
  open,
  channel,
  onClose,
  t,
}: {
  state: UseBackupRestore;
  open: boolean;
  channel: string;
  onClose: () => void;
  t: TFn;
}) {
  if (!open) return null;

  return (
    <ConfirmDialog
      t={t}
      tone="danger"
      title={t("settings.backup.confirm_hermes_title", "Hermes-Core-Update anwenden?")}
      body={t(
        "settings.backup.confirm_hermes_body",
        "Das Image nousresearch/hermes-agent:{channel} wird gezogen und der Core-Container neu erstellt. Laufende Agent-Sessions werden dabei beendet.",
        { channel },
      )}
      confirmLabel={t("settings.backup.hermes_apply", "Hermes-Update anwenden")}
      busy={state.isHermesApplying}
      onCancel={onClose}
      onConfirm={() => {
        void state.applyHermes(channel, true);
        onClose();
      }}
    />
  );
}
