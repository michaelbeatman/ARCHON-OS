/**
 * Formularfelder des Termin-Editors.
 *
 * Ausgelagert aus `EventModal`, damit Dialog-Chrome und Feldliste getrennt
 * lesbar bleiben. Der Zustand liegt weiterhin im Modal — diese Komponente
 * ist rein praesentativ und meldet Aenderungen ueber `patch`.
 */

import { Input, Select } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { EventFormValues } from "./payloads";
import {
  CATEGORY_OPTIONS,
  RECURRENCE_OPTIONS,
  REMINDER_OPTIONS,
  REMINDER_MIN_RANGE,
  WEEKDAY_FALLBACKS,
  WEEKDAY_KEYS,
} from "./shared";

export interface EventFormFieldsProps {
  form: EventFormValues;
  patch: (next: Partial<EventFormValues>) => void;
  readOnly: boolean;
  validationError: string | null;
}

export function EventFormFields({ form, patch, readOnly, validationError }: EventFormFieldsProps) {
  const { t } = useI18n();

  return (
    <div className="px-4 py-3 space-y-3">
      {validationError && (
        <div className="text-xs text-[var(--status-danger)] bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-[var(--radius-sm)] px-2 py-1.5">
          {validationError}
        </div>
      )}

      <label className="block space-y-1">
        <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
          {t("view.calendar.f_title", "Titel")}
        </span>
        <Input
          value={form.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder={t("ui.operations_calendar.ph_new_title", "Neuer Termin / Geburtstag / Frist...")}
          disabled={readOnly}
          autoFocus
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_start", "Start")}
          </span>
          <Input
            type={form.allDay ? "date" : "datetime-local"}
            value={form.allDay ? form.start.slice(0, 10) : form.start}
            onChange={(e) => patch({ start: e.target.value })}
            disabled={readOnly}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_end", "Ende")}
          </span>
          <Input
            type={form.allDay ? "date" : "datetime-local"}
            value={form.allDay ? form.end.slice(0, 10) : form.end}
            onChange={(e) => patch({ end: e.target.value })}
            disabled={readOnly}
          />
        </label>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={form.allDay}
          onChange={(e) => patch({ allDay: e.target.checked })}
          disabled={readOnly}
          className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer"
        />
        {t("view.calendar.f_allday", "Ganztägig")}
      </label>

      <div className="grid grid-cols-3 gap-2">
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_category", "Kategorie")}
          </span>
          <Select value={form.category} onChange={(e) => patch({ category: e.target.value })} disabled={readOnly}>
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.labelKey, opt.fallback)}
              </option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_recurrence", "Wiederholung")}
          </span>
          <Select value={form.recurrence} onChange={(e) => patch({ recurrence: e.target.value })} disabled={readOnly}>
            {RECURRENCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.labelKey, opt.fallback)}
              </option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_reminder", "Erinnerung")}
          </span>
          <Select
            value={String(form.reminderMin)}
            onChange={(e) => patch({ reminderMin: Number(e.target.value) })}
            disabled={readOnly}
          >
            {REMINDER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {t(opt.labelKey, opt.fallback)}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {form.recurrence === "weekly" && (
        <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
              {t("view.calendar.f_rec_days", "Tage:")}
            </span>
            {WEEKDAY_KEYS.map((key, index) => {
              const checked = form.recurrenceDays.includes(index);
              return (
                <label
                  key={key}
                  className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={readOnly}
                    onChange={() =>
                      patch({
                        recurrenceDays: checked
                          ? form.recurrenceDays.filter((d) => d !== index)
                          : [...form.recurrenceDays, index],
                      })
                    }
                    className="w-3 h-3 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  {t(`view.calendar.wd_${key}`, WEEKDAY_FALLBACKS[index])}
                </label>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
              {t("view.calendar.f_rec_until", "Serie bis:")}
            </span>
            <Input
              type="date"
              value={form.recurrenceUntil}
              onChange={(e) => patch({ recurrenceUntil: e.target.value })}
              disabled={readOnly}
            />
          </label>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_location", "Ort")}
          </span>
          <Input
            value={form.location}
            onChange={(e) => patch({ location: e.target.value })}
            placeholder={t("view.calendar.ph_location", "Ort / Adresse")}
            disabled={readOnly}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
            {t("view.calendar.f_meeting_url", "Meeting-Link")}
          </span>
          <Input
            value={form.meetingUrl}
            onChange={(e) => patch({ meetingUrl: e.target.value })}
            placeholder="https://…"
            disabled={readOnly}
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
          {t("view.calendar.f_attendees", "Teilnehmer")}
        </span>
        <Input
          value={form.attendees}
          onChange={(e) => patch({ attendees: e.target.value })}
          placeholder={t("view.calendar.ph_attendees", "E-Mails, kommagetrennt")}
          disabled={readOnly}
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
          {t("view.calendar.f_notes", "Notizen")}
        </span>
        <textarea
          value={form.notes}
          onChange={(e) => patch({ notes: e.target.value })}
          rows={4}
          readOnly={readOnly}
          placeholder={t("view.calendar.ph_notes", "Agenda, Kontext, Vorbereitung…")}
          className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-color)] select-text"
        />
      </label>

      <div className="text-xs text-[var(--text-muted)] font-mono font-sans!">
        {t("view.calendar.val_reminder_range", "Erinnerung: {min}–{max} Minuten vorher", {
          min: REMINDER_MIN_RANGE.min,
          max: REMINDER_MIN_RANGE.max,
        })}
      </div>
    </div>
  );
}
