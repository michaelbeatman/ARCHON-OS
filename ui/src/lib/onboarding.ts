/**
 * Erststart-Onboarding: reine Entscheidungslogik (ohne React, node-testbar).
 */

/** sessionStorage-Schlüssel: Wizard ging in diesem Browser-Tab schon einmal automatisch auf. */
export const ONBOARDING_AUTO_OPEN_KEY = "archon:onboarding-auto-opened";

type StatusRecord = Record<string, unknown>;

/**
 * Soll der Setup-Wizard nach der Anmeldung automatisch aufgehen?
 *
 * Nur wenn `completed === false` und nicht übersprungen (`skipped !== true`) und
 * der Server den Wizard nicht ausdrücklich sperrt (z. B. Demo-Modus via `auto_open: false`).
 * Akzeptiert die kompakte Form (`completed`/`skipped`) ebenso wie die Backend-Antwort
 * (`onboarding_completed`/`dismissed`/`auto_open`).
 */
export function shouldAutoOpenOnboarding(status: unknown, alreadyShown: boolean): boolean {
  if (alreadyShown) return false;
  if (!status || typeof status !== "object" || Array.isArray(status)) return false;
  const s = status as StatusRecord;
  const completed = s.completed === true || s.onboarding_completed === true;
  const skipped = s.skipped === true || s.dismissed === true;
  if (completed || skipped) return false;
  if (s.auto_open === false) return false;
  return s.completed === false || s.onboarding_completed === false;
}

export function readOnboardingAutoOpened(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(ONBOARDING_AUTO_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingAutoOpened(storage: Pick<Storage, "setItem">): void {
  try {
    storage.setItem(ONBOARDING_AUTO_OPEN_KEY, "1");
  } catch {
    /* sessionStorage optional (privater Modus) */
  }
}

/** Workspace-Name, wenn Privatanwender das Firmenfeld leer lassen (Backend verlangt einen Namen). */
export function defaultWorkspaceName(language: string): string {
  return language.toLowerCase().startsWith("de") ? "Mein Archon" : "My Archon";
}
