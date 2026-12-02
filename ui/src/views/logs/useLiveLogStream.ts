import { useCallback, useEffect, useRef, useState } from "react";
import { resolveLogSse, type ResolvedLogSse } from "./logStreamEndpoint";

/**
 * Live-Log-Stream fuer `/app/logs` (Audit 01-01).
 *
 * Reihenfolge, bewusst defensiv:
 * 1. Beim Mount wird der echte Backend-SSE-Endpunkt ermittelt
 *    (`resolveLogSse`). Existiert ein Log-faehiger Stream ⇒ `EventSource`.
 * 2. `onerror` schaltet hart auf `polling` um (kein Endlos-Reconnect gegen
 *    eine tote Proxy-Strecke). `EventSource` schliesst sich bei einem
 *    HTTP-Fehler selbst — wir erzwingen `.close()` zusaetzlich.
 * 3. Solange `mode === "polling"` liefert dieser Hook nur den Zustand; das
 *    eigentliche 2.5s-Polling bleibt in `useLogStream` und greift damit
 *    auch bei Proxy-/Netzwerk-Unterbrechung — der Screen haengt nie leer.
 */

export type LogStreamMode = "probing" | "live" | "polling";

/** Zeilen pro Chunk begrenzen — schuetzt vor DOM-Explosion bei Log-Floods. */
const MAX_LIVE_LINES = 2000;

export interface UseLiveLogStreamOptions {
  /** Nur im Container-/Profil-Subtab streamen. */
  enabled: boolean;
  /** Container oder Profil-ID; Wechsel baut den Stream neu auf. */
  selectionKey: string;
  /** Liefert eine SSE-URL (`null` ⇒ dieser Subtab ist nicht stream-faehig). */
  buildUrl: () => string | null;
  /** Empfaengt jede geparste Zeile. */
  onLine: (line: string) => void;
}

export interface LiveLogStreamState {
  mode: LogStreamMode;
  /** Warum kein Live-Stream laeuft (Badge-Tooltip). */
  reason: string;
  /** Empfangene Live-Zeilen seit Verbindungsaufbau. */
  received: number;
  /** Manueller Neuversuch nach Fallback. */
  reconnect: () => void;
}

interface SsePayload {
  type?: string;
  data?: unknown;
  line?: unknown;
  message?: unknown;
}

/** Normalisiert ein SSE-`data:`-Frame auf Logzeilen (mehrzeilig erlaubt). */
function extractLines(raw: string): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as SsePayload;
      const candidate = parsed.line ?? parsed.message ?? parsed.data;
      if (typeof candidate === "string") return candidate.split("\n");
      if (Array.isArray(candidate)) {
        return candidate.filter((v): v is string => typeof v === "string");
      }
      // Reine Event-Bus-Nachrichten (kanban_updated etc.) sind keine Logzeilen.
      return [];
    } catch {
      return trimmed.split("\n");
    }
  }
  if (trimmed.startsWith(":")) return []; // keepalive-Kommentar
  return trimmed.split("\n");
}

export function useLiveLogStream({
  enabled,
  selectionKey,
  buildUrl,
  onLine,
}: UseLiveLogStreamOptions): LiveLogStreamState {
  const [mode, setMode] = useState<LogStreamMode>("probing");
  const [reason, setReason] = useState<string>("");
  const [received, setReceived] = useState<number>(0);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  /** Ref-Callback: haelt `onLine` frisch, ohne den Effect neu zu bauen. */
  const onLineRef = useRef(onLine);
  useEffect(() => {
    onLineRef.current = onLine;
  }, [onLine]);

  /**
   * URL-Bauer in einer Ref: Aufrufer duerfen eine Inline-Closure uebergeben,
   * ohne dass jeder Render den Stream neu aufbaut.
   */
  const buildUrlRef = useRef(buildUrl);
  useEffect(() => {
    buildUrlRef.current = buildUrl;
  }, [buildUrl]);

  const sourceRef = useRef<EventSource | null>(null);

  const reconnect = useCallback(() => {
    setMode("probing");
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setMode("polling");
      setReason("");
      return;
    }

    const url = buildUrlRef.current();
    if (!url) {
      setMode("polling");
      setReason("");
      return;
    }

    let active = true;
    let lines = 0;
    let es: EventSource | null = null;
    const controller = new AbortController();

    const fallBack = (why: string) => {
      if (!active) return;
      es?.close();
      if (sourceRef.current === es) sourceRef.current = null;
      setReason(why);
      setMode("polling");
    };

    void resolveLogSse(controller.signal).then((resolution: ResolvedLogSse) => {
      if (!active) return;
      if (!resolution.path || !resolution.carriesLogLines) {
        setReason(resolution.reason);
        setMode("polling");
        return;
      }

      try {
        es = new EventSource(resolution.path, { withCredentials: true });
      } catch {
        fallBack("EventSource nicht verfuegbar — Polling 2.5s");
        return;
      }
      sourceRef.current = es;
      setReason("");

      es.onopen = () => {
        if (!active) return;
        setMode("live");
      };

      es.onmessage = (event: MessageEvent<string>) => {
        if (!active) return;
        const incoming = extractLines(event.data);
        if (incoming.length === 0) return;
        lines += incoming.length;
        setReceived(lines);
        for (const line of incoming.slice(-MAX_LIVE_LINES)) {
          onLineRef.current(line);
        }
      };

      es.onerror = () => {
        if (!active) return;
        // Absichtlich KEIN Reconnect: die UI faellt auf Polling und bleibt gefuellt.
        fallBack("Live-Stream unterbrochen — Polling 2.5s");
      };
    });

    return () => {
      active = false;
      controller.abort();
      es?.close();
      if (sourceRef.current === es) sourceRef.current = null;
    };
  }, [enabled, selectionKey, retryNonce]);

  return { mode, reason, received, reconnect };
}
