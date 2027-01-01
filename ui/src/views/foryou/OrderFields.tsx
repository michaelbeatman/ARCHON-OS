/** Auftrag und „Aufwand & Steuerung“ in der Freigabe, aufgebaut wie das Aufgabenfenster im Kanban. */

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Button, Hint } from "@/components/ui";
import { saveOrder, type ForYouGate, type OrderForm } from "@/lib/api/forYou";
import { cn } from "@/lib/cn";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { parseEuro } from "@/views/operations/newTaskModel";
import { errorText } from "./errorText";

export function OrderFields({
  taskId,
  form,
  onDirty,
  onSaved,
}: {
  taskId: string;
  form: OrderForm;
  onDirty: (dirty: boolean) => void;
  onSaved: (gate: ForYouGate) => void;
}) {
  const start = { prompt: form.prompt, model: form.model, cost: form.max_cost_eur.toFixed(2).replace(".", ","), minutes: String(form.minutes) };
  const [draft, setDraft] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(start);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const cost = parseEuro(draft.cost);
  const minutes = /^\d+$/.test(draft.minutes) ? Number(draft.minutes) : 0;
  const costOk = cost !== null && cost >= 0.01 && cost <= form.cost_limit;
  const minutesOk = minutes >= 1 && minutes <= form.minutes_limit;
  const patch = (change: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...change }));

  const save = async () => {
    if (!costOk) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await saveOrder(taskId, { prompt: draft.prompt, model: draft.model.trim(), max_cost_eur: cost, minutes }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 @2xl:grid-cols-[minmax(0,1fr)_280px]">
      <section className="min-w-0">
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold">Auftrag</h3>
          {editing ? null : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
            >
              <Pencil className="h-3 w-3" />
              Ändern
            </button>
          )}
        </div>
        {editing ? (
          <textarea
            autoFocus
            rows={12}
            maxLength={20000}
            value={draft.prompt}
            aria-label="Auftrag"
            onChange={(e) => patch({ prompt: e.target.value })}
            className={cn(FIELD_CLASS, "h-auto! resize-y py-2.5! leading-relaxed")}
          />
        ) : (
          <div className="max-h-[420px] overflow-y-auto rounded-[10px] border border-[var(--ds-border)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">{draft.prompt}</div>
        )}
      </section>

      <section className="flex flex-col gap-3.5 self-start rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
        <h3 className="text-[13px] font-semibold">Aufwand & Steuerung</h3>
        <TaskField label="Kostenlimit in €" htmlFor="order-cost" hint={`Höchstens ${form.cost_limit} €`}>
          <input id="order-cost" inputMode="decimal" value={draft.cost} aria-invalid={!costOk} onChange={(e) => patch({ cost: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        <TaskField label="Zeitlimit in Minuten" htmlFor="order-minutes" hint={`Höchstens ${form.minutes_limit}, danach bricht Archon ab`}>
          <input id="order-minutes" inputMode="numeric" value={draft.minutes} aria-invalid={!minutesOk} onChange={(e) => patch({ minutes: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        <TaskField label="Modell" htmlFor="order-model">
          <input id="order-model" maxLength={120} value={draft.model} placeholder="Automatisch" onChange={(e) => patch({ model: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {dirty ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(start)}>
              Verwerfen
            </Button>
            <Button size="sm" variant="primary" disabled={busy || !costOk || !minutesOk || !draft.prompt.trim()} onClick={() => void save()}>
              {busy ? "Speichere …" : "Speichern"}
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
