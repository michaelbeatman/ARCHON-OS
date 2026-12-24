/* Inline create form for a new RBAC account.
 *
 * Split out of `AuthUsersPanel.tsx` to keep every file under the 400-line
 * guideline. Validation mirrors the router contract exactly: `POST
 * /api/auth/users` rejects passwords shorter than `PASSWORD_MIN_LENGTH` (8)
 * with HTTP 400, so the button stays disabled below that threshold.
 */

import { useState } from "react";
import { UserPlus, X } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { Field } from "./SettingsKit";
import { EMPTY_NEW_USER, type NewUserDraft } from "./useAuthPasskey";
import {
  PASSWORD_MIN_LENGTH,
  ROLE_OPTIONS,
  type TFn,
  type UserRole,
} from "./shared";

export function CreateUserForm({
  t,
  isSaving,
  onClose,
  onCreate,
}: {
  t: TFn;
  isSaving: boolean;
  onClose: () => void;
  /** Resolves to `true` when the account was created and the form may close. */
  onCreate: (draft: NewUserDraft) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<NewUserDraft>(EMPTY_NEW_USER);

  const canCreate =
    draft.username.trim().length > 0 &&
    draft.password.length >= PASSWORD_MIN_LENGTH &&
    !isSaving;

  const patch = (next: Partial<NewUserDraft>) => setDraft({ ...draft, ...next });

  return (
    <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)]">
          {t("settings.users.new_user_title", "Neuen Benutzer anlegen")}
        </h3>
        <Button
          size="icon"
          variant="ghost"
          onClick={onClose}
          aria-label={t("ui.auth_manager.btn_cancel", "Abbrechen")}
        >
          <X className="w-3.5 h-3.5" />
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("settings.users.field_username", "Benutzername *")} htmlFor="new-user-name">
          <Input
            id="new-user-name"
            value={draft.username}
            autoComplete="off"
            placeholder={t("settings.users.ph_username", "z. B. lisa")}
            onChange={(e) => patch({ username: e.target.value })}
          />
        </Field>
        <Field
          label={t("settings.users.field_displayname", "Anzeigename *")}
          htmlFor="new-user-display"
        >
          <Input
            id="new-user-display"
            value={draft.display_name}
            autoComplete="off"
            placeholder={t("settings.users.ph_displayname", "z. B. Lisa Schmidt")}
            onChange={(e) => patch({ display_name: e.target.value })}
          />
        </Field>
        <Field label={t("settings.users.col_email", "E-Mail")} htmlFor="new-user-email">
          <Input
            id="new-user-email"
            type="email"
            value={draft.email}
            autoComplete="off"
            onChange={(e) => patch({ email: e.target.value })}
          />
        </Field>
        <Field
          label={t(
            "settings.users.field_password",
            `Passwort * (min. ${PASSWORD_MIN_LENGTH} Zeichen)`,
          )}
          htmlFor="new-user-password"
          hint={t(
            "view.settings.password_min_hint",
            `Der Server verlangt mindestens ${PASSWORD_MIN_LENGTH} Zeichen.`,
          )}
        >
          <Input
            id="new-user-password"
            type="password"
            value={draft.password}
            autoComplete="new-password"
            onChange={(e) => patch({ password: e.target.value })}
          />
        </Field>
        <Field label={t("settings.users.field_role", "Rolle *")} htmlFor="new-user-role">
          <Select
            id="new-user-role"
            value={draft.role}
            onChange={(e) => patch({ role: e.target.value as UserRole })}
            className="w-full"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey, option.fallback)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          onClick={() => void onCreate(draft)}
          disabled={!canCreate}
        >
          <UserPlus className="w-3 h-3" />
          <span>{t("settings.users.create_user_btn", "Benutzer erstellen")}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t("ui.auth_manager.btn_cancel", "Abbrechen")}
        </Button>
      </div>
    </div>
  );
}
