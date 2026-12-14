/* The two destructive confirmation gates of tab 6, part 2.
 *
 * Both render over the central ConfirmDialog (DS-3) — no window.confirm,
 * both keyboard/AT reachable and token-styled. The channel for Hermes is
 * chosen in the card so the value survives a cancelled dialog.
 */

import { ConfirmDialog } from "@/components/ui";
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
      open
      tone="danger"
      title={t("settings.backup.confirm_restore_title", "Datenbank-Restore ausführen?")}
      description={t(
        "settings.backup.confirm_restore_body",
        "{file} ersetzt die Live-Datenbank. Die Vorprüfung ist abgeschlossen; ohne GoBD-Auditnachweis meldet der Server den Restore als blockiert (503). Der Prozess sollte danach neu gestartet werden.",
        { file: fileName },
      )}
      confirmLabel={t("settings.backup.db_restore", "Restore")}
      loading={state.isRestoring}
      onClose={onClose}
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
      open
      tone="danger"
      title={t("settings.backup.confirm_hermes_title", "Hermes-Core-Update anwenden?")}
      description={t(
        "settings.backup.confirm_hermes_body",
        "Das Image nousresearch/hermes-agent:{channel} wird gezogen und der Core-Container neu erstellt. Laufende Agent-Sessions werden dabei beendet.",
        { channel },
      )}
      confirmLabel={t("settings.backup.hermes_apply", "Hermes-Update anwenden")}
      loading={state.isHermesApplying}
      onClose={onClose}
      onConfirm={() => {
        void state.applyHermes(channel, true);
        onClose();
      }}
    />
  );
}
