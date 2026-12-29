/**
 * Schreiboperationen des Operations-Kalenders.
 *
 * Getrennt von `useCalendar`, damit Lade- und Schreibpfad unabhaengig
 * lesbar bleiben. Alle Aufrufe laufen ueber denselben `run`-Wrapper des
 * Controllers, der Busy-Flag, Fehlerzustand und anschliessendes Reload
 * zentral behandelt.
 */

import { useCallback } from "react";
import {
  apiFetch,
  apiFetchBlob,
  type CalendarBookingTypePayload,
  type CalendarBookingTypeResponse,
  type CalendarEventCreatePayload,
  type CalendarEventResponse,
  type CalendarEventUpdatePayload,
  type CalendarIcsImportResponse,
  type CalendarSourcePayload,
  type CalendarSourceResponse,
  type CalendarSourceSyncResponse,
} from "@/lib/api";
import {
  BOOKING_TYPES_API,
  EXPORT_ICS_API,
  EVENTS_API,
  IMPORT_ICS_API,
  SOURCES_API,
  SYNC_TIMEOUT_MS,
  ICS_IMPORT_TIMEOUT_MS,
  CALENDAR_TIMEOUT_MS,
} from "./shared";

export interface CalendarActionsHost {
  /** Fuehrt eine Aktion mit Busy/Fehler/Reload-Klammer aus. */
  run: <R>(label: string, task: () => Promise<R>, options?: { reload?: boolean }) => Promise<R | undefined>;
  /** Setzt eine Erfolgsmeldung fuer das Banner. */
  setNotice: (message: string | null) => void;
}

export interface CreateEventArgs {
  payload: CalendarEventCreatePayload;
  successMessage: string;
}

export interface UpdateEventArgs {
  eventId: string;
  /** Bei Serienterminen die ID des Stammtermins (`parent_id ?? id`). */
  payload: CalendarEventUpdatePayload;
  successMessage: string;
}

export interface DeleteEventArgs {
  eventId: string;
  /** Nur setzen, wenn ausschliesslich dieses Vorkommen geloescht wird. */
  occurrenceDate?: string;
  successMessage: string;
}

export function useCalendarActions(host: CalendarActionsHost) {
  const { run, setNotice } = host;

  const createEvent = useCallback(
    ({ payload, successMessage }: CreateEventArgs) =>
      run("create", async () => {
        const res = await apiFetch<CalendarEventResponse>(EVENTS_API, {
          method: "POST",
          body: payload,
          timeoutMs: CALENDAR_TIMEOUT_MS,
        });
        setNotice(successMessage);
        return res.event;
      }),
    [run, setNotice],
  );

  const updateEvent = useCallback(
    ({ eventId, payload, successMessage }: UpdateEventArgs) =>
      run("update", async () => {
        const res = await apiFetch<CalendarEventResponse>(`${EVENTS_API}/${encodeURIComponent(eventId)}`, {
          method: "PATCH",
          body: payload,
          timeoutMs: CALENDAR_TIMEOUT_MS,
        });
        setNotice(successMessage);
        return res.event;
      }),
    [run, setNotice],
  );

  const deleteEvent = useCallback(
    ({ eventId, occurrenceDate, successMessage }: DeleteEventArgs) =>
      run("delete", async () => {
        const query = occurrenceDate ? `?occurrence_date=${encodeURIComponent(occurrenceDate)}` : "";
        await apiFetch<{ status?: string; deleted_id: string }>(
          `${EVENTS_API}/${encodeURIComponent(eventId)}${query}`,
          { method: "DELETE", timeoutMs: CALENDAR_TIMEOUT_MS },
        );
        setNotice(successMessage);
        return eventId;
      }),
    [run, setNotice],
  );

  /** Entwirft E-Mails an die Teilnehmer; verschickt wird erst aus dem Eingang. */
  const draftInvites = useCallback(
    (eventId: string) =>
      run(
        "invite",
        async () => {
          const res = await apiFetch<{ draft_ids?: string[]; draft_error?: string | null }>(`${EVENTS_API}/${encodeURIComponent(eventId)}/invite`, { method: "POST", timeoutMs: CALENDAR_TIMEOUT_MS });
          const count = res.draft_ids?.length ?? 0;
          if (!count) throw new Error(res.draft_error || "Es konnte kein Entwurf angelegt werden.");
          setNotice(count === 1 ? "Einladung liegt als Entwurf im Eingang." : `${count} Einladungen liegen als Entwürfe im Eingang.`);
          return count;
        },
        { reload: false },
      ),
    [run, setNotice],
  );

  const saveSource = useCallback(
    (payload: CalendarSourcePayload, successMessage: string) =>
      run("source-save", async () => {
        const res = await apiFetch<CalendarSourceResponse>(SOURCES_API, {
          method: "POST",
          body: payload,
          timeoutMs: CALENDAR_TIMEOUT_MS,
        });
        setNotice(successMessage);
        return res.source;
      }),
    [run, setNotice],
  );

  const deleteSource = useCallback(
    (sourceId: string, successMessage: string) =>
      run("source-delete", async () => {
        await apiFetch<{ status?: string; deleted_id: string }>(
          `${SOURCES_API}/${encodeURIComponent(sourceId)}`,
          { method: "DELETE", timeoutMs: CALENDAR_TIMEOUT_MS },
        );
        setNotice(successMessage);
        return sourceId;
      }),
    [run, setNotice],
  );

  const syncSource = useCallback(
    (sourceId: string) =>
      run(`sync:${sourceId}`, async () => {
        const res = await apiFetch<CalendarSourceSyncResponse>(
          `${SOURCES_API}/${encodeURIComponent(sourceId)}/sync`,
          { method: "POST", timeoutMs: SYNC_TIMEOUT_MS },
        );
        return res;
      }),
    [run],
  );

  const deleteBookingType = useCallback(
    (slug: string, successMessage: string) =>
      run("booking-delete", async () => {
        await apiFetch<{ status?: string; deleted_slug: string }>(
          `${BOOKING_TYPES_API}/${encodeURIComponent(slug)}`,
          { method: "DELETE", timeoutMs: CALENDAR_TIMEOUT_MS },
        );
        setNotice(successMessage);
        return slug;
      }),
    [run, setNotice],
  );

  const saveBookingType = useCallback(
    (payload: CalendarBookingTypePayload, successMessage: string) =>
      run("booking-save", async () => {
        const res = await apiFetch<CalendarBookingTypeResponse>(BOOKING_TYPES_API, {
          method: "POST",
          body: payload,
          timeoutMs: CALENDAR_TIMEOUT_MS,
        });
        setNotice(successMessage);
        return res.type;
      }),
    [run, setNotice],
  );

  const importIcs = useCallback(
    (icsText: string, successMessage: (count: number) => string) =>
      run("import-ics", async () => {
        const res = await apiFetch<CalendarIcsImportResponse>(IMPORT_ICS_API, {
          method: "POST",
          body: { ics_text: icsText },
          timeoutMs: ICS_IMPORT_TIMEOUT_MS,
        });
        setNotice(successMessage(res.imported ?? 0));
        return res;
      }),
    [run, setNotice],
  );

  /**
   * Laedt den ICS-Export als Blob und reicht ihn an einen Anchor weiter.
   * `GET /export.ics` liefert `text/calendar`, kein JSON — deshalb
   * `apiFetchBlob` statt `apiFetch<T>`.
   */
  const exportIcs = useCallback(
    (fileName: string, successMessage: string) =>
      run("export-ics", async () => {
        const blob = await apiFetchBlob(EXPORT_ICS_API, { timeoutMs: ICS_IMPORT_TIMEOUT_MS });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        setNotice(successMessage);
        return true;
      }),
    [run, setNotice],
  );

  return {
    createEvent,
    updateEvent,
    deleteEvent,
    draftInvites,
    saveSource,
    deleteSource,
    syncSource,
    saveBookingType,
    deleteBookingType,
    importIcs,
    exportIcs,
  };
}

export type CalendarActions = ReturnType<typeof useCalendarActions>;
