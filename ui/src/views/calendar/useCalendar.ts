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
import { addDays, dateWindowFor, eventDate, eventTime, matchesQuery, parseIsoDate, stepCursor, toIsoDate } from "./format";
import { isAbort, toCalendarError, type CalendarError } from "./errors";
import { useCalendarActions } from "./useCalendarActions";

export interface CalendarData {
  events: CalendarEvent[];
  focusSlots: CalendarFocusSlot[];
  sources: CalendarSource[];
  bookingTypes: CalendarBookingType[];
}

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
  region: string;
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
  clearError: () => void;
  setFocusDuration: (minutes: number) => void;
  setFocusDays: (days: number) => void;
  toggleLayer: (layer: CalendarLayer) => void;
  setRegion: (code: string) => void;
  step: (delta: number) => void;
  goToday: () => void;
  goToDate: (iso: string, mode?: CalendarMode) => void;
  reload: () => void;
}

const REGION_KEY = "archon_calendar_region";
const LAYERS_KEY = "archon_calendar_layers";

function storedLayers(): LayerVisibility {
  try {
    return { ...ALL_LAYERS_VISIBLE, ...(JSON.parse(localStorage.getItem(LAYERS_KEY) || "{}") as Partial<LayerVisibility>) };
  } catch {
    return ALL_LAYERS_VISIBLE;
  }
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
  const [mode, setMode] = useState<CalendarMode>("week");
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
  const [layers, setLayers] = useState<LayerVisibility>(storedLayers);
  const [region, setRegion] = useState<string>(() => localStorage.getItem(REGION_KEY) || "BY");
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
      `&end_date=${encodeURIComponent(endIso)}&source=all&holiday_state=${region}`;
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
  }, [startIso, endIso, focusDuration, focusDays, region, reloadToken]);

  useEffect(() => localStorage.setItem(REGION_KEY, region), [region]);
  useEffect(() => localStorage.setItem(LAYERS_KEY, JSON.stringify(layers)), [layers]);

  useEffect(() => {
    const refresh = () => setReloadToken((token) => token + 1);
    window.addEventListener("archon:sync", refresh);
    return () => window.removeEventListener("archon:sync", refresh);
  }, []);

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
      return matchesQuery(ev, query);
    });
    return list;
  }, [data.events, layers, query]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of visibleEvents) {
      const first = eventDate(ev);
      if (!first) continue;
      // Mehrtägige ganze Tage stehen an jedem ihrer Tage.
      const last = eventTime(ev) ? first : String(ev.end || "").slice(0, 10);
      for (let day = first, i = 0; i === 0 || (day <= last && i < 62); i += 1) {
        if (day >= startIso && day <= endIso) {
          const bucket = map.get(day);
          if (bucket) bucket.push(ev);
          else map.set(day, [ev]);
        }
        day = toIsoDate(addDays(parseIsoDate(day), 1));
      }
    }
    return map;
  }, [visibleEvents, startIso, endIso]);

  const step = useCallback((delta: number) => setCursor((current) => stepCursor(current, mode, delta)), [mode]);

  const goToday = useCallback(() => setCursor(new Date()), []);

  const goToDate = useCallback((iso: string, nextMode?: CalendarMode) => {
    setCursor(parseIsoDate(iso));
    if (nextMode) setMode(nextMode);
  }, []);

  const toggleLayer = useCallback((layer: CalendarLayer) => {
    setLayers((current) => ({ ...current, [layer]: !current[layer] }));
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
    region,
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
    clearError: () => setError(null),
    setFocusDuration,
    setFocusDays,
    toggleLayer,
    setRegion,
    step,
    goToday,
    goToDate,
    reload,
  };
}
