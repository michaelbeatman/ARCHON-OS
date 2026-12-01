/**
 * Quick-Add-Leiste und Fokus-Slot-Anzeige.
 *
 * Quick-Add schickt freien Text an `POST /api/v1/calendar/quick-add`; die
 * natuerlichsprachliche Zerlegung passiert serverseitig. Fokus-Slots sind
 * Vorschlaege aus `GET /api/v1/calendar/focus-slots` (Dauer 15–240 min,
 * Horizont 1–14 Tage).
 */

import { useState } from "react";
import { Sparkles, Timer, Wand2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { CalendarFocusSlot } from "@/lib/api";
import { formatShortDay } from "./format";

export interface QuickAddBarProps {
  busy: boolean;
  onSubmit: (text: string) => void;
}

export function QuickAddBar({ busy, onSubmit }: QuickAddBarProps) {
  const { t } = useI18n();
  const [text, setText] = useState<string>("");

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    onSubmit(trimmed);
    setText("");
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
        <Wand2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
        {t("view.calendar.quickadd_label", "Quick-Add")}
      </span>
      <div className="flex-1 min-w-[14rem]">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={t(
            "view.calendar.quickadd_placeholder",
            "z. B. Morgen 14 Uhr Call 45 Min (Enter)",
          )}
          disabled={busy}
          aria-label={t("view.calendar.quickadd_label", "Quick-Add")}
        />
      </div>
      <Button variant="secondary" size="sm" onClick={submit} disabled={busy || !text.trim()}>
        <Sparkles className="w-3.5 h-3.5" />
        {t("view.calendar.quickadd_submit", "Anlegen")}
      </Button>
      <p className="w-full text-[10px] text-[var(--text-muted)]">
        {t(
          "view.calendar.quickadd_hint",
          "Freitext: Datum, Uhrzeit, Dauer und Titel werden automatisch erkannt.",
        )}
      </p>
    </div>
  );
}

export interface FocusSlotsPanelProps {
  slots: CalendarFocusSlot[];
  duration: number;
  days: number;
  onSelectSlot: (slot: CalendarFocusSlot) => void;
}

/** Fokuszeit-Finder: je Tag ein Vorschlag, klickbar als Terminvorbelegung. */
export function FocusSlotsPanel({ slots, duration, days, onSelectSlot }: FocusSlotsPanelProps) {
  const { t, lang } = useI18n();
  const locale = lang === "de" ? "de-DE" : lang;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="inline-flex items-center gap-1.5">
          <Timer className="w-3.5 h-3.5 text-[var(--status-success)]" />
          {t("view.calendar.focus_title", "Fokuszeit finden")}
        </CardTitle>
        <Badge tone="success">
          {t("view.calendar.focus_params", "{duration} Min · {days} Tage", {
            duration,
            days,
          })}
        </Badge>
      </CardHeader>
      <CardContent>
        {slots.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              "view.calendar.focus_empty",
              "Kein freies Fenster im gewählten Horizont — Zeitraum verlängern oder Dauer reduzieren.",
            )}
          </p>
        ) : (
          <ul className="space-y-1">
            {slots.map((slot) => (
              <li key={`${slot.date}-${slot.start}`}>
                <button
                  type="button"
                  onClick={() => onSelectSlot(slot)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--status-success-border)] hover:bg-[var(--status-success-bg)] transition-colors cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                >
                  <span className="min-w-0">
                    <span className="block text-[11px] font-medium text-[var(--text-primary)] truncate">
                      {formatShortDay(slot.date, locale)}
                    </span>
                    <span className="block text-[10px] font-mono text-[var(--text-muted)]">{slot.label}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-[var(--status-success)]">
                    {t("view.calendar.focus_take", "Übernehmen")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
