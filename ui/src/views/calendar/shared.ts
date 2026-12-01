/**
 * Gemeinsame Konstanten, Datums-Helfer und Payload-Builder des
 * Operations-Kalenders.
 *
 * Vertragsquelle: `backend/calendar_models.py` (Request-Schemas, alle mit
 * `extra="ignore"` — geratene Felder werden serverseitig stillschweigend
 * verworfen, daher hier ausschliesslich die dort deklarierten Namen) und
 * `archon/routers/operations_calendar.py` (Prefix `/api/v1/calendar`).
 */

export type TFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

/* --------------------------------------------------------------------------
 * Endpunkte (nur konsumieren, niemals aendern)
 * ------------------------------------------------------------------------ */

export const CALENDAR_API = "/api/v1/calendar";
export const EVENTS_API = `${CALENDAR_API}/events`;
export const QUICK_ADD_API = `${CALENDAR_API}/quick-add`;
export const FOCUS_SLOTS_API = `${CALENDAR_API}/focus-slots`;
export const SOURCES_API = `${CALENDAR_API}/sources`;
export const BOOKING_TYPES_API = `${CALENDAR_API}/booking-types`;
export const IMPORT_ICS_API = `${CALENDAR_API}/import-ics`;
export const EXPORT_ICS_API = `${CALENDAR_API}/export.ics`;

/** Sync eines externen Feeds kann einen Netzwerk-Timeout ausschoepfen. */
export const CALENDAR_TIMEOUT_MS = 30_000;
export const SYNC_TIMEOUT_MS = 60_000;
export const ICS_IMPORT_TIMEOUT_MS = 60_000;

/* --------------------------------------------------------------------------
 * Grenzen aus `backend/calendar_models.py` (nur zur Vorpruefung —
 * die verbindliche Pruefung bleibt serverseitig und antwortet mit 422).
 * ------------------------------------------------------------------------ */

export const DURATION_MIN_RANGE = { min: 15, max: 240 } as const;
export const BUFFER_RANGE = { min: 0, max: 60 } as const;
export const MAX_PER_DAY_RANGE = { min: 1, max: 24 } as const;
export const REMINDER_MIN_RANGE = { min: 0, max: 10080 } as const;
export const FOCUS_DURATION_RANGE = { min: 15, max: 240 } as const;
export const FOCUS_DAYS_RANGE = { min: 1, max: 14 } as const;
export const FOCUS_DURATION_DEFAULT = 90;
export const FOCUS_DAYS_DEFAULT = 5;

/* --------------------------------------------------------------------------
 * Ansichten & Untertabs
 * ------------------------------------------------------------------------ */

export type CalendarTab = "calendar" | "sources" | "booking";
export type CalendarMode = "month" | "list";

export const TAB_ORDER: readonly CalendarTab[] = ["calendar", "sources", "booking"] as const;

/**
 * Layer-Logik aus `static/js/operations_calendar.js` (`layerForEvent`):
 * eigene Fokusbloecke zaehlen als eigener Layer, sonst entscheidet `source`.
 */
export const CALENDAR_LAYERS = [
  "custom",
  "focus",
  "kanban",
  "workflow",
  "n8n",
  "erp",
  "external",
  "holiday",
] as const;

export type CalendarLayer = (typeof CALENDAR_LAYERS)[number];

export type LayerVisibility = Record<CalendarLayer, boolean>;

export const ALL_LAYERS_VISIBLE: LayerVisibility = {
  custom: true,
  focus: true,
  kanban: true,
  workflow: true,
  n8n: true,
  erp: true,
  external: true,
  holiday: true,
};

/**
 * Fallback-Farben je Layer — identisch zu `colorForEvent` im Legacy-JS.
 * Ein gesetztes `event.color` hat immer Vorrang.
 */
const LAYER_COLORS: Record<string, string> = {
  custom: "#6366f1",
  focus: "#10b981",
  kanban: "#f59e0b",
  workflow: "#a855f7",
  n8n: "#a855f7",
  erp: "#f43f5e",
  external: "#0ea5e9",
  holiday: "#64748b",
};

/** `layerForEvent` aus dem Legacy-Kalender. */
export function layerForEvent(event: { source?: string; category?: string }): string {
  if (event.source === "custom" && event.category === "focus") return "focus";
  return event.source || "custom";
}

/** `colorForEvent` aus dem Legacy-Kalender: explizite Farbe gewinnt. */
export function colorForEvent(event: { color?: string; source?: string; category?: string }): string {
  if (event.color) return event.color;
  return LAYER_COLORS[layerForEvent(event)] ?? LAYER_COLORS.custom ?? "#6366f1";
}

export const LAYER_LABEL_KEYS: Record<CalendarLayer, string> = {
  custom: "view.calendar.layer_custom",
  focus: "view.calendar.layer_focus",
  kanban: "view.calendar.layer_kanban",
  workflow: "view.calendar.layer_workflow",
  n8n: "view.calendar.layer_n8n",
  erp: "view.calendar.layer_erp",
  external: "view.calendar.layer_external",
  holiday: "view.calendar.layer_holiday",
};

export const LAYER_LABEL_FALLBACKS: Record<CalendarLayer, string> = {
  custom: "Eigene Termine",
  focus: "Fokuszeit",
  kanban: "Kanban",
  workflow: "Workflows",
  n8n: "n8n-Crons",
  erp: "ERP-Fälligkeiten",
  external: "Externe Quellen",
  holiday: "Feiertage",
};

/* --------------------------------------------------------------------------
 * Kategorien & Wiederholung (Optionen wie im Legacy-Editor)
 * ------------------------------------------------------------------------ */

export const CATEGORY_OPTIONS = [
  { value: "appointment", labelKey: "view.calendar.cat_appointment", fallback: "Termin / Meeting" },
  { value: "focus", labelKey: "view.calendar.cat_focus", fallback: "Deep-Work / Fokusblock" },
  { value: "deadline", labelKey: "view.calendar.cat_deadline", fallback: "Frist / Meilenstein" },
] as const;

export const RECURRENCE_OPTIONS = [
  { value: "none", labelKey: "view.calendar.rec_none", fallback: "Keine" },
  { value: "daily", labelKey: "view.calendar.rec_daily", fallback: "Täglich" },
  { value: "weekly", labelKey: "view.calendar.rec_weekly", fallback: "Wöchentlich" },
  { value: "monthly", labelKey: "view.calendar.rec_monthly", fallback: "Monatlich" },
] as const;

export const REMINDER_OPTIONS = [
  { value: 0, labelKey: "view.calendar.rem_off", fallback: "Aus" },
  { value: 5, labelKey: "view.calendar.rem_5", fallback: "5 Min vorher" },
  { value: 15, labelKey: "view.calendar.rem_15", fallback: "15 Min vorher" },
  { value: 30, labelKey: "view.calendar.rem_30", fallback: "30 Min vorher" },
  { value: 60, labelKey: "view.calendar.rem_60", fallback: "60 Min vorher" },
] as const;

export const SOURCE_PROVIDER_OPTIONS = [
  { value: "ics_feed", labelKey: "view.calendar.provider_ics", fallback: "ICS-Feed (URL)" },
  { value: "caldav", labelKey: "view.calendar.provider_caldav", fallback: "CalDAV" },
  { value: "google_oauth", labelKey: "view.calendar.provider_google", fallback: "Google (OAuth)" },
] as const;

/** Wochentags-Kuerzel, Montag zuerst — wie `DAYS_SHORT` im Legacy-Kalender. */
export const WEEKDAY_KEYS = ["mo", "tu", "we", "th", "fr", "sa", "su"] as const;
export const WEEKDAY_FALLBACKS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
