import { useState } from "react";
import { Button, Hint, Modal } from "@/components/ui";
import type { RoleBudgetEntry, RoleBudgetPolicyPayload } from "@/lib/api";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { buildBudgetPayload, draftFromEntry, type BudgetDraft } from "./budgetPayloads";

const NUMBER = /^\d*([.,]\d+)?$/;

/** Limits für eine oder mehrere Personen. Bei mehreren bleiben leere Felder unverändert. */
export function BudgetLimitModal({
  roles,
  nameOf,
  onClose,
  onSave,
}: {
  roles: RoleBudgetEntry[];
  nameOf: (role: RoleBudgetEntry) => string;
  onClose: () => void;
  onSave: (payload: RoleBudgetPolicyPayload) => Promise<boolean>;
}) {
  const single = roles.length === 1 ? roles[0] : null;
  const [draft, setDraft] = useState<BudgetDraft>(() =>
    single
      ? draftFromEntry(single)
      : { agent_id: "", daily_token_budget: "", daily_cost_limit_eur: "", monthly_cost_limit_eur: "" },
  );
  const [done, setDone] = useState<number | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const values = [draft.daily_cost_limit_eur, draft.monthly_cost_limit_eur, draft.daily_token_budget];
  const valid = values.every((v) => NUMBER.test(v.trim())) && values.some((v) => v.trim());

  const save = async () => {
    const bad: string[] = [];
    setFailed([]);
    for (const [index, role] of roles.entries()) {
      setDone(index);
      if (!(await onSave(buildBudgetPayload({ ...draft, agent_id: role.agent_id })))) bad.push(nameOf(role));
    }
    setDone(null);
    if (bad.length) setFailed(bad);
    else onClose();
  };

  const field = (key: Exclude<keyof BudgetDraft, "agent_id">, label: string, hint: string) => (
    <TaskField label={label} htmlFor={`limit-${key}`}>
      <input
        id={`limit-${key}`}
        inputMode="decimal"
        value={draft[key]}
        placeholder={single ? "" : "unverändert"}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        className={FIELD_CLASS}
      />
      <p className="mt-1 text-xs text-[var(--ds-text-muted)]">{hint}</p>
    </TaskField>
  );

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={single ? `Limit für ${nameOf(single)}` : `Limit für ${roles.length} Personen`}
      subtitle={single ? "Ist eines davon erreicht, ruht die Arbeit." : roles.map(nameOf).slice(0, 6).join(", ") + (roles.length > 6 ? " und weitere" : "")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!valid || done !== null} onClick={() => void save()}>
            {done === null ? "Speichern" : roles.length > 1 ? `${done + 1} von ${roles.length} …` : "Speichert …"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {field("daily_cost_limit_eur", "Kosten am Tag in €", "Mindestens 0,01 €")}
        {field("monthly_cost_limit_eur", "Kosten im Monat in €", "Mindestens 0,10 €")}
        {field("daily_token_budget", "Tokens am Tag", "Mindestens 1.000")}
        {failed.length ? <Hint tone="bad">Nicht gespeichert für {failed.join(", ")}.</Hint> : null}
      </div>
    </Modal>
  );
}
