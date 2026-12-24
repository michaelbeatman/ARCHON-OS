/**
 * Monatsraster und Listenansicht des Kalenders.
 *
 * Das Raster zeigt 6 Wochen mit den Randtagen des Vor-/Folgemonats. Die
 * Zellfarbe der Terminmarker kommt aus `colorForEvent` (Legacy-Parität);
 * gesetzt wird sie ueber eine CSS-Variable, nicht via `style={{}}`.
 */

import { useEffect, useRef } from "react";
import { CalendarDays } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { eventTime, formatShortDay, groupByDay, monthGridDays, toIsoDate } from "./format";
import { colorForEvent, WEEKDAY_FALLBACKS, WEEKDAY_KEYS } from "./shared";
import type { CalendarEvent } from "@/lib/api";

/** Marker mit Terminfarbe; die Farbe fliesst als CSS-Variable in den Punkt. */
function EventDot({ event }: { event: CalendarEvent }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (node) node.style.setProperty("--event-color", colorForEvent(event));
  }, [event]);
  return <span ref={ref} className="cal-event-dot" aria-hidden="true" />;
}

export interface MonthGridProps {
  cursor: Date;
  eventsByDay: Map<string, CalendarEvent[]>;
  selectedDay: string;
  onSelectDay: (iso: string) => void;
}

export function MonthGrid({ cursor, eventsByDay, selectedDay, onSelectDay }: MonthGridProps) {
  const { t } = useI18n();
  const days = monthGridDays(cursor);
  const today = toIsoDate(new Date());
  const month = cursor.getMonth();

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] overflow-hidden">
      <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]">
        {WEEKDAY_KEYS.map((key, index) => (
          <div
            key={key}
            className="px-2 py-1.5 text-xs font-mono font-sans! uppercase tracking-wide text-[var(--text-muted)] text-center"
          >
            {t(`view.calendar.wd_${key}`, WEEKDAY_FALLBACKS[index])}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {days.map((day) => {
          const iso = toIsoDate(day);
          const items = eventsByDay.get(iso) ?? [];
          const inMonth = day.getMonth() === month;
          const isToday = iso === today;
          const isSelected = iso === selectedDay;
          const weekend = day.getDay() === 0 || day.getDay() === 6;
          const shown = items.slice(0, 3);
          const overflow = items.length - shown.length;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDay(iso)}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "min-h-[5.5rem] p-1.5 text-left border-b border-r border-[var(--border-subtle)] transition-colors cursor-pointer align-top",
                "hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-inset",
                !inMonth && "opacity-45",
                weekend && "bg-[var(--surface-muted)]",
                isSelected && "ring-2 ring-inset ring-[var(--accent-primary)]",
              )}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span
                  className={cn(
                    "inline-flex items-center justify-center w-5 h-5 rounded-[var(--radius-full)] text-xs font-mono font-sans!",
                    isToday
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold"
                      : "text-[var(--text-secondary)]",
                  )}
                >
                  {day.getDate()}
                </span>
                {items.length > 0 && (
                  <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{items.length}</span>
                )}
              </div>

              <div className="space-y-0.5">
                {shown.map((event, index) => (
                  <div
                    key={`${event.id ?? "ev"}-${index}`}
                    className="flex items-center gap-1 min-w-0 rounded-[var(--radius-xs)] px-1 py-0.5 bg-[var(--surface-elevated)]"
                  >
                    <EventDot event={event} />
                    <span className="text-xs text-[var(--text-secondary)] truncate">
                      {event.all_day ? "" : `${eventTime(event)} `}
                      {event.title ?? ""}
                    </span>
                  </div>
                ))}
                {overflow > 0 && (
                  <div className="text-xs font-mono font-sans! text-[var(--text-muted)] pl-1">
                    {t("view.calendar.more_items", "+{count} weitere", { count: overflow })}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface EventListViewProps {
  events: CalendarEvent[];
  onSelectEvent: (event: CalendarEvent) => void;
}

/** Agenda-Ansicht: nach Tag gruppiert, Ganztagstermine zuerst. */
export function EventListView({ events, onSelectEvent }: EventListViewProps) {
  const { t, lang } = useI18n();
  const locale = lang === "de" ? "de-DE" : lang;
  const byDay = groupByDay(events);
  const days = [...byDay.keys()].sort((a, b) => a.localeCompare(b));

  if (days.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="w-8 h-8" />}
        title={t("ui.operations_calendar.empty_list", "Keine Einträge für diesen Filter.")}
        description={t(
          "view.calendar.empty_list_hint",
          "Ändere den Zeitraum, die Suche oder die aktiven Ebenen.",
        )}
      />
    );
  }

  return (
    <div className="space-y-3">
      {days.map((iso) => {
        const items = byDay.get(iso) ?? [];
        return (
          <div
            key={iso}
            className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[var(--surface-muted)] border-b border-[var(--border-subtle)]">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {formatShortDay(iso, locale)}
              </span>
              <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{iso}</span>
            </div>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {items.map((event, index) => (
                <li key={`${event.id ?? "ev"}-${index}`}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(event)}
                    className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-[var(--surface-muted)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-inset"
                  >
                    <EventDot event={event} />
                    <span className="w-24 shrink-0 text-xs font-mono font-sans! text-[var(--text-muted)]">
                      {event.all_day
                        ? t("view.calendar.all_day", "Ganztägig")
                        : eventTime(event) || "—"}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-xs font-medium text-[var(--text-primary)] truncate">
                        {event.title ?? ""}
                      </span>
                      {(event.location || event.resource) && (
                        <span className="block text-xs text-[var(--text-muted)] truncate">
                          {[event.location, event.resource].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </span>
                    {event.category && (
                      <Badge tone="neutral" className="shrink-0">
                        {event.category}
                      </Badge>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Tagesdetail-Panel: listet alle Termine eines Tages mit Volltext. */
export interface DayDetailProps {
  day: string;
  events: CalendarEvent[];
  onSelectEvent: (event: CalendarEvent) => void;
  onCreate: () => void;
}

export function DayDetail({ day, events, onSelectEvent, onCreate }: DayDetailProps) {
  const { t, lang } = useI18n();
  const locale = lang === "de" ? "de-DE" : lang;
  const sorted = [...events].sort((a, b) => {
    if (!!a.all_day !== !!b.all_day) return a.all_day ? -1 : 1;
    return eventTime(a).localeCompare(eventTime(b));
  });

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
            {formatShortDay(day, locale)}
          </div>
          <div className="text-xs font-mono font-sans! text-[var(--text-muted)]">{day}</div>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="shrink-0 text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
        >
          {t("view.calendar.new_on_day", "+ Termin an diesem Tag")}
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="px-3 py-4 text-xs text-[var(--text-muted)]">
          {t("view.calendar.day_empty", "Keine Termine an diesem Tag.")}
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)] max-h-[22rem] overflow-auto">
          {sorted.map((event, index) => (
            <li key={`${event.id ?? "ev"}-${index}`}>
              <button
                type="button"
                onClick={() => onSelectEvent(event)}
                className="w-full px-3 py-2 text-left hover:bg-[var(--surface-muted)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-inset"
              >
                <div className="flex items-baseline gap-2">
                  <EventDot event={event} />
                  <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
                    {event.all_day ? t("view.calendar.all_day", "Ganztägig") : eventTime(event) || "—"}
                  </span>
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {event.title ?? ""}
                  </span>
                </div>
                {event.notes && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)] whitespace-pre-wrap select-text line-clamp-3">
                    {event.notes}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
