/**
 * Farb-Tokens und Hell/Dunkel lagen bisher nur im jeweiligen Browser. Der Server
 * hält den letzten Stand, damit andere Geräte und die Desktop-App ihn übernehmen.
 */
import { applyTokenOverrides, loadTokenOverrides, TOKEN_OVERRIDES_KEY } from "@/lib/tokenOverrides";

const URL = "/api/theme/browser-look";
const VERSION_KEY = "archon_look_version";
const THEME_KEY = "archon_ui_theme";
export const LOOK_EVENT = "archon:look-synced";

interface BrowserLook {
  tokens?: Record<string, string>;
  theme?: string;
  version?: string;
}

let timer: number | undefined;

function hasLocalLook(): boolean {
  return localStorage.getItem(TOKEN_OVERRIDES_KEY) !== null || localStorage.getItem(THEME_KEY) !== null;
}

async function pushLook(): Promise<void> {
  try {
    const res = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tokens: loadTokenOverrides(), theme: localStorage.getItem(THEME_KEY) ?? "light" }),
    });
    if (!res.ok) return; // Ohne Adminrechte bleibt es beim lokalen Stand.
    const saved = (await res.json()) as BrowserLook;
    if (saved.version) localStorage.setItem(VERSION_KEY, saved.version);
  } catch {
    /* Server nicht erreichbar: lokal gilt weiter */
  }
}

/** Nach jeder Änderung aufrufen; mehrere kurz hintereinander werden zusammengefasst. */
export function scheduleLookPush(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void pushLook(), 700);
}

/** Beim Start: neueren Serverstand übernehmen oder den eigenen erstmals hinterlegen. */
export async function syncLook(): Promise<void> {
  try {
    const res = await fetch(URL, { headers: { Accept: "application/json" } });
    if (!res.ok) return;
    const look = (await res.json()) as BrowserLook;
    const known = localStorage.getItem(VERSION_KEY);
    if (!look.version) {
      if (hasLocalLook()) await pushLook();
      return;
    }
    // Eigene Einstellungen aus der Zeit vor dem Abgleich nie überschreiben.
    if (look.version === known || (known === null && hasLocalLook())) return;
    localStorage.setItem(TOKEN_OVERRIDES_KEY, JSON.stringify(look.tokens ?? {}));
    if (look.theme) localStorage.setItem(THEME_KEY, look.theme);
    localStorage.setItem(VERSION_KEY, look.version);
    applyTokenOverrides(loadTokenOverrides());
    window.dispatchEvent(new Event(LOOK_EVENT));
  } catch {
    /* Speicher oder Server nicht verfügbar */
  }
}
