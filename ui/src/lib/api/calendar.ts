/**
 * Calendar (`/api/calendar`): events, quick-add, focus slots, external sources,
 * booking types and ICS import.
 */


/* ==========================================================================
 * Operations-Kalender (`/api/v1/calendar`, siehe backend/calendar_models.py)
 * ========================================================================== */

/** Ein Kalendertermin — `custom` (eigene), `kanban`/`erp`/`n8n` (abgeleitet), `external`. */
export interface CalendarEvent {
  id: string;
  /** Bei Serien: ID des Serien-Stammtermins. */
  parent_id?: string;
  title: string;
  date: string;
  time?: string;
  start?: string;
  end?: string;
  all_day?: boolean;
  category?: string;
  source?: string;
  source_id?: string;
  location?: string;
  meeting_url?: string;
  attendees?: string;
  resource?: string;
  reminder_min?: number;
  recurrence?: string;
  recurrence_days?: number[];
  recurrence_until?: string;
  color?: string;
  trigger_workflow_id?: string;
  notes?: string;
  company_id?: string;
  created_at?: string;
  /** Nur bei Serien-Expansion gesetzt (`_expand_recurring`). */
  occurrence_date?: string;
  /** Erster Tag der Serie. */
  series_start?: string;
  [key: string]: unknown;
}


/** Antwort von `GET /api/v1/calendar/events`. */
export interface CalendarEventsResponse {
  status?: string;
  count?: number;
  events: CalendarEvent[];
}


/** Antwort von `POST`/`PATCH /api/v1/calendar/events[/{id}]` und `/quick-add`. */
export interface CalendarEventResponse {
  status?: string;
  event: CalendarEvent;
}


/** Antwort von `DELETE /api/v1/calendar/events/{id}`. */
export interface CalendarEventDeleteResponse {
  status?: string;
  deleted_id: string;
}


/**
 * Body für `POST /api/v1/calendar/events` (`CalendarEventCreateRequest`).
 * `title` ist Pflicht; alle übrigen Felder sind optional und werden bei
 * Nichtangabe serverseitig gesetzt (`extra="ignore"` verwirft Unbekanntes).
 */
export interface CalendarEventCreatePayload {
  title: string;
  start?: string;
  end?: string;
  date?: string;
  time?: string;
  all_day?: boolean;
  category?: string;
  location?: string;
  meeting_url?: string;
  attendees?: string;
  resource?: string;
  allow_conflict?: boolean;
  reminder_min?: number;
  recurrence?: string;
  recurrence_days?: number[];
  recurrence_until?: string;
  color?: string;
  trigger_workflow_id?: string;
  notes?: string;
  company_id?: string;
}


/** Body für `PATCH /api/v1/calendar/events/{id}` (`CalendarEventUpdateRequest`). */
export interface CalendarEventUpdatePayload extends Partial<CalendarEventCreatePayload> {
  occurrence_date?: string;
  rsvp_status?: Record<string, unknown>;
}


/** Body für `POST /api/v1/calendar/quick-add` (`CalendarTextRequest`). */
export interface CalendarQuickAddPayload {
  text: string;
  /** Nur verstehen, nicht eintragen; die Antwort nennt Überschneidungen. */
  preview?: boolean;
}


/** Antwort von `/quick-add` mit `preview` und von `/check-conflict`. */
export interface CalendarConflictResponse {
  status?: string;
  event?: CalendarEventCreatePayload;
  conflicts?: CalendarEvent[];
}


/** Antwort von `GET /api/v1/calendar/free-busy`. */
export interface CalendarFreeBusyResponse {
  date: string;
  busy?: Record<string, Array<{ start: string; end: string; title?: string }>>;
  common_free_slots?: Array<{ start: string; end: string; label: string }>;
}


/** Antwort von `GET /api/v1/calendar/booking/{slug}`: das, was Gäste sehen. */
export interface CalendarPublicBookingResponse {
  slug: string;
  duration_min: number;
  slots?: Array<{ start: string; end: string; label?: string }>;
}


/** Ein Fokus-/Freihalte-Slot aus `GET /api/v1/calendar/focus-slots`. */
export interface CalendarFocusSlot {
  date: string;
  start: string;
  end: string;
  label: string;
}


/** Antwort von `GET /api/v1/calendar/focus-slots`. */
export interface CalendarFocusSlotsResponse {
  status?: string;
  slots: CalendarFocusSlot[];
}


/** Eine externe Kalenderquelle (`GET /api/v1/calendar/sources`; Secrets entfernt). */
export interface CalendarSource {
  id: string;
  name: string;
  provider?: string;
  url?: string;
  username?: string;
  expires_at?: string;
  two_way_sync?: boolean;
  color?: string;
  enabled?: boolean;
  last_sync?: string;
  event_count?: number;
  last_status?: string;
  [key: string]: unknown;
}


/** Antwort von `GET /api/v1/calendar/sources`. */
export interface CalendarSourcesResponse {
  status?: string;
  sources: CalendarSource[];
}


/** Antwort von `POST /api/v1/calendar/sources`. */
export interface CalendarSourceResponse {
  status?: string;
  source: CalendarSource;
}


/** Antwort von `DELETE /api/v1/calendar/sources/{id}`. */
export interface CalendarSourceDeleteResponse {
  status?: string;
  deleted_id: string;
}


/** Antwort von `POST /api/v1/calendar/sources/{id}/sync`. */
export interface CalendarSourceSyncResponse {
  status?: string;
  source_id?: string;
  /** `null`, wenn der Sync fehlschlug (siehe `status`/`error`). */
  imported?: number | null;
  status_detail?: string;
  error?: string;
  [key: string]: unknown;
}


/**
 * Body für `POST /api/v1/calendar/sources` (`CalendarSourceUpsertRequest`).
 * `name` und `url` sind Pflicht; ohne `id` vergibt der Server eine neue.
 */
export interface CalendarSourcePayload {
  name: string;
  url: string;
  id?: string;
  provider?: string;
  username?: string;
  password?: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: string;
  two_way_sync?: boolean;
  color?: string;
  enabled?: boolean;
}


/** Ein Buchungstyp (`GET /api/v1/calendar/booking-types`). */
export interface CalendarBookingType {
  slug: string;
  title: string;
  duration_min?: number;
  buffer_before_min?: number;
  buffer_after_min?: number;
  max_per_day?: number;
  brand_name?: string;
  brand_color?: string;
  welcome_text?: string;
  team_members?: string | string[];
  price_eur?: number;
  questions?: string | string[];
  [key: string]: unknown;
}


/** Antwort von `GET /api/v1/calendar/booking-types`. */
export interface CalendarBookingTypesResponse {
  status?: string;
  types: CalendarBookingType[];
}


/** Antwort von `POST /api/v1/calendar/booking-types`. */
export interface CalendarBookingTypeResponse {
  status?: string;
  type: CalendarBookingType;
}


/** Antwort von `DELETE /api/v1/calendar/booking-types/{slug}`. */
export interface CalendarBookingTypeDeleteResponse {
  status?: string;
  deleted_slug: string;
}


/**
 * Body für `POST /api/v1/calendar/booking-types` (`BookingTypeUpsertRequest`).
 * Grenzen werden serverseitig geprüft (422) — hier nur clientseitige Vorprüfung.
 */
export interface CalendarBookingTypePayload {
  slug: string;
  title?: string;
  duration_min?: number;
  buffer_before_min?: number;
  buffer_after_min?: number;
  max_per_day?: number;
  brand_name?: string;
  brand_color?: string;
  welcome_text?: string;
  team_members?: string | string[];
  price_eur?: number;
  questions?: string | string[];
}


/** Body für `POST /api/v1/calendar/import-ics` (`IcsTextRequest`). */
export interface CalendarIcsImportPayload {
  ics_text: string;
}


/** Antwort von `POST /api/v1/calendar/import-ics`. */
export interface CalendarIcsImportResponse {
  status?: string;
  imported: number;
  events: CalendarEvent[];
}
