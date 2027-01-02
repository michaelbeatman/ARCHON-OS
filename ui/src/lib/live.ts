import { useEffect, useRef } from "react";
import { areasOf, createReloader, type LiveArea } from "./liveReload";

const STREAM_URL = "/api/v1/events/stream";
const RETRY_MS = 15_000;
const TICK_MS = 15_000;
const SAFETY_MS = 60_000;

/** `null`: Verbindung (wieder) da oder Fenster wieder sichtbar, alles kann sich geändert haben. */
type Listener = (areas: LiveArea[] | null) => void;

const listeners = new Set<Listener>();
let source: EventSource | null = null;
let retry: number | null = null;
let greeted = false;

const tell = (areas: LiveArea[] | null) => listeners.forEach((listener) => listener(areas));
const isLive = () => source?.readyState === EventSource.OPEN;

/** Eine Verbindung je Fenster, und nur solange es zu sehen ist: Browser erlauben wenige gleichzeitig. */
function connect() {
  if (source || document.hidden || !listeners.size) return;
  if (retry !== null) window.clearTimeout(retry);
  retry = null;
  const mine = new EventSource(STREAM_URL, { withCredentials: true });
  source = mine;
  mine.onopen = () => {
    // Beim ersten Mal haben die Ansichten gerade selbst geladen.
    if (greeted) tell(null);
    greeted = true;
  };
  mine.onmessage = (event: MessageEvent<string>) => {
    const areas = areasOf(event.data);
    if (areas.length) tell(areas);
  };
  mine.onerror = () => {
    // Bei einem Abbruch verbindet der Browser selbst neu, nach einer Ablehnung nicht.
    if (mine.readyState !== EventSource.CLOSED || source !== mine) return;
    source = null;
    retry = window.setTimeout(connect, RETRY_MS);
  };
}

function disconnect() {
  if (retry !== null) window.clearTimeout(retry);
  retry = null;
  source?.close();
  source = null;
}

function onVisibility() {
  if (document.hidden) {
    disconnect();
    return;
  }
  // Zurück im Fenster: sofort frisch. Die neue Verbindung soll dann nicht noch einmal laden.
  greeted = false;
  tell(null);
  connect();
}

function listen(listener: Listener): () => void {
  if (!listeners.size) document.addEventListener("visibilitychange", onVisibility);
  listeners.add(listener);
  connect();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    document.removeEventListener("visibilitychange", onVisibility);
    disconnect();
    greeted = false;
  };
}

interface LiveOptions {
  enabled?: boolean;
  /** Mindestabstand zwischen zwei Ladevorgängen. */
  gapMs?: number;
}

/**
 * Lädt eine Ansicht neu, sobald der Server eine Änderung in `areas` meldet.
 * Ohne Meldung nur einmal je Minute zur Sicherheit, ohne Verbindung alle 15 Sekunden.
 * Das erste Laden übernimmt die Ansicht selbst.
 */
export function useLiveReload(reload: () => unknown, areas: readonly LiveArea[], { enabled = true, gapMs = 3_000 }: LiveOptions = {}) {
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  }, [reload]);
  const wanted = areas.join(",");

  useEffect(() => {
    if (!enabled) return;
    const mine = wanted.split(",");
    const reloader = createReloader(() => latest.current(), gapMs);
    const unlisten = listen((changed) => {
      if (!changed || changed.some((area) => mine.includes(area))) reloader.request();
    });
    const timer = window.setInterval(() => {
      if (!document.hidden && (!isLive() || reloader.idleFor() >= SAFETY_MS)) reloader.request();
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
      unlisten();
      reloader.stop();
    };
  }, [enabled, gapMs, wanted]);
}
