/* Inline editor for a single RBAC account.
 *
 * Split out of `AuthUsersPanel.tsx` to respect the file-size budget. Covers
 * three independent write paths of `auth.py`:
 *   - PATCH  /api/auth/users/{id}            (display name, email)
 *   - POST   /api/auth/users/{id}/telegram   (chat id + optional bot token)
 *   - POST   /api/auth/change-password       (admin reset of another account)
 *
 * Self-rotation of the own password is intentionally NOT offered here — it
 * requires the current password and lives in the dedicated password panel.
 */

import { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Busy, Field } from "./SettingsKit";
import { PASSWORD_MIN_LENGTH, type AuthUser, type TFn } from "./shared";

export function EditUserForm({
  user,
  t,
  isSaving,
  onClose,
  onSaveProfile,
  onSaveTelegram,
  onChangePassword,
}: {
  user: AuthUser;
  t: TFn;
  isSaving: boolean;
  onClose: () => void;
  onSaveProfile: (displayName: string, email: string) => Promise<void>;
  onSaveTelegram: (chatId: string, botToken: string) => Promise<void>;
  /** `undefined` for the session actor — self-rotation needs the current password. */
  onChangePassword?: (password: string) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(user.display_name ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [chatId, setChatId] = useState(user.telegram_chat_id ?? "");
  const [botToken, setBotToken] = useState("");
  const [newPassword, setNewPassword] = useState("");

  return (
    <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)]">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          {user.username ?? user.id}
        </h3>
        <Button size="icon" variant="ghost" onClick={onClose} aria-label="Schließen">
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("settings.users.field_displayname", "Anzeigename *")} htmlFor="edit-display">
          <Input id="edit-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={t("settings.users.col_email", "E-Mail")} htmlFor="edit-email">
          <Input id="edit-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={t("settings.comm.chat_id_label", "Standard Empfänger / Chat ID")} htmlFor="edit-chat">
          <Input
            id="edit-chat"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder={t("settings.comm.ph_chat_id", "z. B. 123456789")}
            autoComplete="off"
            className="font-mono font-sans!"
          />
        </Field>
        <Field
          label={t("settings.comm.bot_token_label", "Bot Token (aus BotFather)")}
          htmlFor="edit-bot-token"
          hint={
            user.has_custom_bot_token
              ? t(
                  "view.settings.bot_token_keep",
                  "Ein eigener Token ist hinterlegt. Leer lassen, um ihn zu behalten.",
                )
              : t("view.settings.bot_token_optional", "Optional — sonst gilt der globale Bot.")
          }
        >
          <Input
            id="edit-bot-token"
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            autoComplete="new-password"
            placeholder="••••••••"
          />
        </Field>
        {onChangePassword && (
          <Field
            label={t("ui.auth_manager.ph_pw_new", "Neues Passwort (min. 8 Zeichen)")}
            htmlFor="edit-password"
            hint={t("view.settings.admin_reset_hint", "Als Admin gesetzt — kein aktuelles Passwort nötig.")}
          >
            <Input
              id="edit-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={isSaving}
          onClick={() => void onSaveProfile(displayName.trim(), email.trim())}
        >
          <Busy pending={isSaving}>{t("ui.auth_manager.btn_save", "Speichern")}</Busy>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={isSaving}
          onClick={() => void onSaveTelegram(chatId.trim(), botToken)}
        >
          {t("view.settings.save_telegram", "Telegram speichern")}
        </Button>
        {onChangePassword && (
          <Button
            size="sm"
            variant="secondary"
            disabled={isSaving || newPassword.length < PASSWORD_MIN_LENGTH}
            onClick={async () => {
              if (!onChangePassword) return;
              await onChangePassword(newPassword);
              setNewPassword("");
            }}
          >
            {t("settings.users.change_own_pw_btn", "Passwort ändern")}
          </Button>
        )}
      </div>
    </div>
  );
}
