/**
 * Gemeinsamer Profil-Cache für alle Chat-Stellen (Master-Chat, Agenten-Chat, …).
 * /api/hermes/profiles ist ~1 MB (72 Profile mit vollem Prompt, bis ~25 s Antwort)
 * — EINMAL laden und cachen, nicht pro Wrapper/Tick.
 */
export type ChatProfile = {
  id: string;
  person_name?: string;
  name?: string;
  category?: string;
  description?: string;
  avatar_url?: string;
  avatar?: string;
  provider?: string;
  model?: string;
  soul_mode?: string;
};

let cache: ChatProfile[] | null = null;
let lade: Promise<ChatProfile[]> | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("archon:profiles-changed", () => {
    cache = null;
    lade = null;
  });
}

export function getChatProfiles(): Promise<ChatProfile[]> {
  if (cache) return Promise.resolve(cache);
  if (!lade) {
    lade = (async () => {
      // Bis zu 3 Versuche (der 1-MB-Fetch ist auf dem Container manchmal >30 s).
      for (let versuch = 0; versuch < 3; versuch++) {
        const ctl = new AbortController();
        const to = window.setTimeout(() => ctl.abort(), 30000);
        try {
          const r = await fetch("/api/hermes/profiles/lean?active_only=true", { signal: ctl.signal, headers: { Accept: "application/json" } });
          const d = r.ok ? await r.json() : null;
          const pl: ChatProfile[] = d ? (Array.isArray(d) ? d : d.profiles || []) : [];
          if (pl.length) {
            cache = pl;
            return pl;
          }
        } catch {
          /* Retry */
        } finally {
          window.clearTimeout(to);
        }
        if (versuch < 2) await new Promise((r) => setTimeout(r, 5000));
      }
      return cache ?? [];
    })();
  }
  return lade.then((pl) => {
    // Fehler/leer NICHT kleben lassen: Aufruf-Zustand zurücksetzen, damit der
    // nächste Mount (Epoche-Remount/Tab-Klick) erneut versucht.
    if (!pl.length) lade = null;
    return pl;
  });
}
