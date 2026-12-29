/** Monat, Jahr und Liste. */

import { useMemo } from "react";
import { CalendarDays } from "lucide-react";
import { EmptyState, Pane } from "@/components/ui";
import type { CalendarEvent } from "@/lib/api";
import { cn } from "@/lib/cn";
import { cleanEventTitle, isSameDay, isWeekend, monthGridDays, originOf, parseIsoDate, timeRange, toIsoDate } from "./format";
import { colorForEvent, WEEKDAYS } from "./shared";
import { canMove, EventLine, type GridProps } from "./TimeGrid";

export function MonthGrid({ cursor, eventsByDay, onOpen, onCreate, onMove, onDay }: GridProps & { cursor: Date; onDay: (day: string) => void }) {
  const today = new Date();
  const drop = (id: string, day: string) => {
    for (const [from, list] of eventsByDay) {
      const event = list.find((ev) => ev.id === id);
      if (event && from !== day) onMove(event, day, null);
    }
  };
  return (
    <div className="flex h-full min-h-[480px] flex-col overflow-hidden rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
      <div className="grid grid-cols-7 border-b border-[var(--ds-border)]">
        {WEEKDAYS.map((name, i) => (
          <span key={name} className={cn("py-2 text-center text-[12.5px]", i > 4 && "text-[var(--ds-text-muted)]")}>
            {name}
          </span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {monthGridDays(cursor).map((d) => {
          const iso = toIsoDate(d);
          const list = eventsByDay.get(iso) ?? [];
          const shown = list.length > 3 ? list.slice(0, 2) : list;
          return (
            <div
              key={iso}
              title="Klicken legt einen Termin an"
              onClick={() => onCreate(iso)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                drop(e.dataTransfer.getData("text/plain"), iso);
              }}
              className={cn("min-w-0 cursor-pointer space-y-0.5 overflow-hidden border-r border-b border-[var(--ds-border)] p-1 nth-[7n]:border-r-0", d.getMonth() !== cursor.getMonth() && "opacity-45")}
            >
              <button
                type="button"
                title="Tag öffnen"
                onClick={(e) => {
                  e.stopPropagation();
                  onDay(iso);
                }}
                className={cn("cursor-pointer rounded-[6px] px-1.5 text-[12px] hover:bg-[var(--ds-bg-subtle)]", isSameDay(d, today) ? "font-bold text-red-600" : isWeekend(d) ? "text-[var(--ds-text-muted)]" : "")}
              >
                {d.getDate()}
              </button>
              {shown.map((ev) => (
                <EventLine key={ev.id} event={ev} onOpen={onOpen} draggable={canMove(ev)} />
              ))}
              {list.length > shown.length ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDay(iso);
                  }}
                  className="cursor-pointer px-1.5 text-[11px] text-[var(--ds-text-muted)] hover:underline"
                >
                  {list.length - shown.length} weitere
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function YearGrid({ cursor, eventsByDay, onDay, onMonth }: { cursor: Date; eventsByDay: Map<string, CalendarEvent[]>; onDay: (day: string) => void; onMonth: (month: Date) => void }) {
  const today = new Date();
  return (
    <div className="grid h-full min-h-0 content-start gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, m) => {
        const month = new Date(cursor.getFullYear(), m, 1);
        return (
          <Pane key={m} className="p-3">
            <button type="button" onClick={() => onMonth(month)} className="mb-1.5 cursor-pointer text-[13px] font-semibold hover:underline">
              {month.toLocaleDateString("de-DE", { month: "long" })}
            </button>
            <div className="grid grid-cols-7 text-center text-[11px]">
              {WEEKDAYS.map((name) => (
                <span key={name} className="py-0.5 text-[var(--ds-text-muted)]">
                  {name}
                </span>
              ))}
              {monthGridDays(month).map((d) => {
                if (d.getMonth() !== m) return <span key={toIsoDate(d)} className="h-7" />;
                const iso = toIsoDate(d);
                const list = eventsByDay.get(iso) ?? [];
                const colors = [...new Set(list.map(colorForEvent))].slice(0, 3);
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => onDay(iso)}
                    title={list.map(cleanEventTitle).slice(0, 5).join(", ") || undefined}
                    className={cn("flex h-7 cursor-pointer flex-col items-center rounded-[6px] pt-0.5 hover:bg-[var(--ds-bg-subtle)]", isSameDay(d, today) && "font-bold text-red-600")}
                  >
                    {d.getDate()}
                    <span className="flex gap-0.5">
                      {colors.map((c) => (
                        <span key={c} className="h-1 w-1 rounded-full" style={{ background: c }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </Pane>
        );
      })}
    </div>
  );
}

export function EventList({ eventsByDay, searching, onOpen }: { eventsByDay: Map<string, CalendarEvent[]>; searching: boolean; onOpen: (event: CalendarEvent) => void }) {
  const days = useMemo(() => [...eventsByDay.entries()].sort(([a], [b]) => a.localeCompare(b)), [eventsByDay]);
  const today = toIsoDate(new Date());
  if (!days.length) {
    return (
      <Pane className="grid h-full place-items-center p-6">
        <EmptyState icon={<CalendarDays className="h-4 w-4" />} title={searching ? "Nichts gefunden" : "Keine Termine"} description={searching ? "In diesem Monat passt kein Termin zur Suche." : "In diesem Monat steht nichts an."} />
      </Pane>
    );
  }
  return (
    <Pane className="h-full min-h-0 overflow-y-auto px-4 py-1">
      {days.map(([day, list]) => (
        <section key={day} className="grid gap-x-4 border-b border-[var(--ds-border)] py-3 last:border-b-0 sm:grid-cols-[150px_minmax(0,1fr)]">
          <h3 className={cn("py-1 text-[13px] font-semibold", day === today && "text-red-600")}>
            {parseIsoDate(day).toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "long" })}
          </h3>
          <div className="min-w-0">
            {list.map((ev) => (
              <button key={ev.id} type="button" onClick={() => onOpen(ev)} className="flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-[8px] px-2 py-1 text-left text-[13px] hover:bg-[var(--ds-bg-subtle)]">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorForEvent(ev) }} />
                <span className="w-[104px] shrink-0 text-xs text-[var(--ds-text-muted)]">{timeRange(ev) || "ganzer Tag"}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{cleanEventTitle(ev)}</span>
                <span className="max-w-[180px] shrink-0 truncate text-xs text-[var(--ds-text-muted)]">{ev.location || originOf(ev)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Pane>
  );
}
