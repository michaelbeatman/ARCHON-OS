import { ApiError } from "@/lib/api";

/**
 * Fehlerarten, die das UI unterscheiden MUSS.
 *
 * - `session`   503 — Admin-Session fehlt (`require_admin_or_503`)
 * - `forbidden` 403 — offenes Owner-Gate wurde nicht bestaetigt
 * - `too_large` 413 — Payload ueber dem Server-Cap
 * - `invalid`   422 — Schema-Validierung (`profiles_schema_validation_failed`)
 * - `protected` 400 — geschuetztes System-Profil
 * - `not_found` 404 — Profil existiert nicht (mehr)
 * - `network`   kein HTTP-Status
 * - `abort`     bewusst abgebrochen (kein Fehler im UI)
 */
export type ErrorKind =
  | "session"
  | "forbidden"
  | "too_large"
  | "invalid"
  | "protected"
  | "not_found"
  | "network"
  | "abort"
  | "unknown";

export interface ProfileError {
  kind: ErrorKind;
  status: number;
  message: string;
  code?: string;
  /** Bei 413: der serverseitige Cap in Bytes, falls geliefert. */
  maxBytes?: number;
  /** Bei 403: die Gate-ID, die der Owner bestaetigen muss. */
  gateId?: string;
}

export function isAbort(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  if (error instanceof Error && error.name === "AbortError") return true;
  return false;
}

function pickString(source: Record<string, unknown>, keys: ReadonlyArray<string>): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function pickNumber(source: Record<string, unknown>, keys: ReadonlyArray<string>): number | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

/**
 * `detail` kann beim Profil-Router drei Formen haben:
 *  1. ein blanker String  (z. B. "System-Profil 'founder' kann nicht ...")
 *  2. `{code, params: {error}}` (422) bzw. `{code, max_bytes}` (413)
 *  3. gar nichts
 * Deshalb wird hier defensiv entpackt statt blind `String(detail)` zu nehmen.
 */
function unpackDetail(detail: unknown): { message?: string; code?: string; maxBytes?: number; gateId?: string } {
  if (typeof detail === "string") {
    return { message: detail.trim() || undefined };
  }
  if (detail && typeof detail === "object") {
    const obj = detail as Record<string, unknown>;
    const params = (obj.params && typeof obj.params === "object" ? obj.params : {}) as Record<string, unknown>;
    return {
      message:
        pickString(obj, ["error", "message", "detail"]) ??
        pickString(params, ["error", "message", "detail"]),
      code: typeof obj.code === "string" ? obj.code : undefined,
      maxBytes: pickNumber(obj, ["max_bytes", "maxBytes"]) ?? pickNumber(params, ["max_bytes", "maxBytes"]),
      gateId: pickString(obj, ["gate_id", "gateId"]),
    };
  }
  return {};
}

function kindForStatus(status: number): ErrorKind {
  if (status === 503) return "session";
  if (status === 403) return "forbidden";
  if (status === 413) return "too_large";
  if (status === 422) return "invalid";
  if (status === 404) return "not_found";
  if (status === 400) return "protected";
  return "unknown";
}

/**
 * Normalisiert jeden geworfenen Wert in eine `ProfileError`.
 *
 * Bei 400 wird zusaetzlich geprueft, ob es sich um ein geschuetztes
 * System-Profil handelt — der Server benutzt 400 sowohl fuer
 * `ProfileProtectedError` als auch fuer ungueltige `profile_id`.
 */
export function describeError(error: unknown): ProfileError {
  if (isAbort(error)) {
    return { kind: "abort", status: 0, message: "aborted" };
  }

  if (error instanceof ApiError) {
    const unpacked = unpackDetail(error.detail);
    const kind = kindForStatus(error.status);
    const message = unpacked.message ?? error.message ?? `HTTP ${error.status}`;
    return {
      kind,
      status: error.status,
      message,
      code: unpacked.code ?? error.code,
      maxBytes: unpacked.maxBytes,
      gateId: unpacked.gateId,
    };
  }

  if (error instanceof Error) {
    return { kind: "network", status: 0, message: error.message };
  }

  return { kind: "unknown", status: 0, message: String(error) };
}

/** 413: lesbare Meldung aus dem Server-Cap bauen, sofern vorhanden. */
export function payloadTooLargeMessage(maxBytes?: number): string {
  if (maxBytes && maxBytes > 0) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
    return `Die Datei ist zu groß für den Upload (Server-Limit: ${mb} MB).`;
  }
  return "Die Datei ist zu groß für den Upload (HTTP 413).";
}

/**
 * Hinweistext je Fehlerart. `t` wird durchgereicht, damit die Texte aus den
 * bestehenden Locale-Dateien kommen und nur hier einen Fallback tragen.
 */
export function errorHint(kind: ErrorKind, t: (key: string, fallback?: string) => string): string | null {
  switch (kind) {
    case "session":
      return t(
        "ui.agent_profiles.session_missing_hint",
        "Für Schreibzugriffe wird eine Admin-Session benötigt. Bitte neu anmelden.",
      );
    case "forbidden":
      return t(
        "ui.agent_profiles.gate_hint",
        "Diese Aktion ist ein Rechte-Eingriff und braucht die Bestätigung des Owners.",
      );
    case "too_large":
      return t("ui.agent_profiles.too_large_hint", "Bitte eine kleinere Datei wählen.");
    case "invalid":
      return t(
        "ui.agent_profiles.invalid_hint",
        "Der Server hat das Profil abgelehnt: Pflichtfelder (Name, Person, Domäne, Modell) dürfen nicht leer sein.",
      );
    case "protected":
      return t(
        "ui.agent_profiles.protected_hint",
        "System-Profile (default, hermes_default, founder) sind schreibgeschützt und können nicht gelöscht werden.",
      );
    case "not_found":
      return t("ui.agent_profiles.not_found_hint", "Das Profil existiert nicht mehr. Liste neu laden.");
    case "network":
      return t("ui.agent_profiles.connection_hint", "Server nicht erreichbar. Verbindung prüfen und erneut versuchen.");
    default:
      return null;
  }
}
