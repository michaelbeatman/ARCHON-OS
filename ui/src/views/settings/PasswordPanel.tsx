/* Self-service password rotation (`POST /api/auth/change-password`).
 *
 * Router contract for the own account:
 *   - 401 when anonymous,
 *   - 400 when `current_password` fails verification,
 *   - 400 when the new password is shorter than `PASSWORD_MIN_LENGTH` (8),
 *   - 200 `{status, message, relogin_required}` — `relogin_required` means the
 *     session is invalidated and the user has to sign in again.
 *
 * Admin resets of *other* accounts live in `EditUserForm`, where the current
 * password is not required (the server allows admins to skip it).
 */

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Busy, Field, Panel, ResultBanner } from "./SettingsKit";
import type { UseAuthPasskey } from "./useAuthPasskey";
import { PASSWORD_MIN_LENGTH, type TFn } from "./shared";

export function PasswordPanel({ state, t }: { state: UseAuthPasskey; t: TFn }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [result, setResult] = useState<{ tone: "success" | "danger"; message: string } | null>(null);

  const mismatch = repeat.length > 0 && next !== repeat;
  const tooShort = next.length > 0 && next.length < PASSWORD_MIN_LENGTH;
  const canSubmit =
    current.length > 0 &&
    next.length >= PASSWORD_MIN_LENGTH &&
    next === repeat &&
    !state.isPasswordSaving;

  const submit = async () => {
    setResult(null);
    const ok = await state.changePassword(null, next, current);
    if (ok) {
      setCurrent("");
      setNext("");
      setRepeat("");
      setResult({
        tone: "success",
        message: t(
          "view.settings.password_changed",
          "Passwort geändert. Beim nächsten Aufruf ist eine erneute Anmeldung nötig.",
        ),
      });
    } else {
      // The hook surfaces the HTTP error in its own banner; keep a short hint here
      // pointing at the most common cause (wrong current password → 400).
      setResult({
        tone: "danger",
        message: t(
          "view.settings.password_failed",
          "Passwort konnte nicht geändert werden — prüfe das aktuelle Passwort (der Server antwortet bei falscher Eingabe mit 400).",
        ),
      });
    }
  };

  return (
    <Panel
      title={t("view.settings.password_title", "Eigenes Passwort ändern")}
      description={t(
        "view.settings.password_desc",
        "Rotation des eigenen Zugangs. Das aktuelle Passwort wird serverseitig geprüft; nach der Änderung ist eine neue Anmeldung erforderlich.",
      )}
    >
      {/* Eigenes Formular mit Benutzername: sonst nimmt Chrome das Suchfeld oben als Benutzerfeld. */}
      <form
        className="contents"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) void submit();
        }}
      >
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={state.me?.username ?? ""}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        />
        <div className="grid gap-2 sm:grid-cols-3">
          <Field
            label={t("ui.auth_manager.ph_pw_current", "Aktuelles Passwort")}
            htmlFor="pw-current"
          >
            <Input
              id="pw-current"
              type="password"
              value={current}
              autoComplete="current-password"
              onChange={(e) => setCurrent(e.target.value)}
            />
          </Field>
          <Field
            label={t("ui.auth_manager.ph_pw_new", "Neues Passwort")}
            htmlFor="pw-new"
            hint={
              tooShort
                ? t("view.settings.password_too_short", `Mindestens ${PASSWORD_MIN_LENGTH} Zeichen.`)
                : undefined
            }
          >
            <Input
              id="pw-new"
              type="password"
              value={next}
              autoComplete="new-password"
              savable
              onChange={(e) => setNext(e.target.value)}
            />
          </Field>
          <Field
            label={t("view.settings.password_repeat", "Neues Passwort wiederholen")}
            htmlFor="pw-repeat"
            hint={
              mismatch ? t("view.settings.password_mismatch", "Die Eingaben stimmen nicht überein.") : undefined
            }
          >
            <Input
              id="pw-repeat"
              type="password"
              value={repeat}
              autoComplete="new-password"
              savable
              onChange={(e) => setRepeat(e.target.value)}
            />
          </Field>
        </div>

        {result && <ResultBanner tone={result.tone} message={result.message} />}

        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={!canSubmit}
        >
          <Busy pending={state.isPasswordSaving}>
            <KeyRound className="w-3 h-3" />
            <span>{t("settings.users.change_own_pw_btn", "Passwort ändern")}</span>
          </Busy>
        </Button>
      </form>
    </Panel>
  );
}
