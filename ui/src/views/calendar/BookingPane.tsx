/** Buchungsseiten: Liste, Einstellungen und daneben die Sicht des Gastes. */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Clock, Copy, ExternalLink, Plus, Save } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Fold, Hint, IconTile, Input, ListRow, Pane, Textarea } from "@/components/ui";
import { apiFetch, type CalendarBookingType, type CalendarPublicBookingResponse } from "@/lib/api";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { parseIsoDate } from "./format";
import { clampInt } from "./payloads";
import { BUFFER_RANGE, CALENDAR_API, DURATION_MIN_RANGE, MAX_PER_DAY_RANGE } from "./shared";
import type { CalendarController } from "./useCalendar";

interface Draft {
  slug: string;
  title: string;
  duration: number;
  perDay: number;
  before: number;
  after: number;
  price: number;
  brand: string;
  color: string;
  welcome: string;
  questions: string;
  team: string;
}

const listText = (value: unknown) => (Array.isArray(value) ? value.join(", ") : String(value ?? ""));
const slugOf = (title: string) =>
  title.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function toDraft(type?: CalendarBookingType): Draft {
  return {
    slug: type?.slug ?? "",
    title: type?.title ?? "",
    duration: type?.duration_min ?? 30,
    perDay: type?.max_per_day ?? 4,
    before: type?.buffer_before_min ?? 5,
    after: type?.buffer_after_min ?? 5,
    price: type?.price_eur ?? 0,
    brand: type?.brand_name ?? "",
    color: type?.brand_color ?? "#111827",
    welcome: type?.welcome_text ?? "",
    questions: listText(type?.questions),
    team: listText(type?.team_members),
  };
}

const NEW = "";

export function BookingPane({ head, state }: { head: ReactNode; state: CalendarController }) {
  const types = state.data.bookingTypes;
  const [picked, setPicked] = useState<string | null>(null);
  const creating = picked === NEW;
  const selected = creating ? undefined : (types.find((t) => t.slug === picked) ?? types[0]);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto">
          <Button variant="primary" onClick={() => setPicked(NEW)}>
            <Plus className="h-4 w-4" />
            Neue Buchungsseite
          </Button>
        </span>
      </div>
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(200px,280px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[minmax(220px,300px)_minmax(0,1fr)_minmax(280px,340px)]">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {types.map((t) => (
            <ListRow
              key={t.slug}
              lead={<IconTile><Clock /></IconTile>}
              title={t.title}
              sub={`${t.duration_min ?? 30} Minuten, höchstens ${t.max_per_day ?? 8} am Tag`}
              selected={selected?.slug === t.slug}
              onClick={() => setPicked(t.slug)}
            />
          ))}
        </div>
        {selected || creating ? (
          <BookingForm key={selected?.slug ?? "neu"} type={selected} taken={types.map((t) => t.slug)} state={state} onSaved={setPicked} />
        ) : (
          <Pane className="grid place-items-center p-6 xl:col-span-2">
            <EmptyState icon={<Clock className="h-4 w-4" />} title="Noch keine Buchungsseite" description="Lege eine Seite an, auf der andere freie Termine bei dir buchen." />
          </Pane>
        )}
      </div>
    </div>
  );
}

function BookingForm({ type, taken, state, onSaved }: { type?: CalendarBookingType; taken: string[]; state: CalendarController; onSaved: (slug: string | null) => void }) {
  const [form, setForm] = useState<Draft>(() => toDraft(type));
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const patch = (next: Partial<Draft>) => setForm((f) => ({ ...f, ...next }));
  const slug = type?.slug ?? slugOf(form.title);
  const url = `${window.location.origin}/static/booking.html?slug=${encodeURIComponent(slug)}`;
  const onlyHere = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const clash = !type && taken.includes(slug);
  const dirty = JSON.stringify(form) !== JSON.stringify(toDraft(type));

  const save = async () => {
    const saved = await state.actions.saveBookingType(
      {
        slug,
        title: form.title.trim(),
        duration_min: clampInt(form.duration, DURATION_MIN_RANGE.min, DURATION_MIN_RANGE.max),
        max_per_day: clampInt(form.perDay, MAX_PER_DAY_RANGE.min, MAX_PER_DAY_RANGE.max),
        buffer_before_min: clampInt(form.before, BUFFER_RANGE.min, BUFFER_RANGE.max),
        buffer_after_min: clampInt(form.after, BUFFER_RANGE.min, BUFFER_RANGE.max),
        price_eur: Math.max(0, form.price || 0),
        brand_name: form.brand.trim(),
        brand_color: form.color,
        welcome_text: form.welcome,
        questions: form.questions,
        team_members: form.team,
      },
      "Buchungsseite gespeichert.",
    );
    if (saved) {
      setForm(toDraft(saved));
      onSaved(saved.slug);
    }
  };
  const number = (id: string, label: string, key: "duration" | "perDay" | "before" | "after" | "price", range: { min: number; max: number }, hint?: string) => (
    <TaskField label={label} htmlFor={id} hint={hint}>
      <Input id={id} type="number" min={range.min} max={range.max} step={key === "price" ? "0.01" : 1} value={Number.isFinite(form[key]) ? form[key] : ""} onChange={(e) => patch({ [key]: e.target.valueAsNumber })} className={FIELD_CLASS} />
    </TaskField>
  );

  return (
    <>
      <Pane className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {type ? (
            <TaskField label="Adresse zum Weitergeben" htmlFor="bk-url" hint={onlyHere ? "Archon läuft nur auf diesem Rechner. Andere erreichen die Seite erst, wenn Archon von außen erreichbar ist." : undefined}>
              <div className="flex items-center gap-2">
                <Input id="bk-url" readOnly value={url} onFocus={(e) => e.target.select()} className={FIELD_CLASS} />
                <Button
                  onClick={() =>
                    void navigator.clipboard.writeText(url).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    })
                  }
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Kopiert" : "Kopieren"}
                </Button>
                <Button aria-label="Buchungsseite öffnen" title="Buchungsseite öffnen" onClick={() => window.open(url, "_blank", "noopener")}>
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
            </TaskField>
          ) : null}
          <TaskField label="Bezeichnung" htmlFor="bk-title" hint={clash ? "Diese Bezeichnung gibt es schon." : undefined}>
            <Input id="bk-title" autoFocus={!type} value={form.title} onChange={(e) => patch({ title: e.target.value })} className={FIELD_CLASS} />
          </TaskField>
          <div className="grid gap-4 sm:grid-cols-2">
            {number("bk-dur", "Dauer in Minuten", "duration", DURATION_MIN_RANGE)}
            {number("bk-max", "Höchstens am Tag", "perDay", MAX_PER_DAY_RANGE)}
            {number("bk-pre", "Pause davor in Minuten", "before", BUFFER_RANGE)}
            {number("bk-post", "Pause danach in Minuten", "after", BUFFER_RANGE)}
            {number("bk-price", "Preis in Euro", "price", { min: 0, max: 100000 }, form.price ? undefined : "0 bedeutet kostenlos.")}
            <TaskField label="Angezeigter Name" htmlFor="bk-brand">
              <Input id="bk-brand" value={form.brand} onChange={(e) => patch({ brand: e.target.value })} className={FIELD_CLASS} />
            </TaskField>
          </div>
          <TaskField label="Begrüßung" htmlFor="bk-hello">
            <Textarea id="bk-hello" rows={3} value={form.welcome} onChange={(e) => patch({ welcome: e.target.value })} />
          </TaskField>
          <Fold label="Fragen, Personen und Farbe" defaultOpen={Boolean(form.questions || form.team)}>
            <div className="space-y-4">
              <TaskField label="Fragen an den Gast" htmlFor="bk-q" hint="Mit Komma getrennt">
                <Input id="bk-q" value={form.questions} onChange={(e) => patch({ questions: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskField label="Personen im Wechsel" htmlFor="bk-team" hint="Mit Komma getrennt. Buchungen gehen reihum an die nächste freie Person.">
                <Input id="bk-team" value={form.team} onChange={(e) => patch({ team: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskField label="Farbe der Seite" htmlFor="bk-color">
                <input id="bk-color" type="color" value={form.color} onChange={(e) => patch({ color: e.target.value })} className="h-[38px] w-16 cursor-pointer rounded-[10px] border border-[var(--ds-border)] bg-transparent p-1" />
              </TaskField>
            </div>
          </Fold>
        </div>
        <div className="flex shrink-0 items-center border-t border-[var(--ds-border)] px-4 py-3">
          {type ? (
            <Button variant="ghost" disabled={state.busy !== null} onClick={() => setDeleting(true)}>
              Löschen
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => onSaved(null)}>
              Abbrechen
            </Button>
          )}
          <span className="ml-auto">
            <Button variant="primary" disabled={state.busy !== null || !slug || clash || !dirty} onClick={() => void save()}>
              <Save className="h-4 w-4" />
              Speichern
            </Button>
          </span>
        </div>
      </Pane>
      <GuestPreview slug={type?.slug ?? ""} form={form} version={state.data} />
      <ConfirmDialog
        open={deleting}
        tone="danger"
        title="Buchungsseite löschen?"
        description={`„${form.title}“ ist dann nicht mehr erreichbar. Gebuchte Termine bleiben im Kalender.`}
        confirmLabel="Löschen"
        loading={state.busy === "booking-delete"}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          if (!type || !(await state.actions.deleteBookingType(type.slug, "Buchungsseite gelöscht."))) return;
          setDeleting(false);
          onSaved(null);
        }}
      />
    </>
  );
}

function GuestPreview({ slug, form, version }: { slug: string; form: Draft; version: unknown }) {
  const [slots, setSlots] = useState<NonNullable<CalendarPublicBookingResponse["slots"]> | null>(null);
  useEffect(() => {
    if (!slug) return;
    apiFetch<CalendarPublicBookingResponse>(`${CALENDAR_API}/booking/${encodeURIComponent(slug)}`)
      .then((res) => setSlots(res.slots ?? []))
      .catch(() => setSlots([]));
  }, [slug, version]);
  const first = useMemo(() => {
    const day = slots?.[0]?.start.slice(0, 10);
    return day ? { day, slots: (slots ?? []).filter((s) => s.start.startsWith(day)).slice(0, 9) } : null;
  }, [slots]);
  return (
    <section className="self-start rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3.5 lg:max-xl:col-start-2 xl:max-h-full xl:overflow-y-auto">
      <p className="mb-2 text-xs text-[var(--ds-text-muted)]">So sieht es dein Gast</p>
      <div className="space-y-2.5 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 text-[13px]">
        <h3 className="text-[16px] font-semibold">{form.title || "Ohne Titel"}</h3>
        <p className="text-xs text-[var(--ds-text-muted)]">{[form.brand, `${form.duration || 0} Minuten`, form.price ? `${form.price.toLocaleString("de-DE", { minimumFractionDigits: 2 })} €` : ""].filter(Boolean).join(" · ")}</p>
        {form.welcome ? <p className="whitespace-pre-wrap text-[var(--ds-text-secondary)]">{form.welcome}</p> : null}
        {first ? (
          <>
            <p className="font-semibold">{parseIsoDate(first.day).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}</p>
            <div className="grid grid-cols-3 gap-1.5 text-center text-xs font-medium">
              {first.slots.map((s, i) => (
                <span key={s.start} className="rounded-[8px] border border-[var(--ds-border)] py-1.5" style={i === 0 ? { background: form.color, color: "#fff" } : undefined}>
                  {s.start.slice(11, 16)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <Hint>{slug ? (slots ? "In den nächsten sieben Tagen ist nichts frei." : "Lade freie Zeiten …") : "Freie Zeiten erscheinen nach dem Speichern."}</Hint>
        )}
        {form.questions.split(",").map((q) => q.trim()).filter(Boolean).map((q) => (
          <span key={q} className="block rounded-[8px] border border-[var(--ds-border)] px-2.5 py-1.5 text-xs text-[var(--ds-text-muted)]">
            {q}
          </span>
        ))}
        <span className="block rounded-[10px] py-2 text-center font-semibold text-white" style={{ background: form.color }}>
          Termin buchen
        </span>
      </div>
    </section>
  );
}
