/** Ereignisse, die Abläufe auslösen können, und die Regeln dafür. */

import { useState } from "react";
import { ChevronRight, RotateCcw, Send } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Select, TextLink } from "@/components/ui";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import type { EventPolicy, WorkflowEvent } from "./contracts-schedule";
import { EVENT_STATUS, eventTitle, sourceName } from "./scheduleText";
import type { useWorkflowSchedules } from "./useWorkflowSchedules";

type State = ReturnType<typeof useWorkflowSchedules>;

const RULES = [
  { id: "allow", label: "Erlaubt" },
  { id: "require_hitl", label: "Nachfragen" },
  { id: "deny", label: "Gesperrt" },
] as const;

const TARGETS: Record<string, string> = { workflow: "Abläufe", treasury: "Geld", comms: "Nachrichten", system: "Technik" };

function EventRow({ event, busy, scheduleName, onReplay, onOpenRun }: { event: WorkflowEvent; busy: boolean; scheduleName: (id: string) => string; onReplay: () => void; onOpenRun: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const runs = event.triggered_run_ids ?? [];
  const plans = event.matched_schedule_ids ?? [];
  const hasPayload = Boolean(event.payload && Object.keys(event.payload).length);
  return (
    <li className="rounded-[10px] bg-[var(--ds-bg-subtle)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-left text-[13.5px]">
        <span className="min-w-0 flex-1 truncate">{eventTitle(event)}</span>
        <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{longWhen(toMillis(event.created_at))}</span>
        <Chip className="bg-[var(--ds-bg-surface)]!">{EVENT_STATUS[event.status ?? ""] ?? event.status}</Chip>
        <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-90")} />
      </button>
      {open ? (
        <div className="space-y-2 px-3.5 pb-3 text-[13px]">
          {event.summary ? <p className="leading-relaxed select-text">{event.summary}</p> : null}
          {plans.length ? <p>Passender Zeitplan: {plans.map(scheduleName).join(", ")}</p> : null}
          {runs.map((id) => (
            <TextLink key={id} onClick={() => onOpenRun(id)}>
              Lauf ansehen
            </TextLink>
          ))}
          {hasPayload ? <pre className="max-h-40 overflow-auto rounded-[8px] bg-[var(--ds-bg-surface)] p-2.5 text-xs">{JSON.stringify(event.payload, null, 2)}</pre> : null}
          <div className="flex items-end justify-between gap-3">
            <p className="min-w-0 text-xs break-all text-[var(--ds-text-muted)] select-text">
              {[event.event_type, event.id, event.correlation_id, event.hitl_decision_id && `Freigabe ${event.hitl_decision_id}`].filter(Boolean).join(" · ")}
            </p>
            <Button size="sm" variant="secondary" disabled={busy} onClick={onReplay}>
              <RotateCcw className="h-3.5 w-3.5" />
              {busy ? "Läuft …" : "Erneut zustellen"}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function EventList({ state, onEmit, onOpenRun }: { state: State; onEmit: () => void; onOpenRun: (id: string) => void }) {
  const [onlyTriggered, setOnlyTriggered] = useState(false);
  const [max, setMax] = useState(8);
  const shown = state.events.filter((e) => !onlyTriggered || (e.triggered_run_ids ?? []).length > 0 || e.status === "triggered");
  const scheduleName = (id: string) => state.schedules.find((s) => s.id === id)?.title || id;
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold text-[var(--ds-text-muted)]">Ereignisse</h3>
        <span className="ml-auto flex items-center gap-2">
          <Select
            aria-label="Ereignisse filtern"
            value={onlyTriggered ? "triggered" : state.eventSource}
            onChange={(e) => {
              const triggered = e.target.value === "triggered";
              setOnlyTriggered(triggered);
              state.setEventSource(triggered ? "all" : e.target.value);
            }}
          >
            <option value="all">Alle</option>
            <option value="triggered">Nur ausgelöste</option>
            {state.eventSources.map((source) => (
              <option key={source} value={source}>
                {sourceName(source)}
              </option>
            ))}
          </Select>
          <Button variant="secondary" onClick={onEmit}>
            <Send className="h-4 w-4" />
            Ereignis auslösen
          </Button>
        </span>
      </div>
      {state.eventsError ? <Hint tone="bad">{state.eventsError.message}</Hint> : null}
      {state.verdict ? <Hint tone={{ success: "ok", warning: "warn", danger: "bad", info: "neutral" }[state.verdict.tone] as "ok" | "warn" | "bad" | "neutral"}>{state.verdict.message}</Hint> : null}
      <ul className="space-y-2">
        {shown.slice(0, max).map((event) => (
          <EventRow key={event.id} event={event} busy={state.isReplaying === event.id} scheduleName={scheduleName} onReplay={() => void state.replayEvent(event.id)} onOpenRun={onOpenRun} />
        ))}
      </ul>
      {shown.length === 0 && !state.eventsError ? (
        <p className="py-3 text-[13px] text-[var(--ds-text-muted)]">{state.isLoadingEvents ? "Lade …" : onlyTriggered ? "Noch kein Ereignis hat einen Ablauf gestartet." : "Noch kein Ereignis."}</p>
      ) : null}
      {shown.length > max ? <TextLink onClick={() => setMax(max + 30)}>Weitere zeigen</TextLink> : null}
    </section>
  );
}

function RuleForm({ state }: { state: State }) {
  const [rule, setRule] = useState({ source: "", target: "workflow", policy: "allow", max: "20", note: "" });
  const count = Number(rule.max);
  const ok = rule.source.trim() !== "" && Number.isInteger(count) && count >= 1 && count <= 100_000;
  const pick = (next: Partial<typeof rule>) => {
    const merged = { ...rule, ...next };
    const saved = state.policies.find((p) => p.source === merged.source.trim().toLowerCase() && p.target === merged.target);
    setRule(saved && ("source" in next || "target" in next) ? { ...merged, policy: saved.policy, max: String(saved.max_per_min ?? 20), note: saved.updated_at ? (saved.note ?? "") : "" } : merged);
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TaskField label="Quelle" htmlFor="wf-rule-source">
          <Input id="wf-rule-source" list="wf-rule-sources" value={rule.source} placeholder="z. B. n8n" onChange={(e) => pick({ source: e.target.value })} />
          <datalist id="wf-rule-sources">
            {state.eventSources.map((source) => (
              <option key={source} value={source} />
            ))}
          </datalist>
        </TaskField>
        <TaskSelect id="wf-rule-target" label="Ziel" value={rule.target} options={[...state.policyTargets.map((id) => ({ id, label: TARGETS[id] ?? id })), { id: "all", label: "Alles" }]} onChange={(target) => pick({ target })} />
        <TaskSelect id="wf-rule-policy" label="Regel" value={rule.policy} options={RULES} onChange={(policy) => pick({ policy })} />
        <TaskField label="Höchstens je Minute" htmlFor="wf-rule-max">
          <Input id="wf-rule-max" inputMode="numeric" value={rule.max} onChange={(e) => pick({ max: e.target.value })} />
        </TaskField>
      </div>
      <TaskField label="Notiz" htmlFor="wf-rule-note">
        <Input id="wf-rule-note" value={rule.note} onChange={(e) => pick({ note: e.target.value })} />
      </TaskField>
      <div className="flex justify-end">
        <Button variant="secondary" disabled={!ok || state.isSavingPolicy} onClick={() => void state.savePolicy({ source: rule.source.trim(), target: rule.target, policy: rule.policy, max_per_min: count, note: rule.note.trim() })}>
          Regel speichern
        </Button>
      </div>
    </div>
  );
}

export function RuleTable({ state }: { state: State }) {
  const targets = state.policyTargets;
  const sources = [...new Set(state.policies.map((p) => p.source))];
  const ruleOf = (source: string, target: string): EventPolicy | undefined => state.policies.find((p) => p.source === source && p.target === target);
  return (
    <Fold label="Wer darf was auslösen?">
      <div className="space-y-3">
        {state.policiesError ? <Hint tone="bad">{state.policiesError.message}</Hint> : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[13px]">
            <thead>
              <tr className="text-left text-xs text-[var(--ds-text-muted)]">
                <th className="py-1.5 pr-2 font-medium">Quelle</th>
                {targets.map((t) => (
                  <th key={t} className="px-1 py-1.5 font-medium">
                    {TARGETS[t] ?? t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => (
                <tr key={source} className="border-t border-[var(--ds-border)]">
                  <td className="py-1.5 pr-2">{sourceName(source)}</td>
                  {targets.map((target) => {
                    const rule = ruleOf(source, target);
                    return (
                      <td key={target} className="px-1 py-1.5">
                        <Select
                          aria-label={`${sourceName(source)}: ${TARGETS[target] ?? target}`}
                          title={rule?.note}
                          value={rule?.policy ?? "deny"}
                          disabled={state.isSavingPolicy}
                          onChange={(e) => void state.savePolicy({ source, target, policy: e.target.value, max_per_min: rule?.max_per_min ?? 20, note: rule?.updated_at ? rule.note : undefined })}
                          className="w-full"
                        >
                          {RULES.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </Select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Fold label="Grenze je Minute, Notiz, eigene Quelle">
          <RuleForm state={state} />
        </Fold>
      </div>
    </Fold>
  );
}
