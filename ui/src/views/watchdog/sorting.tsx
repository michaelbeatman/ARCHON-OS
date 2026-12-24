import { useMemo, useState } from "react";
import type { WatchdogFinding } from "@/lib/api";
import { Select, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface SortOption<T> {
  id: string;
  label: string;
  /** Fehlt der Vergleich, bleibt die Reihenfolge, wie sie geliefert wurde. */
  compare?: (a: T, b: T) => number;
}

type SortValue = number | string | null | undefined;

const isMissing = (value: SortValue) => value === null || value === undefined || value === "" || Number.isNaN(value);

/** Vergleich nach einem Wert. Einträge ohne Wert stehen immer am Ende. */
export function by<T>(value: (item: T) => SortValue, direction: "auf" | "ab" = "auf"): (a: T, b: T) => number {
  return (a, b) => {
    const left = value(a);
    const right = value(b);
    if (isMissing(left) || isMissing(right)) return Number(isMissing(left)) - Number(isMissing(right));
    const result =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : String(left).localeCompare(String(right), "de", { sensitivity: "base", numeric: true });
    return direction === "ab" ? -result : result;
  };
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Sortierte Liste plus Auswahl. Die Wahl bleibt je Seite im Browser gespeichert. */
export function useSorted<T>(name: string, items: T[], options: ReadonlyArray<SortOption<T>>) {
  const key = `archon_radar_sort_${name}`;
  const [sortId, setSortId] = useState(() => readStored(key) ?? "");
  const active = options.find((option) => option.id === sortId) ?? options[0];
  const sorted = useMemo(() => (active?.compare ? [...items].sort(active.compare) : items), [items, active]);
  const choose = (id: string) => {
    setSortId(id);
    try {
      window.localStorage.setItem(key, id);
    } catch {
      // Ohne Browser-Speicher gilt die Wahl nur bis zum Neuladen.
    }
  };
  return { sorted, control: <SortSelect value={active?.id ?? ""} options={options} onChange={choose} /> };
}

function SortSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  onChange: (id: string) => void;
}) {
  return (
    <label className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--text-muted)]">
      Sortieren
      <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Sortieren">
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** Schalter für die automatische Suche, auf jeder Radar-Seite gleich. */
export function AutoScanSwitch({
  checked,
  disabled,
  hint,
  className,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  hint: string;
  className?: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <Switch
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      aria-label="Automatische Suche"
      title={hint}
      label="Automatisch suchen"
      className={cn("shrink-0", className)}
    />
  );
}

/** Fundzeit „24.12.2026 08:15“ oder ein Datum aus einem Feed als Zahl. */
function toTime(value: unknown): number | null {
  const text = String(value ?? "").trim();
  const german = /^(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}):(\d{2}))?/.exec(text);
  const time = german
    ? new Date(+german[3]!, +german[2]! - 1, +german[1]!, +(german[4] ?? 0), +(german[5] ?? 0)).getTime()
    : Date.parse(text);
  return Number.isNaN(time) ? null : time;
}

const found = (f: WatchdogFinding) => toTime(f.detected_at);
const published = (f: WatchdogFinding) => toTime(f.published) ?? found(f);

export const FINDING_SORTS: ReadonlyArray<SortOption<WatchdogFinding>> = [
  { id: "found", label: "Zuletzt gefunden", compare: by(found, "ab") },
  { id: "published", label: "Neueste Meldung", compare: by(published, "ab") },
  { id: "oldest", label: "Älteste Meldung", compare: by(published) },
  {
    id: "relevance",
    label: "Wichtigste zuerst",
    compare: (a, b) => Number(Boolean(b.is_priority)) - Number(Boolean(a.is_priority)) || by(published, "ab")(a, b),
  },
  { id: "source", label: "Quelle A–Z", compare: by((f) => f.target_name) },
  { id: "category", label: "Kategorie A–Z", compare: by((f) => f.category) },
  { id: "title", label: "Titel A–Z", compare: by((f) => f.title) },
];
