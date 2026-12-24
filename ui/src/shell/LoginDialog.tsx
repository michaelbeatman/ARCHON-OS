/**
 * LoginDialog — natives Anmelde-Modal für /app (Hotfix zu Paket 6b).
 *
 * Ersetzt den früheren Link auf `/login`, der per 302 wieder nach `/app`
 * umgeleitet hat (Redirect-Schleife ohne erreichbares Login-Formular).
 *
 * Ablauf: POST /api/auth/login {username, password} → Backend setzt das
 * HttpOnly-Session-Cookie `archon_session`. Bei Erfolg bestätigt die
 * aufrufende Komponente (App) die Session per GET /api/auth/me, setzt den
 * Auth-State und remountet die aktive View, damit alle Daten frisch laden.
 * Fehlertexte kommen vom Backend (401 falsche Credentials, 429 Lockout);
 * das Passwort wird niemals geloggt oder im Klartext gespeichert.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Lock, User } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

export interface LoginDialogProps {
  open: boolean;
  onClose: () => void;
  /** Nach erfolgreichem POST: Session bestätigen, State setzen, navigieren. */
  onSuccess: () => Promise<boolean>;
}

export function LoginDialog({ open, onClose, onSuccess }: LoginDialogProps) {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const usernameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      window.setTimeout(() => usernameRef.current?.focus(), 30);
    } else {
      setPassword("");
      setSubmitting(false);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        detail?: unknown;
        params?: { detail?: unknown };
      };
      if (!res.ok) {
        // Error-Envelope des Backends: params.detail hat Vorrang; sonst das
        // Top-Level-detail ohne "[code] "-Praefix der Fehlerhuelle.
        const nested = typeof data.params?.detail === "string" && data.params.detail.trim() ? data.params.detail : null;
        const top =
          typeof data.detail === "string" && data.detail.trim()
            ? data.detail.replace(/^\[[^\]]+\]\s*/, "")
            : null;
        const detail = nested ?? top;
        setError(
          detail ??
            (res.status === 429
              ? t("ui.login.locked_fallback", "Zu viele Fehlversuche — Konto vorübergehend gesperrt. Bitte später erneut versuchen.")
              : res.status === 401
                ? t("ui.login.invalid_fallback", "Ungültiger Benutzername oder falsches Passwort.")
                : t("ui.login.generic_error", "Anmeldung fehlgeschlagen. Bitte erneut versuchen.")),
        );
        setSubmitting(false);
        return;
      }
      setPassword("");
      const confirmed = await onSuccess();
      if (!confirmed) {
        setError(t("ui.login.verify_failed", "Anmeldung erfolgreich, aber die Session konnte nicht bestätigt werden. Bitte erneut versuchen."));
        setSubmitting(false);
      }
      // Bei bestätigter Session schließt App das Modal (onSuccess-Pfad).
    } catch {
      setError(t("ui.login.network_error", "Keine Verbindung zum Server. Bitte erneut versuchen."));
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title={t("ui.login.title", "Anmelden")}
      subtitle={t("ui.login.subtitle", "Mit Benutzername und Passwort bei Archon OS anmelden.")}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submitting}>
            {t("common.cancel", "Abbrechen")}
          </Button>
          <Button variant="primary" size="sm" type="submit" form="archon-login-form" disabled={submitting || !username.trim() || !password}>
            {submitting ? t("ui.login.submitting", "Wird geprüft…") : t("ui.login.submit", "Anmelden")}
          </Button>
        </>
      }
    >
      <form id="archon-login-form" onSubmit={(e) => void submit(e)} className="space-y-4 p-5" noValidate>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
          >
            {error}
          </p>
        )}
        <div>
          <label htmlFor="archon-login-username" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
            {t("ui.login.username", "Benutzername")}
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <Input
              ref={usernameRef}
              id="archon-login-username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              className="pl-9"
              placeholder={t("ui.login.username_placeholder", "Benutzername")}
            />
          </div>
        </div>
        <div>
          <label htmlFor="archon-login-password" className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
            {t("ui.login.password", "Passwort")}
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <Input
              id="archon-login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              className="pl-9"
              placeholder={t("ui.login.password_placeholder", "Passwort")}
            />
          </div>
        </div>
        <p className="text-xs leading-snug text-[var(--text-muted)]">
          {t("ui.login.hint", "Nach erfolgreicher Anmeldung werden Live-Daten sofort geladen. Passkey-Anmeldung bleibt im Benutzer-Tab der Einstellungen verfügbar.")}
        </p>
      </form>
    </Modal>
  );
}
