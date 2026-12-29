/**
 * Gemeinsame Konstanten, Datums-Helfer und Payload-Builder des
 * Operations-Kalenders.
 *
 * Vertragsquelle: `backend/calendar_models.py` (Request-Schemas, alle mit
 * `extra="ignore"` — geratene Felder werden serverseitig stillschweigend
 * verworfen, daher hier ausschliesslich die dort deklarierten Namen) und
 * `archon/routers/operations_calendar.py` (Prefix `/api/v1/calendar`).
 */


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
export type CalendarMode = "day" | "week" | "month" | "year" | "list";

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
  custom: "#2f7fd8",
  focus: "#8a8f98",
  kanban: "#f59e0b",
  workflow: "#7c5ce0",
  n8n: "#7c5ce0",
  erp: "#f43f5e",
  external: "#0ea5e9",
  holiday: "#17a34a",
};

/** `layerForEvent` aus dem Legacy-Kalender. */
export function layerForEvent(event: { source?: string; category?: string }): string {
  if (event.source === "custom" && event.category === "focus") return "focus";
  if (event.source === "school_holiday") return "holiday";
  return event.source || "custom";
}

/** `colorForEvent` aus dem Legacy-Kalender: explizite Farbe gewinnt. */
export function colorForEvent(event: { color?: string; source?: string; category?: string }): string {
  if (event.color) return event.color;
  return LAYER_COLORS[layerForEvent(event)] ?? "#2f7fd8";
}

export const LAYER_LABELS: Record<CalendarLayer, string> = {
  custom: "Eigene Termine",
  focus: "Fokuszeit",
  kanban: "Fristen aus dem Kanban",
  workflow: "Geplante Workflows",
  n8n: "n8n-Abläufe",
  erp: "ERP-Fälligkeiten",
  external: "Verbundene Kalender",
  holiday: "Feiertage und Ferien",
};

/* --------------------------------------------------------------------------
 * Kategorien & Wiederholung (Optionen wie im Legacy-Editor)
 * ------------------------------------------------------------------------ */

export const CATEGORY_OPTIONS = [
  { id: "appointment", label: "Termin" },
  { id: "focus", label: "Fokuszeit" },
  { id: "deadline", label: "Frist" },
  { id: "birthday", label: "Geburtstag" },
];

export const RECURRENCE_OPTIONS = [
  { id: "none", label: "Einmalig" },
  { id: "daily", label: "Täglich" },
  { id: "weekly", label: "Wöchentlich" },
  { id: "monthly", label: "Monatlich" },
];

export const REMINDER_OPTIONS = [
  { id: "0", label: "Keine" },
  { id: "5", label: "5 Min vorher" },
  { id: "15", label: "15 Min vorher" },
  { id: "30", label: "30 Min vorher" },
  { id: "60", label: "1 Stunde vorher" },
  { id: "1440", label: "1 Tag vorher" },
];

/** Wochentags-Kürzel, Montag zuerst. */
export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;

/** Bundesländer für Feiertage und Ferien. */
export const STATES = [
  ["BW", "Baden-Württemberg"], ["BY", "Bayern"], ["BE", "Berlin"], ["BB", "Brandenburg"], ["HB", "Bremen"], ["HH", "Hamburg"],
  ["HE", "Hessen"], ["MV", "Mecklenburg-Vorpommern"], ["NI", "Niedersachsen"], ["NW", "Nordrhein-Westfalen"], ["RP", "Rheinland-Pfalz"],
  ["SL", "Saarland"], ["SN", "Sachsen"], ["ST", "Sachsen-Anhalt"], ["SH", "Schleswig-Holstein"], ["TH", "Thüringen"],
] as const;
