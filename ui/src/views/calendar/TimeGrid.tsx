/** Tag und Woche als Zeitraster. Eigene Termine lassen sich mit der Maus verschieben. */

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { CalendarEvent } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { cn } from "@/lib/cn";
import { cleanEventTitle, eventTime, isSameDay, isWeekend, originOf, toIsoDate } from "./format";
import { clock, placeEvents, SNAP, spanOf } from "./layout";
import { colorForEvent, WEEKDAYS } from "./shared";

const HOUR = 56;
const GUTTER = 56;

export interface GridProps {
  eventsByDay: Map<string, CalendarEvent[]>;
  onOpen: (event: CalendarEvent) => void;
  onCreate: (day: string, time?: string) => void;
  /** `start` in Minuten, `null` behält die Uhrzeit. */
  onMove: (event: CalendarEvent, day: string, start: number | null) => void;
}

export const canMove = (event: CalendarEvent) => event.source === "custom";

export function eventTint(event: CalendarEvent) {
  const color = colorForEvent(event);
  return { borderLeftColor: color, backgroundColor: `color-mix(in srgb, ${color} 13%, var(--ds-bg-surface))` };
}

interface Drag {
  event: CalendarEvent;
  day: string;
  start: number;
  moved: boolean;
}

export function TimeGrid({ days, eventsByDay, onOpen, onCreate, onMove }: GridProps & { days: Date[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const grab = useRef({ x: 0, y: 0, offset: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    // Uhrzeit nur bei sichtbarem Tab nachführen; beim Zurückkehren sofort aktualisieren.
    const stop = startVisiblePolling(() => setNow(new Date()), 60_000);
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR - 8;
    return stop;
  }, []);

  const columns = `${GUTTER}px repeat(${days.length}, minmax(0, 1fr))`;
  const locate = (e: PointerEvent) => {
    const box = body.current?.getBoundingClientRect();
    if (!box) return null;
    const index = Math.floor(((e.clientX - box.left - GUTTER) / (box.width - GUTTER)) * days.length);
    const day = days[Math.max(0, Math.min(days.length - 1, index))];
    const minute = Math.round((((e.clientY - box.top) / HOUR) * 60 - grab.current.offset) / SNAP) * SNAP;
    return day ? { day: toIsoDate(day), start: Math.max(0, Math.min(1440 - SNAP, minute)) } : null;
  };
  const allDay = days.map((d) => (eventsByDay.get(toIsoDate(d)) ?? []).filter((ev) => !spanOf(ev)));

  return (
    <div ref={scroller} className="h-full min-h-[420px] overflow-auto rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
      <div className={days.length > 1 ? "min-w-[720px]" : undefined}>
        <div className="sticky top-0 z-20 border-b border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
          <div className="grid" style={{ gridTemplateColumns: columns }}>
            <span />
            {days.map((d) => (
              <div key={toIsoDate(d)} className={cn("py-2.5 text-center text-[13px]", isSameDay(d, now) ? "font-semibold text-red-600" : isWeekend(d) ? "text-[var(--ds-text-muted)]" : "text-[var(--ds-text-primary)]")}>
                {WEEKDAYS[(d.getDay() + 6) % 7]} {d.getDate()}
              </div>
            ))}
          </div>
          {allDay.some((list) => list.length) ? (
            <div className="grid border-t border-[var(--ds-border)]" style={{ gridTemplateColumns: columns }}>
              <span className="px-1.5 py-1.5 text-right text-[10.5px] leading-tight text-[var(--ds-text-muted)]">ganzer Tag</span>
              {allDay.map((list, i) => (
                <div key={toIsoDate(days[i] ?? now)} className="max-h-[76px] min-w-0 space-y-0.5 overflow-y-auto p-1">
                  {list.map((ev) => (
                    <EventLine key={ev.id} event={ev} onOpen={onOpen} />
                  ))}
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div ref={body} className="relative grid" style={{ gridTemplateColumns: columns, height: 24 * HOUR }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => (
              <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-[var(--ds-text-muted)]" style={{ top: (i + 1) * HOUR }}>
                {i + 1}:00
              </span>
            ))}
          </div>
          {days.map((d) => {
            const iso = toIsoDate(d);
            return (
              <div
                key={iso}
                className="relative cursor-pointer border-l border-[var(--ds-border)]"
                style={{ backgroundImage: "linear-gradient(to bottom, transparent calc(100% - 1px), var(--ds-border) 0)", backgroundSize: `100% ${HOUR}px` }}
                title="Klicken legt einen Termin an"
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const minute = ((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 60;
                  onCreate(iso, clock(Math.max(0, Math.floor(minute / 30) * 30)));
                }}
              >
                {placeEvents(eventsByDay.get(iso) ?? []).map(({ event, start, end, lane, lanes }) => {
                  const height = Math.max(20, ((end - start) / 60) * HOUR - 2);
                  const sub = [height > 52 ? "" : eventTime(event), originOf(event) || event.location].filter(Boolean).join(", ");
                  return (
                    <button
                      key={event.id}
                      type="button"
                      title={`${cleanEventTitle(event)}, ${clock(start)} bis ${clock(end)}`}
                      className={cn(
                        "absolute overflow-hidden rounded-[7px] border-l-[3px] px-2 py-1 text-left text-[12px] leading-tight text-[var(--ds-text-primary)] hover:brightness-95",
                        canMove(event) ? "cursor-grab touch-none" : "cursor-pointer",
                        drag?.moved && drag.event.id === event.id && "opacity-40",
                      )}
                      style={{ ...eventTint(event), top: (start / 60) * HOUR + 1, height, left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)` }}
                      onPointerDown={(e) => {
                        if (!canMove(event) || e.button !== 0) return;
                        const box = e.currentTarget.getBoundingClientRect();
                        grab.current = { x: e.clientX, y: e.clientY, offset: ((e.clientY - box.top) / HOUR) * 60 };
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setDrag({ event, day: iso, start, moved: false });
                      }}
                      onPointerMove={(e) => {
                        if (!drag || drag.event.id !== event.id) return;
                        if (!drag.moved && Math.hypot(e.clientX - grab.current.x, e.clientY - grab.current.y) < 5) return;
                        const spot = locate(e);
                        if (spot) setDrag({ ...drag, ...spot, moved: true });
                      }}
                      onPointerUp={() => {
                        const done = drag;
                        setDrag(null);
                        if (done?.moved && (done.day !== iso || done.start !== start)) onMove(event, done.day, done.start);
                        else if (!done?.moved) onOpen(event);
                      }}
                      onPointerCancel={() => setDrag(null)}
                      onClick={(e) => {
                        // Maus und Finger laufen bei eigenen Terminen über das Loslassen, die Tastatur hierüber.
                        if (!canMove(event) || e.detail === 0) onOpen(event);
                      }}
                    >
                      <span className="block truncate font-semibold">{cleanEventTitle(event)}</span>
                      {height > 32 && sub ? <span className="block truncate opacity-80">{sub}</span> : null}
                    </button>
                  );
                })}
                {drag?.moved && drag.day === iso ? <Ghost drag={drag} /> : null}
                {isSameDay(d, now) ? <span className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-600" style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR }} /> : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Ghost({ drag }: { drag: Drag }) {
  const span = spanOf(drag.event);
  const length = span ? span.end - span.start : 60;
  return (
    <span
      className="pointer-events-none absolute inset-x-1 z-20 overflow-hidden rounded-[7px] border-l-[3px] px-2 py-1 text-[12px] font-semibold shadow-md"
      style={{ ...eventTint(drag.event), top: (drag.start / 60) * HOUR + 1, height: Math.max(20, (length / 60) * HOUR - 2) }}
    >
      {clock(drag.start)} bis {clock(Math.min(1439, drag.start + length))}
    </span>
  );
}

/** Einzeiler für ganztägige Termine und die Monatsansicht. */
export function EventLine({ event, onOpen, draggable }: { event: CalendarEvent; onOpen: (event: CalendarEvent) => void; draggable?: boolean }) {
  const time = eventTime(event);
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", event.id)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(event);
      }}
      title={cleanEventTitle(event)}
      style={eventTint(event)}
      className="block w-full cursor-pointer truncate rounded-[5px] border-l-[3px] px-1.5 py-0.5 text-left text-[11.5px] text-[var(--ds-text-primary)] hover:brightness-95"
    >
      {time ? <span className="mr-1 opacity-70">{time}</span> : null}
      {cleanEventTitle(event)}
    </button>
  );
}
