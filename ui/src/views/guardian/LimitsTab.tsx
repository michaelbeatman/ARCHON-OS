import { useEffect, useMemo, useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Fold, Hint, Pane, Skeleton } from "@/components/ui";
import { apiFetch, type ConcurrencySettings, type GuardianCacheClearResponse, type GuardianConfig } from "@/lib/api";
import { cn } from "@/lib/cn";
import { TaskSwitch } from "@/views/operations/NewTaskParts";
import { CONCURRENCY_API, CONCURRENCY_MAX, CONCURRENCY_MIN } from "@/views/org/shared";
import {
  GUARDIAN_API,
  LIMIT_FIELDS,
  buildLimitDraft,
  buildLimitPayload,
  classifyError,
  errorHint,
  type LimitDraft,
  type TFn,
} from "./shared";

interface Row {
  key: string;
  label: string;
  hint: string;
  unit?: string;
}

const COSTS: ReadonlyArray<Row> = [
  { key: "daily_budget", label: "Am Tag höchstens", hint: "Für alle Agenten zusammen", unit: "$" },
  { key: "task_budget", label: "Je Aufgabe höchstens", hint: "Danach stoppt die Aufgabe", unit: "$" },
];
const RUN: ReadonlyArray<Row> = [
  { key: "max_steps_per_task", label: "Schritte je Aufgabe", hint: "Stoppt Agenten, die nicht fertig werden" },
  { key: "session_timeout_seconds", label: "Längste Laufzeit", hint: "Danach bricht die Sitzung ab", unit: "Sek" },
];
const RARE: ReadonlyArray<Row> = [
  { key: "max_context_tokens", label: "Gesprächslänge in Tokens", hint: "Was darüber liegt, wird abgeschnitten" },
  { key: "max_history_messages", label: "Nachrichten im Verlauf", hint: "Nur die letzten werden mitgeschickt" },
  { key: "cache_ttl_hours", label: "Zwischenspeicher behalten", hint: "So lange gilt ein Eintrag", unit: "Std" },
  { key: "max_cache_entries", label: "Einträge im Zwischenspeicher", hint: "Höchstens so viele" },
  { key: "watchdog_interval_seconds", label: "Prüfabstand", hint: "Wie oft der Wächter nachsieht", unit: "Sek" },
];
const PRESETS = [1, 2, 4, 5, 8, 16];
const NUMBER_CLASS =
  "w-[120px] rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-1.5 text-right text-[13px] tabular-nums";

export function LimitsTab({ t, config, loading, onSaved }: { t: TFn; config: GuardianConfig | null; loading: boolean; onSaved: () => void }) {
  const baseline = useMemo(() => buildLimitDraft(config?.limits, config?.budget), [config]);
  const [draft, setDraft] = useState<LimitDraft>(baseline);
  const [concurrency, setConcurrency] = useState<ConcurrencySettings | null>(null);
  const [slots, setSlots] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad" | "neutral"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => setDraft(baseline), [baseline]);

  const loadConcurrency = async () => {
    try {
      const res = await apiFetch<ConcurrencySettings>(CONCURRENCY_API, { timeoutMs: 10_000 });
      setConcurrency(res);
      setSlots(String(res.max_tasks));
    } catch (err) {
      setMessage({ tone: "bad", text: `Gleichzeitige Aufgaben nicht erreichbar: ${classifyError(err).message}` });
    }
  };
  useEffect(() => {
    void loadConcurrency();
  }, []);

  const limitsDirty = LIMIT_FIELDS.some((f) => draft[f.key] !== baseline[f.key]);
  const slotsDirty = concurrency !== null && slots !== String(concurrency.max_tasks);
  const slotsNumber = Number(slots);
  const slotsValid = Number.isInteger(slotsNumber) && slotsNumber >= CONCURRENCY_MIN && slotsNumber <= CONCURRENCY_MAX;
  const busy = concurrency?.active_semaphore_slots ?? 0;
  const limit = concurrency?.max_tasks ?? 0;

  const reset = () => {
    setDraft(baseline);
    setSlots(concurrency ? String(concurrency.max_tasks) : "");
    setMessage(null);
  };

  const save = async () => {
    const { payload, invalidField } = buildLimitPayload(draft);
    if (invalidField || (slotsDirty && !slotsValid)) {
      const label = [...COSTS, ...RUN, ...RARE].find((r) => r.key === invalidField)?.label ?? "Gleichzeitige Aufgaben";
      setMessage({ tone: "bad", text: `„${label}“ ist leer oder außerhalb des erlaubten Bereichs.` });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      if (limitsDirty) await apiFetch(`${GUARDIAN_API}/config`, { method: "POST", body: payload });
      if (slotsDirty) await apiFetch(CONCURRENCY_API, { method: "POST", body: { max_tasks: slotsNumber } });
      setMessage({ tone: "ok", text: "Gespeichert." });
      onSaved();
      void loadConcurrency();
    } catch (err) {
      const e = classifyError(err);
      setMessage({ tone: "bad", text: errorHint(e.kind, t) || e.message });
    }
    setSaving(false);
  };

  const clearCache = async () => {
    setConfirming(false);
    setMessage(null);
    try {
      const res = await apiFetch<GuardianCacheClearResponse>(`${GUARDIAN_API}/cache/clear`, { method: "POST", body: {} });
      if (res?.cleared) {
        setMessage({ tone: "ok", text: `${res.message || "Zwischenspeicher geleert."}${res.files?.length ? ` (${res.files.length} Dateien)` : ""}` });
        onSaved();
      } else if (res?.status === "not_configured") {
        setMessage({ tone: "neutral", text: res.message || "Es gibt noch keinen Zwischenspeicher." });
      } else {
        setMessage({ tone: "bad", text: res?.errors?.join(" · ") || res?.message || "Leeren ist fehlgeschlagen." });
      }
    } catch (err) {
      const e = classifyError(err);
      setMessage({ tone: "bad", text: errorHint(e.kind, t) || e.message });
    }
  };

  if (loading && !config) return <Skeleton className="h-64 rounded-[12px]" />;

  const row = (r: Row) => (
    <label key={r.key} className="flex items-center gap-4 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{r.label}</span>
        <span className="block text-xs text-[var(--ds-text-muted)]">{r.hint}</span>
      </span>
      <input inputMode="decimal" value={String(draft[r.key] ?? "")} onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })} className={NUMBER_CLASS} />
      <span className="w-7 text-[13px] text-[var(--ds-text-muted)]">{r.unit}</span>
    </label>
  );
  const heading = (text: string) => <h2 className="pt-1 text-[13px] font-semibold text-[var(--ds-text-muted)]">{text}</h2>;

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="min-h-0 space-y-2 lg:overflow-y-auto">
        {heading("Kosten")}
        {COSTS.map(row)}
        {heading("Lauf einer Aufgabe")}
        {RUN.map(row)}
        <div className="rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-4 py-2.5">
          <TaskSwitch
            label="Wiederholungen erkennen"
            description="Bricht gleiche Aufrufe hintereinander ab"
            checked={draft.loop_detection_enabled === true}
            onChange={(on) => setDraft({ ...draft, loop_detection_enabled: on })}
          />
        </div>
        {heading("Rechner")}
          <label className="flex items-center gap-4 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">Gleichzeitige Aufgaben</span>
              <span className="block text-xs text-[var(--ds-text-muted)]">Weitere warten in der Schlange</span>
            </span>
            <input inputMode="numeric" value={slots} onChange={(e) => setSlots(e.target.value)} className={NUMBER_CLASS} />
            <span className="w-7" />
          </label>
      </div>

      <div className="min-h-0 space-y-3 lg:overflow-y-auto">
        <Pane className="space-y-3 p-4">
          <h2 className="text-[15px] font-semibold">Gleichzeitige Aufgaben</h2>
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Belegt", busy],
              ["Frei", Math.max(0, limit - busy)],
              ["Grenze", limit],
            ].map(([label, value]) => (
              <div key={label} className="rounded-[10px] bg-[var(--ds-bg-subtle)] px-3 py-2">
                <p className="text-xs text-[var(--ds-text-muted)]">{label}</p>
                <p className="text-[18px] font-semibold tabular-nums">{concurrency ? value : "—"}</p>
              </div>
            ))}
          </div>
          <div className="flex gap-1 rounded-[10px] bg-[var(--ds-bg-subtle)] p-1" role="group" aria-label="Empfohlene Werte">
            {PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setSlots(String(n))}
                aria-pressed={slotsNumber === n}
                className={cn("flex-1 cursor-pointer rounded-[8px] py-1 text-[13px]", slotsNumber === n ? "bg-[var(--ds-bg-surface)] font-semibold shadow-sm" : "text-[var(--ds-text-muted)]")}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="text-[13px] text-[var(--ds-text-muted)]">4 bis 6 laufen auf den meisten Rechnern flüssig. Weitere Aufgaben warten in der Schlange.</p>
        </Pane>

        <Pane className="space-y-2 p-4">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[13px] font-semibold">Zwischenspeicher</h2>
              <p className="text-xs text-[var(--ds-text-muted)]">
                {String(baseline.cache_ttl_hours ?? "—")} Stunden, höchstens {String(baseline.max_cache_entries ?? "—")} Einträge
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setConfirming(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Leeren
            </Button>
          </div>
          <Fold label="Gesprächslänge und Prüfabstand">
            <div className="space-y-2 pt-2">{RARE.map(row)}</div>
          </Fold>
        </Pane>

        {message ? <Hint tone={message.tone}>{message.text}</Hint> : null}
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={reset} disabled={saving || (!limitsDirty && !slotsDirty)}>
            Zurücksetzen
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={saving || (!limitsDirty && !slotsDirty)}>
            <Check className="h-4 w-4" />
            {saving ? "Speichert …" : "Speichern"}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void clearCache()}
        title="Zwischenspeicher leeren?"
        description="Der nächste Lauf baut ihn neu auf. Das kostet zusätzliche Tokens."
        confirmLabel="Leeren"
        tone="danger"
      />
    </div>
  );
}
