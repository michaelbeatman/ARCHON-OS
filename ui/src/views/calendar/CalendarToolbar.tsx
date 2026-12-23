/**
 * Kopfleiste der Kalenderansicht: Monatsnavigation, Umschalter Monat/Liste,
 * Suche, Layer-Filter und die Fokus-Slot-Steuerung.
 */

import { ChevronLeft, ChevronRight, List, Plus, RefreshCw, Search } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { ERP_MODULE, useModuleEnabled } from "@/lib/modules";
import { formatMonthYear } from "./format";
import {
  CALENDAR_LAYERS,
  FOCUS_DAYS_RANGE,
  FOCUS_DURATION_RANGE,
  LAYER_LABEL_FALLBACKS,
  LAYER_LABEL_KEYS,
  type CalendarLayer,
  type CalendarMode,
  type LayerVisibility,
} from "./shared";

export interface CalendarToolbarProps {
  cursor: Date;
  mode: CalendarMode;
  query: string;
  layers: LayerVisibility;
  eventCount: number;
  focusDuration: number;
  focusDays: number;
  loading: boolean;
  busy: boolean;
  onModeChange: (mode: CalendarMode) => void;
  onQueryChange: (query: string) => void;
  onToggleLayer: (layer: CalendarLayer) => void;
  onStepMonth: (delta: number) => void;
  onToday: () => void;
  onReload: () => void;
  onNewEvent: () => void;
  onFocusDurationChange: (minutes: number) => void;
  onFocusDaysChange: (days: number) => void;
}

const DURATION_CHOICES = [30, 45, 60, 90, 120] as const;

export function CalendarToolbar({
  cursor,
  mode,
  query,
  layers,
  eventCount,
  focusDuration,
  focusDays,
  loading,
  busy,
  onModeChange,
  onQueryChange,
  onToggleLayer,
  onStepMonth,
  onToday,
  onReload,
  onNewEvent,
  onFocusDurationChange,
  onFocusDaysChange,
}: CalendarToolbarProps) {
  const { t, lang } = useI18n();
  const erpEnabled = useModuleEnabled(ERP_MODULE);
  const locale = lang === "de" ? "de-DE" : lang;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            size="icon"
            onClick={() => onStepMonth(-1)}
            title={t("view.calendar.title_prev_month", "Vorheriger Monat")}
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => onStepMonth(1)}
            title={t("view.calendar.title_next_month", "Nächster Monat")}
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        <div className="min-w-[11rem] text-sm font-semibold text-[var(--text-primary)] capitalize">
          {formatMonthYear(cursor, locale)}
        </div>

        <Button variant="secondary" size="sm" onClick={onToday}>
          {t("view.calendar.today", "Heute")}
        </Button>

        <div className="inline-flex items-center gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => onModeChange("month")}
            aria-pressed={mode === "month"}
            className={cn(
              "px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium cursor-pointer transition-all",
              mode === "month"
                ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] font-semibold"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            {t("view.calendar.mode_month", "Monat")}
          </button>
          <button
            type="button"
            onClick={() => onModeChange("list")}
            aria-pressed={mode === "list"}
            className={cn(
              "inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium cursor-pointer transition-all",
              mode === "list"
                ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] font-semibold"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <List className="w-3.5 h-3.5" />
            {t("view.calendar.mode_list", "Liste")}
          </button>
        </div>

        <div className="w-56">
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={t("view.calendar.ph_search", "Termine durchsuchen…")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            aria-label={t("common.search", "Suchen...")}
          />
        </div>

        <div className="flex-1" />

        <Badge tone="neutral">
          {t("view.calendar.badge_events", "{count} Termine", { count: eventCount })}
        </Badge>

        <Button variant="ghost" size="icon" onClick={onReload} disabled={loading} title={t("common.refresh", "Aktualisieren")}>
          <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
        </Button>

        <Button variant="primary" size="sm" onClick={onNewEvent} disabled={busy}>
          <Plus className="w-3.5 h-3.5" />
          {t("ui.operations_calendar.add_btn", "+ Anlegen")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[10px] font-mono uppercase tracking-wide text-[var(--text-muted)]">
          {t("view.calendar.layers_title", "Ebenen")}
        </span>
        {CALENDAR_LAYERS.filter((layer) => layer !== "erp" || erpEnabled).map((layer) => (
          <label
            key={layer}
            className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={layers[layer] !== false}
              onChange={() => onToggleLayer(layer)}
              className="w-3.5 h-3.5 rounded-[var(--radius-xs)] border-[var(--border-default)] accent-[var(--accent-primary)] cursor-pointer"
            />
            {t(LAYER_LABEL_KEYS[layer], LAYER_LABEL_FALLBACKS[layer])}
          </label>
        ))}

        <div className="flex-1" />

        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          {t("view.calendar.focus_duration", "Fokusdauer")}
          <Select
            value={String(focusDuration)}
            onChange={(e) => onFocusDurationChange(Number(e.target.value))}
            aria-label={t("view.calendar.focus_duration", "Fokusdauer")}
          >
            {DURATION_CHOICES.map((value) => (
              <option key={value} value={value}>
                {value} min
              </option>
            ))}
          </Select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          {t("view.calendar.focus_days", "Horizont")}
          <Select
            value={String(focusDays)}
            onChange={(e) => onFocusDaysChange(Number(e.target.value))}
            aria-label={t("view.calendar.focus_days", "Horizont")}
          >
            {Array.from(
              { length: FOCUS_DAYS_RANGE.max - FOCUS_DAYS_RANGE.min + 1 },
              (_, i) => FOCUS_DAYS_RANGE.min + i,
            ).map((value) => (
              <option key={value} value={value}>
                {t("view.calendar.focus_days_value", "{count} Tage", { count: value })}
              </option>
            ))}
          </Select>
        </label>
        <span className="sr-only">
          {t("view.calendar.focus_range_hint", "Dauer {min}–{max} Minuten", {
            min: FOCUS_DURATION_RANGE.min,
            max: FOCUS_DURATION_RANGE.max,
          })}
        </span>
      </div>
    </div>
  );
}
