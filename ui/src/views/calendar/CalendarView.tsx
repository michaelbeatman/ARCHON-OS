/**
 * Operations-Kalender.
 *
 * Drei Untertabs:
 *   Kalender      — Monats- und Listenansicht, Tagesdetails, Quick-Add,
 *                   Termin anlegen/bearbeiten/löschen, Fokus-Slots
 *   Quellen & ICS — externe Kalenderquellen, Sync, ICS-Import/-Export
 *   Booking-Typen — öffentlich buchbare Termintypen
 *
 * Backend: `archon/routers/operations_calendar.py` (Prefix `/api/v1/calendar`).
 * Reads sind für alle Rollen offen, Writes sind admin-gated und antworten
 * sonst mit 503 — das rendert `ErrorBanner` als Hinweis, nicht als Defekt.
 */

import { useCallback, useMemo, useState } from "react";
import { CalendarDays, CalendarClock, Link2, RefreshCw } from "lucide-react";
import { Badge, Button, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { CalendarEvent } from "@/lib/api";
import { CalendarSourcesPanel } from "./CalendarSourcesPanel";
import { BookingTypesPanel } from "./BookingTypesPanel";
import { CalendarToolbar } from "./CalendarToolbar";
import { DayDetail, EventListView, MonthGrid } from "./CalendarGrid";
import { EventModal } from "./EventModal";
import { Banner, ErrorBanner } from "./Feedback";
import { FocusSlotsPanel, QuickAddBar } from "./QuickAddBar";
import { useCalendar, todayIso } from "./useCalendar";
import { toIsoDate } from "./format";
import type { CalendarTab } from "./shared";

export default function CalendarView() {
  const { t } = useI18n();
  const controller = useCalendar();
  const [tab, setTab] = useState<CalendarTab>("calendar");
  const [selectedDay, setSelectedDay] = useState<string>(() => todayIso());
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalEvent, setModalEvent] = useState<CalendarEvent | null>(null);
  const [presetDate, setPresetDate] = useState<string>("");
  const [presetTime, setPresetTime] = useState<string>("09:00");

  const {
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
    actions,
    setMode,
    setQuery,
    setNotice,
    setFocusDuration,
    setFocusDays,
    toggleLayer,
    stepMonth,
    goToday,
    reload,
  } = controller;

  const openCreate = useCallback((dateIso?: string, time?: string) => {
    setModalEvent(null);
    setPresetDate(dateIso || selectedDay || todayIso());
    setPresetTime(time || "09:00");
    setModalOpen(true);
  }, [selectedDay]);

  const openEvent = useCallback((event: CalendarEvent) => {
    setModalEvent(event);
    setPresetDate(String(event.date || event.start || "").slice(0, 10));
    setPresetTime(String(event.time || "").slice(0, 5) || "09:00");
    setModalOpen(true);
  }, []);

  const closeModal = useCallback(() => setModalOpen(false), []);

  const handleSelectDay = useCallback((iso: string) => {
    setSelectedDay(iso);
    setModalEvent(null);
  }, []);

  const dayEvents = useMemo(() => eventsByDay.get(selectedDay) ?? [], [eventsByDay, selectedDay]);

  const tabs: ReadonlyArray<TabItem<CalendarTab>> = useMemo(
    () => [
      {
        id: "calendar",
        label: t("view.calendar.tab_calendar", "Kalender"),
        icon: <CalendarDays className="w-3.5 h-3.5" />,
        badge: visibleEvents.length,
      },
      {
        id: "sources",
        label: t("view.calendar.tab_sources", "Quellen & ICS"),
        icon: <Link2 className="w-3.5 h-3.5" />,
        badge: data.sources.length,
      },
      {
        id: "booking",
        label: t("view.calendar.tab_booking", "Booking-Typen"),
        icon: <CalendarClock className="w-3.5 h-3.5" />,
        badge: data.bookingTypes.length,
      },
    ],
    [t, visibleEvents.length, data.sources.length, data.bookingTypes.length],
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-[var(--text-primary)]">
            {t("view.calendar.title", "Operations-Kalender")}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {t(
              "view.calendar.subtitle",
              "Kanban-Fristen, ERP-Fälligkeiten, externe Feeds und eigene Termine in einer Ansicht.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone="info">
            {t("view.calendar.range", "{from} – {to}", {
              from: controller.rangeStart,
              to: controller.rangeEnd,
            })}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            onClick={reload}
            disabled={loading}
            title={t("common.refresh", "Aktualisieren")}
          >
            <RefreshCw className={loading ? "w-4 h-4 animate-spin" : "w-4 h-4"} />
          </Button>
        </div>
      </header>

      <Tabs items={tabs} value={tab} onChange={setTab} />

      {error && <ErrorBanner error={error} onDismiss={() => controller.setNotice(null)} />}
      {notice && <Banner tone="success" onDismiss={() => setNotice(null)}>{notice}</Banner>}

      {tab === "calendar" && (
        <div className="space-y-3">
          <CalendarToolbar
            cursor={cursor}
            mode={mode}
            query={query}
            layers={layers}
            eventCount={visibleEvents.length}
            focusDuration={focusDuration}
            focusDays={focusDays}
            loading={loading}
            busy={busy !== null}
            onModeChange={setMode}
            onQueryChange={setQuery}
            onToggleLayer={toggleLayer}
            onStepMonth={stepMonth}
            onToday={goToday}
            onReload={reload}
            onNewEvent={() => openCreate()}
            onFocusDurationChange={setFocusDuration}
            onFocusDaysChange={setFocusDays}
          />

          <QuickAddBar
            busy={busy !== null}
            onSubmit={(text) => {
              void actions.quickAdd(text, t("view.calendar.msg_quick_added", "Termin per Quick-Add angelegt."));
            }}
          />

          {loading && data.events.length === 0 ? (
            <Skeleton className="h-72 w-full" />
          ) : mode === "month" ? (
            <div className="grid gap-3 xl:grid-cols-[1fr_20rem]">
              <MonthGrid
                cursor={cursor}
                eventsByDay={eventsByDay}
                selectedDay={selectedDay}
                onSelectDay={handleSelectDay}
              />
              <div className="space-y-3">
                <DayDetail
                  day={selectedDay}
                  events={dayEvents}
                  onSelectEvent={openEvent}
                  onCreate={() => openCreate(selectedDay)}
                />
                <FocusSlotsPanel
                  slots={data.focusSlots}
                  duration={focusDuration}
                  days={focusDays}
                  onSelectSlot={(slot) => {
                    const day = slot.date || slot.start.slice(0, 10);
                    goToday();
                    setSelectedDay(day);
                    openCreate(day, slot.start.slice(11, 16) || "09:00");
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-3 xl:grid-cols-[1fr_20rem]">
              <EventListView events={visibleEvents} onSelectEvent={openEvent} />
              <div className="space-y-3">
                <DayDetail
                  day={selectedDay}
                  events={dayEvents}
                  onSelectEvent={openEvent}
                  onCreate={() => openCreate(selectedDay)}
                />
                <FocusSlotsPanel
                  slots={data.focusSlots}
                  duration={focusDuration}
                  days={focusDays}
                  onSelectSlot={(slot) => {
                    const day = slot.date || slot.start.slice(0, 10);
                    setSelectedDay(day);
                    openCreate(day, slot.start.slice(11, 16) || "09:00");
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "sources" && (
        <CalendarSourcesPanel
          sources={data.sources}
          busy={busy}
          onSave={(payload) => {
            void actions.saveSource(payload, t("view.calendar.msg_source_saved", "Quelle gespeichert."));
          }}
          onDelete={(sourceId) => {
            void actions.deleteSource(sourceId, t("view.calendar.msg_source_deleted", "Quelle entfernt."));
          }}
          onSync={(sourceId) => {
            void actions.syncSource(sourceId);
          }}
          onImportIcs={(icsText) => {
            void actions.importIcs(icsText, (count) =>
              t("view.calendar.msg_imported", "{count} Termine importiert.", { count }),
            );
          }}
          onExportIcs={() => {
            void actions.exportIcs(
              "archon-calendar.ics",
              t("view.calendar.msg_exported", "ICS-Datei heruntergeladen."),
            );
          }}
        />
      )}

      {tab === "booking" && (
        <BookingTypesPanel
          types={data.bookingTypes}
          busy={busy}
          onSave={(payload) => {
            void actions.saveBookingType(payload, t("view.calendar.msg_booking_saved", "Buchungstyp gespeichert."));
          }}
          onDelete={(slug) => {
            void actions.deleteBookingType(slug, t("view.calendar.msg_booking_deleted", "Buchungstyp gelöscht."));
          }}
        />
      )}

      <EventModal
        open={modalOpen}
        event={modalEvent}
        presetDate={presetDate || toIsoDate(new Date())}
        presetTime={presetTime}
        busy={busy !== null}
        onClose={closeModal}
        onCreate={(payload, message) => {
          void actions
            .createEvent({ payload, successMessage: message })
            .then((created) => {
              if (created) {
                setSelectedDay(toIsoDate(new Date(String(created.date || presetDate))));
                closeModal();
              }
            });
        }}
        onUpdate={(eventId, payload, message) => {
          void actions.updateEvent({ eventId, payload, successMessage: message }).then((updated) => {
            if (updated) closeModal();
          });
        }}
        onDelete={(eventId, occurrenceDate, message) => {
          void actions.deleteEvent({ eventId, occurrenceDate, successMessage: message }).then((deleted) => {
            if (deleted) closeModal();
          });
        }}
      />
    </div>
  );
}
