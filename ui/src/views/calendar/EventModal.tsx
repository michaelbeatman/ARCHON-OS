/**
 * Editor-Dialog fuer Termine: Anlegen, Bearbeiten und Loeschen.
 *
 * Die Feldnamen des Payloads kommen aus `buildEventPayload` in
 * `payloads.ts` und entsprechen `CalendarEventCreateRequest` bzw.
 * `CalendarEventUpdateRequest`. Der Loeschpfad ist zweistufig: Klick auf
 * "Loeschen" oeffnet `ConfirmDelete`, erst dessen Bestaetigung sendet.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { CalendarEvent } from "@/lib/api";
import { ConfirmDelete } from "./Feedback";
import { EventFormFields } from "./EventForm";
import { eventDate, eventTimeRange } from "./format";
import {
  buildEventPayload,
  composeStart,
  EMPTY_EVENT_FORM,
  formFromEvent,
  type EventFormValues,
} from "./payloads";

export interface EventModalProps {
  open: boolean;
  /** Bestehender Termin → Bearbeiten-Modus; `null` → Neuanlage. */
  event: CalendarEvent | null;
  /** Vorbelegtes Datum aus dem Rasterklick (`YYYY-MM-DD`). */
  presetDate: string;
  presetTime: string;
  busy: boolean;
  onClose: () => void;
  onCreate: (payload: ReturnType<typeof buildEventPayload>, message: string) => void;
  onUpdate: (eventId: string, payload: ReturnType<typeof buildEventPayload>, message: string) => void;
  onDelete: (eventId: string, occurrenceDate: string | undefined, message: string) => void;
}

/** Nur eigene Termine sind editierbar — abgeleitete Quellen sind read-only. */
export function isEditable(event: CalendarEvent | null): boolean {
  return Boolean(event && event.source === "custom" && event.id);
}

export function EventModal({
  open,
  event,
  presetDate,
  presetTime,
  busy,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: EventModalProps) {
  const { t, lang } = useI18n();
  const locale = lang === "de" ? "de-DE" : lang;
  const editable = isEditable(event);
  const isSeries = Boolean(event?.parent_id);
  const [form, setForm] = useState<EventFormValues>(EMPTY_EVENT_FORM);
  const [confirmingDelete, setConfirmingDelete] = useState<boolean>(false);
  const [onlyThisOccurrence, setOnlyThisOccurrence] = useState<boolean>(isSeries);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmingDelete(false);
    setValidationError(null);
    setOnlyThisOccurrence(Boolean(event?.parent_id));
    if (event) {
      setForm(formFromEvent(event));
      return;
    }
    const date = presetDate || new Date().toISOString().slice(0, 10);
    const time = presetTime || "09:00";
    const start = composeStart(date, time, false);
    setForm({ ...EMPTY_EVENT_FORM, start, end: `${date}T${bumpHour(time)}` });
  }, [open, event, presetDate, presetTime]);

  const patch = useCallback((next: Partial<EventFormValues>) => {
    setForm((current) => ({ ...current, ...next }));
  }, []);

  const heading = useMemo(() => {
    if (editable) return t("view.calendar.ed_edit", "Termin bearbeiten");
    if (event) return t("view.calendar.ed_details", "Termindetails");
    return t("view.calendar.ed_new", "Neuer Termin");
  }, [editable, event, t]);

  const handleSubmit = useCallback(() => {
    const title = form.title.trim();
    if (!title) {
      setValidationError(t("view.calendar.val_title_required", "Bitte einen Titel eingeben."));
      return;
    }
    if (!form.start) {
      setValidationError(t("view.calendar.val_start_required", "Bitte Startdatum und -zeit angeben."));
      return;
    }
    if (form.end && form.end < form.start) {
      setValidationError(t("view.calendar.val_end_before_start", "Das Ende liegt vor dem Start."));
      return;
    }
    setValidationError(null);
    const payload = buildEventPayload(form);
    if (editable && event?.id) {
      onUpdate(event.parent_id ?? event.id, payload, t("view.calendar.msg_updated", "Termin aktualisiert."));
      return;
    }
    onCreate(payload, t("view.calendar.msg_created", "Termin angelegt."));
  }, [form, editable, event, onCreate, onUpdate, t]);

  const handleDelete = useCallback(() => {
    if (!event?.id) return;
    const occurrence = isSeries && onlyThisOccurrence ? event.date || eventDate(event) : undefined;
    onDelete(event.parent_id ?? event.id, occurrence, t("view.calendar.msg_deleted", "Termin gelöscht."));
  }, [event, isSeries, onlyThisOccurrence, onDelete, t]);

  if (!open) return null;

  const readOnly = !editable;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(15,23,42,0.55)]">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="w-full max-w-lg max-h-[90vh] overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[var(--shadow-lg)]"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{heading}</h3>
            {event && (
              <p className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                {event.all_day
                  ? eventDate(event)
                  : eventTimeRange(event, t("view.calendar.all_day", "Ganztägig"))}
                {event.source && event.source !== "custom" ? ` · ${event.source}` : ""}
              </p>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("common.close", "Schließen")}>
            ✕
          </Button>
        </div>

        <EventFormFields form={form} patch={patch} readOnly={readOnly} validationError={validationError} />
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]">
          {editable && (
            <Button variant="primary" size="sm" onClick={handleSubmit} disabled={busy}>
              {busy ? t("common.loading", "Lädt...") : t("common.save", "Speichern")}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
            {t("ui.operations_calendar.close_btn", "Schließen")}
          </Button>

          <div className="flex-1" />

          {editable && !confirmingDelete && (
            <Button variant="danger" size="sm" onClick={() => setConfirmingDelete(true)} disabled={busy}>
              {t("ui.operations_calendar.delete_btn", "Löschen")}
            </Button>
          )}
        </div>

        {editable && isSeries && (
          <div className="px-4 pb-2 -mt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyThisOccurrence}
                onChange={(e) => setOnlyThisOccurrence(e.target.checked)}
                className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer"
              />
              {t("view.calendar.f_only_occurrence", "Nur dieses Vorkommen ändern")}
            </label>
          </div>
        )}

        {editable && confirmingDelete && (
          <div className="px-4 pb-4 space-y-2">
            <ConfirmDelete
              subject={event?.title ?? ""}
              detail={
                isSeries
                  ? t("view.calendar.del_series_hint", "Serientermin — die Auswahl oben entscheidet über den Umfang.")
                  : t("ui.operations_calendar.confirm_delete", "Diesen Termin wirklich löschen?")
              }
              confirmLabel={t("ui.operations_calendar.delete_btn", "Löschen")}
              cancelLabel={t("common.cancel", "Abbrechen")}
              busy={busy}
              onConfirm={handleDelete}
              onCancel={() => setConfirmingDelete(false)}
            />
            <p className="text-xs text-[var(--text-muted)] font-mono font-sans!">
              {t("view.calendar.modal_locale_hint", "Sprache der Datumsanzeige: {locale}", { locale })}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Erhoeht eine `HH:MM`-Zeit um eine Stunde, geklemmt auf 23:59. */
function bumpHour(time: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return "10:00";
  const h = Math.min(23, Number.parseInt(m[1] ?? "9", 10) + 1);
  const min = Number.parseInt(m[2] ?? "0", 10);
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
