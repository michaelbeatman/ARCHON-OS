/**
 * Zustand und Datenfluss des Operations-Kalenders.
 *
 * Der Hook kapselt Laden (Termine, Fokus-Slots, Quellen, Buchungstypen),
 * die Cursornavigation der Monats-/Listenansicht, die Layer- und
 * Suchfilterung und delegiert alle Schreibvorgaenge an
 * `useCalendarActions`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  type CalendarBookingType,
  type CalendarBookingTypesResponse,
  type CalendarEvent,
  type CalendarEventsResponse,
  type CalendarFocusSlot,
  type CalendarFocusSlotsResponse,
  type CalendarSource,
  type CalendarSourcesResponse,
} from "@/lib/api";
import {
  ALL_LAYERS_VISIBLE,
  CALENDAR_TIMEOUT_MS,
  EVENTS_API,
  FOCUS_DAYS_DEFAULT,
  FOCUS_DURATION_DEFAULT,
  FOCUS_SLOTS_API,
  BOOKING_TYPES_API,
  SOURCES_API,
  layerForEvent,
  type CalendarLayer,
  type CalendarMode,
  type LayerVisibility,
} from "./shared";
import { dateWindowFor, matchesQuery, toIsoDate } from "./format";
import { isAbort, toCalendarError, type CalendarError } from "./errors";
import { useCalendarActions } from "./useCalendarActions";

export interface CalendarData {
  events: CalendarEvent[];
  focusSlots: CalendarFocusSlot[];
  sources: CalendarSource[];
  bookingTypes: CalendarBookingType[];
}

/**
 * Farben und Labels der Layer. `workflow` und `n8n` teilen sich im Backend
 * denselben Layer-String, werden im UI aber getrennt geschaltet.
 */
export interface CalendarController {
  cursor: Date;
  mode: CalendarMode;
  data: CalendarData;
  loading: boolean;
  busy: string | null;
  error: CalendarError | null;
  notice: string | null;
  query: string;
  layers: LayerVisibility;
  focusDuration: number;
  focusDays: number;
  visibleEvents: CalendarEvent[];
  eventsByDay: Map<string, CalendarEvent[]>;
  rangeStart: string;
  rangeEnd: string;
  actions: ReturnType<typeof useCalendarActions>;
  setMode: (mode: CalendarMode) => void;
  setQuery: (query: string) => void;
  setNotice: (message: string | null) => void;
  setFocusDuration: (minutes: number) => void;
  setFocusDays: (days: number) => void;
  toggleLayer: (layer: CalendarLayer) => void;
  stepMonth: (delta: number) => void;
  goToday: () => void;
  goToDate: (iso: string) => void;
  reload: () => void;
}

function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort((a, b) => {
    const da = String(a.date || a.start || "");
    const db = String(b.date || b.start || "");
    if (da !== db) return da.localeCompare(db);
    if (!!a.all_day !== !!b.all_day) return a.all_day ? -1 : 1;
    return String(a.time || "").localeCompare(String(b.time || ""));
  });
}

export function useCalendar(): CalendarController {
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [mode, setMode] = useState<CalendarMode>("month");
  const [data, setData] = useState<CalendarData>({
    events: [],
    focusSlots: [],
    sources: [],
    bookingTypes: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<CalendarError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState<string>("");
  const [layers, setLayers] = useState<LayerVisibility>(ALL_LAYERS_VISIBLE);
  const [focusDuration, setFocusDuration] = useState<number>(FOCUS_DURATION_DEFAULT);
  const [focusDays, setFocusDays] = useState<number>(FOCUS_DAYS_DEFAULT);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const seqRef = useRef<number>(0);
  const aliveRef = useRef<boolean>(true);

  const { startIso, endIso } = useMemo(() => dateWindowFor(cursor, mode), [cursor, mode]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    const controller = new AbortController();
    setLoading(true);

    const eventsUrl =
      `${EVENTS_API}?start_date=${encodeURIComponent(startIso)}` +
      `&end_date=${encodeURIComponent(endIso)}&source=all`;
    const focusUrl =
      `${FOCUS_SLOTS_API}?duration_min=${encodeURIComponent(String(focusDuration))}` +
      `&days_ahead=${encodeURIComponent(String(focusDays))}`;

    void (async () => {
      const [eventsRes, focusRes, sourcesRes, bookingRes] = await Promise.allSettled([
        apiFetch<CalendarEventsResponse>(eventsUrl, { signal: controller.signal, timeoutMs: CALENDAR_TIMEOUT_MS }),
        apiFetch<CalendarFocusSlotsResponse>(focusUrl, { signal: controller.signal, timeoutMs: CALENDAR_TIMEOUT_MS }),
        apiFetch<CalendarSourcesResponse>(SOURCES_API, { signal: controller.signal, timeoutMs: CALENDAR_TIMEOUT_MS }),
        apiFetch<CalendarBookingTypesResponse>(BOOKING_TYPES_API, {
          signal: controller.signal,
          timeoutMs: CALENDAR_TIMEOUT_MS,
        }),
      ]);

      if (!aliveRef.current || seqRef.current !== seq) return;

      // Der Terminabruf ist der einzige Pflicht-Bestandteil: scheitert er,
      // ist die Ansicht leer und der Fehler gehoert ins Banner.
      if (eventsRes.status === "rejected") {
        if (!isAbort(eventsRes.reason)) {
          setError(toCalendarError(eventsRes.reason));
        }
        setLoading(false);
        return;
      }

      const next: CalendarData = {
        events: sortEvents(eventsRes.value.events ?? []),
        focusSlots: focusRes.status === "fulfilled" ? (focusRes.value.slots ?? []) : [],
        sources: sourcesRes.status === "fulfilled" ? (sourcesRes.value.sources ?? []) : [],
        bookingTypes: bookingRes.status === "fulfilled" ? (bookingRes.value.types ?? []) : [],
      };

      setData(next);
      setError(null);
      setLoading(false);
    })();

    return () => controller.abort();
  }, [startIso, endIso, focusDuration, focusDays, reloadToken]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  /**
   * Klammer fuer alle Schreibaktionen: Busy setzen, Fehler einsammeln,
   * Erfolgsmeldung stehen lassen und die Liste neu laden. Fehler werden NICHT
   * geworfen, sondern im Banner gezeigt — die aufrufende Komponente muss also
   * nicht selbst try/catch schreiben.
   */
  const run = useCallback(
    async <R,>(label: string, task: () => Promise<R>, options?: { reload?: boolean }): Promise<R | undefined> => {
      setBusy(label);
      setError(null);
      try {
        const result = await task();
        if (options?.reload !== false) {
          setReloadToken((token) => token + 1);
        }
        return result;
      } catch (err) {
        if (!isAbort(err)) {
          setError(toCalendarError(err));
          setNotice(null);
        }
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const actions = useCalendarActions({ run, setNotice });

  const visibleEvents = useMemo(() => {
    const list = data.events.filter((ev) => {
      const layer = layerForEvent(ev);
      if (layers[layer as CalendarLayer] === false) return false;
      // `workflow` und `n8n` teilen sich serverseitig den Layer-String
      // "n8n"; die Checkbox "workflow" schaltet beide mit.
      if (layer === "n8n" && layers.workflow === false) return false;
      return matchesQuery(ev, query);
    });
    return list;
  }, [data.events, layers, query]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of visibleEvents) {
      const key = String(ev.date || ev.start || "").slice(0, 10);
      if (!key) continue;
      const bucket = map.get(key);
      if (bucket) bucket.push(ev);
      else map.set(key, [ev]);
    }
    return map;
  }, [visibleEvents]);

  const stepMonth = useCallback((delta: number) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }, []);

  const goToday = useCallback(() => setCursor(new Date()), []);

  const goToDate = useCallback((iso: string) => {
    const parts = iso.split("-").map((p) => Number.parseInt(p, 10));
    const [y, m, d] = parts;
    if (y && m && d) setCursor(new Date(y, m - 1, d));
  }, []);

  const toggleLayer = useCallback((layer: CalendarLayer) => {
    setLayers((current) => {
      const next = { ...current, [layer]: !current[layer] };
      if (layer === "workflow") next.n8n = next.workflow;
      return next;
    });
  }, []);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  return {
    cursor,
    mode,
    data,
    loading,
    busy,
    error,
    notice,
    query,
    layers,
    focusDuration,
    focusDays,
    visibleEvents,
    eventsByDay,
    rangeStart: startIso,
    rangeEnd: endIso,
    actions,
    setMode,
    setQuery,
    setNotice,
    setFocusDuration,
    setFocusDays,
    toggleLayer,
    stepMonth,
    goToday,
    goToDate,
    reload,
  };
}

/** Heutiges Datum als `YYYY-MM-DD` — fuer die Hervorhebung im Raster. */
export function todayIso(): string {
  return toIsoDate(new Date());
}
