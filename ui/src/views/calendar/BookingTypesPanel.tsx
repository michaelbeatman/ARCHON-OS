/**
 * Untertab "Booking-Typen".
 *
 * Verwaltet die oeffentlich buchbaren Termintypen (`/booking-types`).
 * Die Feldgrenzen spiegeln `BookingTypeUpsertRequest`; die verbindliche
 * Pruefung bleibt serverseitig (422). `slug` und `title` sind Pflicht,
 * `duration_min` 15–240, Buffer 0–60, `max_per_day` 1–24.
 */

import { useCallback, useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { CalendarBookingType, CalendarBookingTypePayload } from "@/lib/api";
import { ConfirmDelete } from "./Feedback";
import { BUFFER_RANGE, DURATION_MIN_RANGE, MAX_PER_DAY_RANGE } from "./shared";
import { clampInt } from "./payloads";

export interface BookingTypesPanelProps {
  types: CalendarBookingType[];
  busy: string | null;
  onSave: (payload: CalendarBookingTypePayload) => void;
  onDelete: (slug: string) => void;
}

interface BookingDraft {
  slug: string;
  title: string;
  durationMin: number;
  bufferBefore: number;
  bufferAfter: number;
  maxPerDay: number;
  brandName: string;
  welcomeText: string;
  priceEur: number;
}

const EMPTY_BOOKING: BookingDraft = {
  slug: "",
  title: "",
  durationMin: 30,
  bufferBefore: 5,
  bufferAfter: 5,
  maxPerDay: 4,
  brandName: "Archon OS",
  welcomeText: "",
  priceEur: 0,
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200);
}

export function BookingTypesPanel({ types, busy, onSave, onDelete }: BookingTypesPanelProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<BookingDraft>(EMPTY_BOOKING);
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const patch = useCallback((next: Partial<BookingDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  }, []);

  const submit = () => {
    const title = draft.title.trim();
    const slug = draft.slug.trim() || slugify(title);
    if (!slug) {
      setValidationError(t("view.calendar.bk_val_slug", "Bitte einen Slug oder Titel angeben."));
      return;
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      setValidationError(
        t("view.calendar.bk_val_slug_format", "Slug darf nur Kleinbuchstaben, Ziffern und Bindestriche enthalten."),
      );
      return;
    }
    setValidationError(null);
    onSave({
      slug,
      title: title || slug,
      duration_min: clampInt(draft.durationMin, DURATION_MIN_RANGE.min, DURATION_MIN_RANGE.max),
      buffer_before_min: clampInt(draft.bufferBefore, BUFFER_RANGE.min, BUFFER_RANGE.max),
      buffer_after_min: clampInt(draft.bufferAfter, BUFFER_RANGE.min, BUFFER_RANGE.max),
      max_per_day: clampInt(draft.maxPerDay, MAX_PER_DAY_RANGE.min, MAX_PER_DAY_RANGE.max),
      brand_name: draft.brandName.trim(),
      welcome_text: draft.welcomeText.trim(),
      price_eur: Math.max(0, draft.priceEur),
    });
    setDraft(EMPTY_BOOKING);
    setFormOpen(false);
  };

  const startEdit = (type: CalendarBookingType) => {
    setDraft({
      slug: type.slug,
      title: type.title,
      durationMin: Number(type.duration_min ?? 30),
      bufferBefore: Number(type.buffer_before_min ?? 0),
      bufferAfter: Number(type.buffer_after_min ?? 0),
      maxPerDay: Number(type.max_per_day ?? 4),
      brandName: String(type.brand_name ?? "Archon OS"),
      welcomeText: String(type.welcome_text ?? ""),
      priceEur: Number(type.price_eur ?? 0),
    });
    setFormOpen(true);
    setValidationError(null);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="inline-flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-[var(--status-info)]" />
            {t("view.calendar.bk_title", "Buchbare Termintypen")}
          </CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge tone="neutral">{types.length}</Badge>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setDraft(EMPTY_BOOKING);
                setFormOpen(true);
                setValidationError(null);
              }}
              disabled={busy !== null}
            >
              <Plus className="w-3 h-3" />
              {t("view.calendar.bk_new", "Neuer Typ")}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {types.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="w-7 h-7" />}
              title={t("view.calendar.bk_empty", "Keine Buchungstypen")}
              description={t(
                "view.calendar.bk_empty_hint",
                "Ohne Buchungstyp ist die öffentliche Buchungsseite leer.",
              )}
            />
          ) : (
            <ul className="space-y-1.5">
              {types.map((type) => (
                <li
                  key={type.slug}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(type)}
                      className="min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] rounded-[var(--radius-xs)]"
                    >
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">{type.title}</div>
                      <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                        /{type.slug} · {type.duration_min ?? 30} min · max {type.max_per_day ?? 4}/Tag
                      </div>
                      {type.brand_name && (
                        <div className="text-xs text-[var(--text-muted)] truncate">{type.brand_name}</div>
                      )}
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {Number(type.price_eur ?? 0) > 0 && (
                        <Badge tone="success">{Number(type.price_eur).toFixed(2)} €</Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget(type.slug)}
                        disabled={busy !== null}
                        title={t("common.delete", "Löschen")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  {deleteTarget === type.slug && (
                    <div className="mt-2">
                      <ConfirmDelete
                        subject={type.title}
                        detail={t(
                          "view.calendar.bk_delete_hint",
                          "Der Buchungslink wird sofort ungültig. Bestehende Termine bleiben.",
                        )}
                        confirmLabel={t("common.delete", "Löschen")}
                        cancelLabel={t("common.cancel", "Abbrechen")}
                        busy={busy !== null}
                        onConfirm={() => {
                          onDelete(type.slug);
                          setDeleteTarget(null);
                        }}
                        onCancel={() => setDeleteTarget(null)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {formOpen
              ? t("view.calendar.bk_edit_title", "Typ bearbeiten / anlegen")
              : t("view.calendar.bk_form_title", "Neuen Typ anlegen")}
          </CardTitle>
          {formOpen && (
            <Button variant="ghost" size="xs" onClick={() => setFormOpen(false)}>
              {t("common.cancel", "Abbrechen")}
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_title", "Bezeichnung")}
              </span>
              <Input
                value={draft.title}
                onChange={(e) => patch({ title: e.target.value, slug: draft.slug || slugify(e.target.value) })}
                placeholder={t("view.calendar.bk_ph_title", "30-Min Beratung")}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">Slug</span>
              <Input
                value={draft.slug}
                onChange={(e) => patch({ slug: slugify(e.target.value) })}
                placeholder="mein-termin"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_duration", "Dauer (Min)")}
              </span>
              <Input
                type="number"
                min={DURATION_MIN_RANGE.min}
                max={DURATION_MIN_RANGE.max}
                value={draft.durationMin}
                onChange={(e) => patch({ durationMin: Number(e.target.value) })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_max_day", "Max. pro Tag")}
              </span>
              <Input
                type="number"
                min={MAX_PER_DAY_RANGE.min}
                max={MAX_PER_DAY_RANGE.max}
                value={draft.maxPerDay}
                onChange={(e) => patch({ maxPerDay: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_buffer_before", "Puffer davor")}
              </span>
              <Input
                type="number"
                min={BUFFER_RANGE.min}
                max={BUFFER_RANGE.max}
                value={draft.bufferBefore}
                onChange={(e) => patch({ bufferBefore: Number(e.target.value) })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_buffer_after", "Puffer danach")}
              </span>
              <Input
                type="number"
                min={BUFFER_RANGE.min}
                max={BUFFER_RANGE.max}
                value={draft.bufferAfter}
                onChange={(e) => patch({ bufferAfter: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_brand", "Markenname")}
              </span>
              <Input value={draft.brandName} onChange={(e) => patch({ brandName: e.target.value })} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                {t("view.calendar.bk_f_price", "Preis (€)")}
              </span>
              <Input
                type="number"
                min={0}
                step={0.01}
                value={draft.priceEur}
                onChange={(e) => patch({ priceEur: Number(e.target.value) })}
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
              {t("view.calendar.bk_f_welcome", "Begrüßungstext")}
            </span>
            <textarea
              value={draft.welcomeText}
              onChange={(e) => patch({ welcomeText: e.target.value })}
              rows={3}
              placeholder={t("view.calendar.bk_ph_welcome", "Kurzer Text über dem Buchungsformular…")}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-color)] select-text"
            />
          </label>

          <p className="text-xs text-[var(--text-muted)] font-mono font-sans!">
            {t("view.calendar.bk_bounds", "Grenzen: Dauer {dmin}–{dmax}, Puffer {bmin}–{bmax}, {mmin}–{mmax} pro Tag", {
              dmin: DURATION_MIN_RANGE.min,
              dmax: DURATION_MIN_RANGE.max,
              bmin: BUFFER_RANGE.min,
              bmax: BUFFER_RANGE.max,
              mmin: MAX_PER_DAY_RANGE.min,
              mmax: MAX_PER_DAY_RANGE.max,
            })}
          </p>

          {validationError && <p className="text-xs text-[var(--status-danger)]">{validationError}</p>}

          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={submit} disabled={busy !== null}>
              {t("common.save", "Speichern")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDraft(EMPTY_BOOKING)}>
              {t("view.calendar.reset_fields", "Zurücksetzen")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
