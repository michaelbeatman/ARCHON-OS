import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button, Hint, Pane, Skeleton } from "@/components/ui";
import type { ConcurrencySettings } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ErrorBanner } from "./Feedback";
import type { OrgError } from "./errors";
import { clampInt } from "./format";
import { CONCURRENCY_MAX, CONCURRENCY_MIN, type TFn } from "./shared";

/** Wie viele Aufgaben zur selben Zeit laufen dürfen, mit belegten und freien Plätzen. */
export function ConcurrencyPane({
  t,
  concurrency,
  loading,
  error,
  saving,
  onSave,
}: {
  t: TFn;
  concurrency: ConcurrencySettings | null;
  loading: boolean;
  error?: OrgError;
  saving: boolean;
  onSave: (maxTasks: number) => Promise<boolean>;
}) {
  const [value, setValue] = useState(CONCURRENCY_MIN);
  const [failed, setFailed] = useState(false);
  const current = concurrency ? clampInt(concurrency.max_tasks, CONCURRENCY_MIN, CONCURRENCY_MAX) : null;
  useEffect(() => {
    if (current !== null) setValue(current);
  }, [current]);
  const busy = concurrency?.active_semaphore_slots ?? 0;

  return (
    <Pane className="flex flex-col gap-4 self-start p-4">
      <div>
        <h2 className="text-[14px] font-semibold">Gleichzeitige Arbeit</h2>
        <p className="mt-1 text-[13px] text-[var(--ds-text-muted)]">Wie viele Aufgaben dürfen zur selben Zeit laufen?</p>
      </div>
      <ErrorBanner error={error} t={t} />
      {loading && !concurrency ? (
        <Skeleton className="h-16 rounded-[10px]" />
      ) : (
        <>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={CONCURRENCY_MIN}
              max={CONCURRENCY_MAX}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              aria-label="Gleichzeitige Aufgaben"
              className="min-w-0 flex-1 cursor-pointer accent-[var(--ds-text-primary)]"
            />
            <span className="w-6 text-right text-[17px] font-semibold">{value}</span>
          </div>
          <div className="grid grid-cols-5 gap-2" aria-hidden>
            {Array.from({ length: value }).map((_, i) => (
              <span
                key={i}
                className={cn(
                  "h-6 rounded-[7px]",
                  i < busy ? "bg-[var(--ds-text-primary)]" : "border border-dashed border-[var(--ds-border-strong,#b8bcc4)]",
                )}
              />
            ))}
          </div>
          <p className="text-xs leading-snug text-[var(--ds-text-muted)]">
            {busy} belegt, {Math.max(0, value - busy)} frei. Laufende Aufgaben behalten ihren Platz.
          </p>
          {failed ? <Hint tone="bad">Das konnte nicht gespeichert werden.</Hint> : null}
          <Button variant="secondary" className="w-full" disabled={saving || value === current} onClick={() => void onSave(value).then((ok) => setFailed(!ok))}>
            <Save className="h-4 w-4" />
            Speichern
          </Button>
        </>
      )}
    </Pane>
  );
}
