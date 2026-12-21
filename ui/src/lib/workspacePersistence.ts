/**
 * workspacePersistence.ts — Globale Einstellung „Arbeitszustand & Entwürfe merken“.
 *
 * Sicherheitsregel:
 * - Speichert ausschliesslich harmlose UI-Entwuerfe (z. B. aktive Studio-Sessions,
 *   Workflow-Matrix-Entwuerfe, offene Sub-Tabs).
 * - Niemals Passwoerter, API-Keys, Tokens oder Secrets!
 */

const FLAG_KEY = "archon_persist_workspace_state";
const DRAFT_PREFIX = "archon_draft_";

export function isWorkspacePersistenceEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(FLAG_KEY);
    if (raw === null) return true; // Default aktiv auf lokalem Host
    return raw === "1" || raw === "true";
  } catch {
    return true;
  }
}

export function setWorkspacePersistenceEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(FLAG_KEY, enabled ? "1" : "0");
    if (!enabled) {
      clearAllWorkspaceDrafts();
    }
  } catch {
    // ignore storage errors
  }
}

export function saveWorkspaceDraft(name: string, value: unknown): void {
  if (!isWorkspacePersistenceEnabled()) return;
  try {
    window.localStorage.setItem(`${DRAFT_PREFIX}${name}`, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function loadWorkspaceDraft<T>(name: string, fallback: T): T {
  if (!isWorkspacePersistenceEnabled()) return fallback;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PREFIX}${name}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function clearAllWorkspaceDrafts(): number {
  let removed = 0;
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        if (k && (k.startsWith(DRAFT_PREFIX) || k.startsWith("archon_wf_matrix_"))) {
          keys.push(k);
        }
      }
      for (const k of keys) {
        store.removeItem(k);
        removed += 1;
      }
    } catch {
      // ignore
    }
  }
  return removed;
}
