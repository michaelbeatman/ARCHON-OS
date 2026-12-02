/**
 * Aufloesung des echten Log-SSE-Endpunkts im Backend.
 *
 * Befund (Audit 01-01, verifiziert in `archon/`):
 * - Es existiert genau EIN SSE-Endpunkt: `GET /api/v1/events/stream`
 *   (`main.py` registriert `archon.services.runtime_endpoints.sse_events_stream`,
 *   `text/event-stream`). Er haengt am In-Process-Event-Bus und liefert
 *   ausschliesslich Ereignisse (`kanban_updated`, `ticker_update`,
 *   `hitl_required`, `tool_runtime`, ...) — er streamt KEINE Container-Logzeilen.
 * - Container-Logs gibt es nur als Pull-Endpunkte:
 *   `/api/v1/container/logs`, `/api/v1/container/all-logs`,
 *   `/api/v1/hermes/profile-logs`.
 *
 * Deshalb wird ein SSE-Pfad nur benutzt, wenn er real existiert UND
 * `text/event-stream` liefert. Sonst bleibt das 2.5s-Polling der einzige Weg —
 * die UI haengt dann nie leer, sondern faellt deterministisch zurueck.
 */

/** Der einzige real existierende SSE-Stream (Event-Bus, keine Logzeilen). */
export const EVENT_BUS_SSE_PATH = "/api/v1/events/stream";

/** Pfade, die der Audit-Annahme nach existieren koennten — hier bewusst geprueft. */
const LOG_SSE_CANDIDATES: readonly string[] = ["/api/v1/logs/stream", "/api/logs/stream"];

const PROBE_TIMEOUT_MS = 3000;
/** Ergebnis-Cache: verhindert Probe-Sturm bei jedem Re-Render/Unmount. */
const PROBE_TTL_MS = 60_000;

export interface ResolvedLogSse {
  /** Genutzter SSE-Pfad — `null` ⇒ reines Polling. */
  path: string | null;
  /** `false`, wenn der Endpunkt keine Logzeilen traegt (nur Polling sinnvoll). */
  carriesLogLines: boolean;
  /** Menschenlesbare Begruendung fuer den UI-Badge. */
  reason: string;
}

/**
 * Baut die Pull-URL fuer Logs. Spiegelt exakt den Pfad aus `useLogStream.ts`,
 * damit Polling und SSE-Fallback identische Daten liefern.
 */
export function buildLogsPullPath(
  subTab: string,
  container: string,
  profileId: string,
  tail: number,
): string {
  if (subTab === "containers") {
    return container === "all"
      ? `/api/v1/container/all-logs?tail=${Math.min(tail, 80)}`
      : `/api/v1/container/logs?container_name=${encodeURIComponent(container)}&tail=${tail}`;
  }
  return `/api/v1/hermes/profile-logs?profile_id=${encodeURIComponent(profileId || "default")}&tail=${tail}`;
}

/**
 * Probe per nacktem `fetch` (nicht `apiFetch`): nur die Header sind relevant,
 * der Body wird sofort verworfen. `apiFetch` wuerde auf `res.text()` eines
 * endlosen Streams blockieren. Auth laeuft ueber dieselben Cookies wie
 * `apiFetch` (`credentials: "include"`).
 */
async function probeSse(path: string, signal?: AbortSignal): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort);

  try {
    const res = await fetch(path, {
      method: "GET",
      headers: { Accept: "text/event-stream" },
      credentials: "include",
      signal: controller.signal,
    });
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const isStream = res.status === 200 && contentType.includes("text/event-stream");
    // Body nicht lesen — Stream sofort schliessen.
    controller.abort();
    return isStream;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}

let cached: { at: number; value: ResolvedLogSse } | null = null;
let inflight: Promise<ResolvedLogSse> | null = null;

/**
 * Ermittelt, ob ein Log-faehiger SSE-Stream bereitsteht. Ergebnis wird
 * zeitlich befristet gecacht, damit mehrere Mounts nicht mehrfach proben.
 */
export function resolveLogSse(signal?: AbortSignal): Promise<ResolvedLogSse> {
  const now = Date.now();
  if (cached && now - cached.at < PROBE_TTL_MS) return Promise.resolve(cached.value);
  if (inflight) return inflight;

  inflight = (async (): Promise<ResolvedLogSse> => {
    for (const candidate of LOG_SSE_CANDIDATES) {
      if (await probeSse(candidate, signal)) {
        const value: ResolvedLogSse = {
          path: candidate,
          carriesLogLines: true,
          reason: "Live-Stream aktiv",
        };
        cached = { at: Date.now(), value };
        return value;
      }
    }
    // Event-Bus-Stream existiert, traegt aber keine Logzeilen ⇒ kein Live-Log.
    const busAlive = await probeSse(EVENT_BUS_SSE_PATH, signal);
    const value: ResolvedLogSse = {
      path: null,
      carriesLogLines: false,
      reason: busAlive
        ? "Backend ohne Log-SSE (nur Event-Bus) — Polling 2.5s"
        : "Kein SSE erreichbar — Polling 2.5s",
    };
    cached = { at: Date.now(), value };
    return value;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}

/** Nur fuer Retry nach Netzwechsel/Reconnect. */
export function resetLogSseProbe(): void {
  cached = null;
  inflight = null;
}
