/* Error copy for the settings panes.
 *
 * Three auth semantics have to stay visibly different, because the backend
 * really does answer with three different codes:
 *   - 401 → no session at all (`get_current_user_from_request` fell back to
 *           `usr_anonymous` and the route needs a real actor).
 *   - 403 → role check inside `auth.py` (`curr.get("role") != "admin"`) or the
 *           router-level `forbid_viewer_writes`.
 *   - 503 → `require_admin_or_503` found no verified admin session. Used by
 *           both SMTP routes and `POST /api/settings`. This is a permission
 *           wall, not a server crash, so it must never look like one.
 */

import type { TFn } from "./shared";
import type { SettingsErrorKind } from "./shared";

const TITLE: Record<SettingsErrorKind, { key: string; fallback: string }> = {
  unauthenticated: { key: "view.settings.err_title_unauth", fallback: "Nicht angemeldet (401)" },
  forbidden: { key: "view.settings.err_title_forbidden", fallback: "Keine Berechtigung (403)" },
  admin_required: { key: "view.settings.err_title_admin", fallback: "Admin-Session erforderlich (503)" },
  not_found: { key: "view.settings.err_title_notfound", fallback: "Nicht gefunden (404)" },
  bad_request: { key: "view.settings.err_title_bad_input", fallback: "Eingabe abgelehnt (400/422)" },
  rate_limited: { key: "view.settings.err_title_rate", fallback: "Kurz zu viele Anfragen (429)" },
  network: { key: "view.settings.err_title_network", fallback: "Verbindungsfehler" },
  unknown: { key: "view.settings.err_title_unknown", fallback: "Unerwarteter Fehler" },
};

const HINT: Record<SettingsErrorKind, { key: string; fallback: string }> = {
  unauthenticated: {
    key: "view.settings.err_hint_unauth",
    fallback: "Bitte anmelden. Bei aktivem Multi-User-Modus verlangt jede Schreibaktion eine Session.",
  },
  forbidden: {
    key: "view.settings.err_hint_forbidden",
    fallback:
      "Der Grund steht in der Meldung darüber. Benutzer und Anmeldung ändern dürfen nur Administratoren.",
  },
  admin_required: {
    key: "view.settings.err_hint_admin",
    fallback:
      "Diese Route prüft die Admin-Rolle serverseitig (require_admin_or_503). Mit einer Admin-Session neu laden.",
  },
  not_found: {
    key: "view.settings.err_hint_notfound",
    fallback: "Der Datensatz existiert nicht mehr — Liste neu laden.",
  },
  bad_request: {
    key: "view.settings.err_hint_bad_input",
    fallback: "Der Server hat die Eingaben abgelehnt — Werte prüfen und erneut senden.",
  },
  rate_limited: {
    key: "view.settings.err_hint_rate",
    fallback: "Es wurde nichts geändert. Bitte eine Minute warten und dann neu laden.",
  },
  network: {
    key: "view.settings.err_hint_network",
    fallback: "Der Server ist nicht erreichbar oder die Anfrage wurde abgebrochen.",
  },
  unknown: { key: "view.settings.err_hint_unknown", fallback: "" },
};

export function errorTitle(kind: SettingsErrorKind, t: TFn): string {
  const entry = TITLE[kind];
  return t(entry.key, entry.fallback);
}

export function errorHint(kind: SettingsErrorKind, t: TFn): string {
  const entry = HINT[kind];
  return t(entry.key, entry.fallback);
}

/** Permission walls get the warning palette, real failures the danger one. */
export function errorTone(kind: SettingsErrorKind): "warning" | "danger" {
  return kind === "unauthenticated" || kind === "forbidden" || kind === "admin_required" || kind === "rate_limited"
    ? "warning"
    : "danger";
}
