/** Kalender: eigene Termine, Fristen, geplante Abläufe und verbundene Kalender in einer Ansicht. */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Layers, Plus, Search, X } from "lucide-react";
import { Button, Hint, Input, Skeleton, Tabs } from "@/components/ui";
import type { CalendarEvent, CalendarFocusSlot } from "@/lib/api";
import { BookingPane } from "./BookingPane";
import { errorText } from "./errors";
import { EventModal } from "./EventModal";
import { dayLabel, headline, rangeSummary, timeGridDays, toIsoDate } from "./format";
import { movedTo } from "./layout";
import { EventList, MonthGrid, YearGrid } from "./Overviews";
import { endAfter, type EventFormValues } from "./payloads";
import { CALENDAR_LAYERS, colorForEvent, LAYER_LABELS, STATES, type CalendarMode, type CalendarTab } from "./shared";
import { FreeTime, NextUp, QuickAdd, RoomsBox } from "./SideBoxes";
import { SourcesPane } from "./SourcesPane";
import { TimeGrid } from "./TimeGrid";
import { useCalendar, type CalendarController } from "./useCalendar";

const MODES: ReadonlyArray<{ id: CalendarMode; label: string }> = [
  { id: "day", label: "Tag" },
  { id: "week", label: "Woche" },
  { id: "month", label: "Monat" },
  { id: "year", label: "Jahr" },
  { id: "list", label: "Liste" },
];

type Open = { event: CalendarEvent | null; preset: Partial<EventFormValues> };

export default function CalendarView({ onSummary }: { onSummary?: (text: string) => void }) {
  const state = useCalendar();
  const { cursor, mode, data, busy, actions, eventsByDay } = state;
  const [tab, setTab] = useState<CalendarTab>("calendar");
  const [open, setOpen] = useState<Open | null>(null);

  const summary = tab === "calendar" ? rangeSummary(cursor, mode) : tab === "sources" ? "Google, Microsoft und andere Kalender" : "Hier buchen andere Termine";
  useEffect(() => onSummary?.(summary), [onSummary, summary]);

  const create = (day: string, time = "09:00", extra: Partial<EventFormValues> = {}) => {
    const start = `${day}T${time}`;
    state.clearError();
    setOpen({ event: null, preset: { start, end: endAfter(start, 60), ...extra } });
  };
  const show = (event: CalendarEvent) => {
    state.clearError();
    setOpen({ event, preset: {} });
  };
  const closeWhenDone = (task: Promise<unknown>) => void task.then((done) => done && setOpen(null));
  const move = (event: CalendarEvent, day: string, start: number | null) =>
    void actions.updateEvent({
      eventId: event.parent_id ?? event.id,
      // Bei Serien wandert nur dieser eine Tag.
      payload: { ...movedTo(event, day, start), allow_conflict: true, ...(event.occurrence_date ? { occurrence_date: event.occurrence_date } : {}) },
      successMessage: `Verschoben auf ${dayLabel(day)}`,
    });
  const take = (slot: CalendarFocusSlot) =>
    void actions.createEvent({ payload: { title: "Fokuszeit", start: slot.start, end: slot.end, category: "focus" }, successMessage: `Fokuszeit eingetragen: ${dayLabel(slot.start.slice(0, 10))}, ${slot.start.slice(11, 16)}` });

  const head = (
    <Tabs
      aria-label="Kalender"
      items={[
        { id: "calendar", label: "Kalender" },
        { id: "sources", label: "Verbundene Kalender", badge: data.sources.length || undefined },
        { id: "booking", label: "Buchungsseiten", badge: data.bookingTypes.length || undefined },
      ]}
      value={tab}
      onChange={(next: CalendarTab) => {
        state.clearError();
        setTab(next);
      }}
    />
  );
  const grid = { eventsByDay, onOpen: show, onCreate: create, onMove: move };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      {state.error && !open ? (
        <Hint tone="bad">
          <Closable onClose={state.clearError}>{errorText(state.error)}</Closable>
        </Hint>
      ) : null}
      {state.notice ? (
        <Hint tone="ok" icon={<CircleCheck />}>
          <Closable onClose={() => state.setNotice(null)}>{state.notice}</Closable>
        </Hint>
      ) : null}
      <div className="min-h-0 flex-1">
        {tab === "sources" ? <SourcesPane head={head} state={state} /> : null}
        {tab === "booking" ? <BookingPane head={head} state={state} /> : null}
        {tab === "calendar" ? (
          <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {head}
              <span className="ml-auto flex items-center gap-2">
                <span className="w-[200px]">
                  <Input leadingIcon={<Search className="h-4 w-4" />} value={state.query} onChange={(e) => state.setQuery(e.target.value)} placeholder="Termine suchen" aria-label="Termine suchen" />
                </span>
                <Button variant="primary" onClick={() => create(mode === "day" ? toIsoDate(cursor) : toIsoDate(new Date()))}>
                  <Plus className="h-4 w-4" />
                  Neuer Termin
                </Button>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button aria-label="Zurück" onClick={() => state.step(-1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button onClick={state.goToday}>Heute</Button>
              <Button aria-label="Weiter" onClick={() => state.step(1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <h2 className="ml-1 text-[15px] font-semibold">{headline(cursor, mode)}</h2>
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <Tabs aria-label="Ansicht" items={MODES} value={mode} onChange={state.setMode} />
                <LayerMenu state={state} />
              </span>
            </div>
            <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
              <div className="min-h-0 min-w-0">
                {state.loading && data.events.length === 0 ? (
                  <Skeleton className="h-full min-h-72 w-full" />
                ) : mode === "month" ? (
                  <MonthGrid cursor={cursor} onDay={(day) => state.goToDate(day, "day")} {...grid} />
                ) : mode === "year" ? (
                  <YearGrid
                    cursor={cursor}
                    eventsByDay={eventsByDay}
                    onDay={(day) => state.goToDate(day, "day")}
                    onMonth={(month) => state.goToDate(toIsoDate(month), "month")}
                  />
                ) : mode === "list" ? (
                  <EventList eventsByDay={eventsByDay} searching={Boolean(state.query.trim())} onOpen={show} />
                ) : (
                  <TimeGrid key={mode} days={timeGridDays(cursor, mode)} {...grid} />
                )}
              </div>
              <aside className="min-h-0 space-y-3 lg:overflow-y-auto">
                <QuickAdd busy={busy !== null} onCreate={(payload) => actions.createEvent({ payload, successMessage: `Eingetragen: ${payload.title}` })} />
                {mode === "day" ? <RoomsBox day={toIsoDate(cursor)} version={data} onCreate={(resource) => create(toIsoDate(cursor), "09:00", { resource })} /> : null}
                <FreeTime slots={data.focusSlots} duration={state.focusDuration} days={state.focusDays} busy={busy !== null} onDuration={state.setFocusDuration} onDays={state.setFocusDays} onTake={take} />
                <NextUp version={data} onOpen={show} />
              </aside>
            </div>
          </div>
        ) : null}
      </div>
      {open ? (
        <EventModal
          event={open.event}
          preset={open.preset}
          busy={busy !== null}
          error={state.error}
          onClose={() => setOpen(null)}
          onCreate={(payload) => closeWhenDone(actions.createEvent({ payload, successMessage: `Eingetragen: ${payload.title}` }))}
          onUpdate={(eventId, payload) => closeWhenDone(actions.updateEvent({ eventId, payload, successMessage: "Termin gespeichert." }))}
          onDelete={(eventId, occurrenceDate) => closeWhenDone(actions.deleteEvent({ eventId, occurrenceDate, successMessage: "Termin gelöscht." }))}
          onInvite={(eventId) => closeWhenDone(actions.draftInvites(eventId))}
        />
      ) : null}
    </div>
  );
}

function Closable({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <span className="flex items-center gap-3">
      <span className="min-w-0 flex-1">{children}</span>
      <button type="button" aria-label="Meldung schließen" onClick={onClose} className="cursor-pointer">
        <X className="h-4 w-4" />
      </button>
    </span>
  );
}

/** Welche Arten von Einträgen zu sehen sind, dazu das Bundesland für Feiertage. */
function LayerMenu({ state }: { state: CalendarController }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const hasErp = useMemo(() => state.data.events.some((ev) => ev.source === "erp"), [state.data.events]);
  const layers = CALENDAR_LAYERS.filter((layer) => layer !== "erp" || hasErp);
  const shown = layers.filter((layer) => state.layers[layer]).length;
  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Button aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Layers className="h-4 w-4" />
        Ebenen {shown === layers.length ? shown : `${shown} von ${layers.length}`}
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 w-[260px] rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2 shadow-lg">
          {layers.map((layer) => (
            <label key={layer} className="flex cursor-pointer items-center gap-2.5 rounded-[8px] px-2 py-1.5 text-[13px] hover:bg-[var(--ds-bg-subtle)]">
              <input type="checkbox" checked={state.layers[layer]} onChange={() => state.toggleLayer(layer)} className="h-4 w-4 accent-[var(--ds-text-primary)]" />
              <span className="h-2 w-2 rounded-full" style={{ background: colorForEvent(layer === "focus" ? { source: "custom", category: "focus" } : { source: layer }) }} />
              {LAYER_LABELS[layer]}
            </label>
          ))}
          <label className="mt-1 block border-t border-[var(--ds-border)] px-2 pt-2 pb-1 text-xs text-[var(--ds-text-muted)]">
            Feiertage und Ferien für
            <select value={state.region} onChange={(e) => state.setRegion(e.target.value)} className="mt-1 h-8 w-full cursor-pointer rounded-[8px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 text-[13px] text-[var(--ds-text-primary)]">
              {STATES.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </div>
  );
}
