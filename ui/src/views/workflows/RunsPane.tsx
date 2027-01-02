/** Läufe: was auf dich wartet zuerst, dann läuft, fehlgeschlagen, fertig. Rechts der gewählte Lauf. */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, CirclePause, CirclePlay, CircleSlash, CircleX, Hourglass, ListChecks, Play, RotateCcw, Search } from "lucide-react";
import { Button, Chip, EmptyState, Fold, Hint, IconTile, Input, ListRow, Pane, Select, type Tone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { goTo } from "@/lib/navigate";
import type { ChatProfile } from "@/views/chatProfiles";
import { getChatProfiles } from "@/views/chatProfiles";
import { HarnessChanges } from "./HarnessChanges";
import type { TemplateRunPayload, WorkflowCheckpoint, WorkflowRun, WorkflowRunSummary, WorkflowTemplate } from "./contracts";
import { reasonSentence, restartInputs, runGroup, runName, runSteps, runSubline, type RunGroup, type RunStep, type StepMark } from "./runText";
import { shortTitle } from "./templateText";
import type { useWorkflowRuns } from "./useWorkflowRuns";

type RunsState = ReturnType<typeof useWorkflowRuns>;

const GROUPS: ReadonlyArray<{ id: RunGroup; label: string; chip: string; tone: Tone; icon: ReactNode }> = [
  { id: "waiting", label: "Wartet auf dich", chip: "wartet", tone: "warn", icon: <CirclePause className="text-amber-700 dark:text-amber-300" /> },
  { id: "running", label: "Läuft gerade", chip: "läuft", tone: "neutral", icon: <CirclePlay /> },
  { id: "failed", label: "Fehlgeschlagen", chip: "Fehler", tone: "bad", icon: <CircleX className="text-red-700 dark:text-red-300" /> },
  { id: "done", label: "Fertig", chip: "fertig", tone: "ok", icon: <CircleCheck className="text-emerald-700 dark:text-emerald-300" /> },
];

const MARKS: Record<StepMark, { icon: ReactNode; label: string }> = {
  done: { icon: <CircleCheck className="text-emerald-700 dark:text-emerald-300" />, label: "" },
  failed: { icon: <CircleX className="text-red-700 dark:text-red-300" />, label: "" },
  waiting: { icon: <CirclePause className="text-amber-700 dark:text-amber-300" />, label: "wartet auf dich" },
  running: { icon: <CirclePlay />, label: "läuft" },
  skipped: { icon: <CircleSlash className="text-[var(--ds-text-muted)]" />, label: "übersprungen" },
  open: { icon: <Hourglass className="text-[var(--ds-text-muted)]" />, label: "noch nicht dran" },
};

const euro = (value: number | undefined) =>
  `${(value ?? 0).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: (value ?? 0) > 0 && (value ?? 0) < 0.1 ? 4 : 2 })} €`;

function StepRow({ step, who, runId }: { step: RunStep; who: string; runId: string }) {
  const [open, setOpen] = useState(false);
  const mark = MARKS[step.mark];
  const text = step.error || step.result;
  return (
    <li className="py-2">
      <button
        type="button"
        disabled={!text}
        aria-expanded={text ? open : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cn("flex w-full items-center gap-2.5 text-left text-[13px] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0", text && "cursor-pointer hover:underline")}
      >
        {mark.icon}
        <span className="min-w-0 flex-1">{step.title}</span>
        <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{mark.label || who}</span>
      </button>
      {open && text ? <p className="mt-2 max-h-72 overflow-y-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-[12.5px] leading-relaxed break-words whitespace-pre-wrap select-text">{text}</p> : null}
      {step.hasChanges ? <div className="mt-2"><HarnessChanges runId={runId} nodeId={step.id} /></div> : null}
    </li>
  );
}

/** Ohne `onResume` gibt es zu dem Zwischenstand keinen Lauf, der weitergehen könnte: dann kein Knopf. */
function CheckpointRow({ item, busy, onResume }: { item: WorkflowCheckpoint; busy: boolean; onResume?: () => void }) {
  return (
    <li className="flex items-center gap-3 py-2 text-[13px]">
      <span className="min-w-0 flex-1">
        Schritt {item.current_step ?? 0} von {item.total_steps || "?"}
        <span className="block truncate text-xs text-[var(--ds-text-muted)]" title={item.checkpoint_id}>
          {[item.pause_reason, longWhen(toMillis(item.updated_at ?? item.created_at))].filter(Boolean).join(", ")}
        </span>
      </span>
      {onResume ? (
        <Button size="sm" variant="secondary" disabled={busy} onClick={onResume}>
          Weitermachen
        </Button>
      ) : null}
    </li>
  );
}

function RunPane({
  run,
  summary,
  template,
  people,
  aliases,
  state,
  starting,
  onRestart,
}: {
  run: WorkflowRun;
  summary?: WorkflowRunSummary;
  template?: WorkflowTemplate;
  people: ReadonlyArray<ChatProfile>;
  aliases: Readonly<Record<string, string>>;
  state: RunsState;
  starting: boolean;
  onRestart: (template: WorkflowTemplate, payload: TemplateRunPayload) => void;
}) {
  const steps = useMemo(() => runSteps(run), [run]);
  const group = runGroup(run.status);
  const failedAt = steps.findIndex((s) => s.mark === "failed");
  const waitingAt = steps.findIndex((s) => s.mark === "waiting");
  const next = failedAt >= 0 ? failedAt : steps.findIndex((s) => s.mark !== "done" && s.mark !== "skipped");
  const failed = steps[failedAt];
  const suspended = (run.status ?? "").toLowerCase() === "suspended";
  const busy = state.busyKey === `run:${run.run_id}` || state.busyKey === `suspended:${run.run_id}`;
  const points = state.checkpoints.filter((c) => c.workflow_id === run.run_id || c.workflow_id === run.workflow_id);
  const name = runName(summary ?? { run_id: run.run_id, workflow_id: run.workflow_id, title: run.dag?.title, topic: run.dag?.inputs?.find((i) => i.value)?.value }, template && shortTitle(template));
  const whoOf = (step: RunStep) => {
    if (step.node.type === "gate") return "du";
    const id = String(step.node.agent_id ?? "");
    const person = people.find((p) => p.id === (aliases[id] ?? id));
    return step.node.type === "agent" || step.node.type === "research" ? person?.person_name || person?.name || "Archon" : "";
  };
  const resume = () => void (suspended ? state.resumeSuspended(run.run_id) : state.resumeRun(run.run_id));

  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <div>
          <h2 className="text-[17px] leading-snug font-semibold">{name}</h2>
          <p className="mt-0.5 text-xs text-[var(--ds-text-muted)]">
            Gestartet {longWhen(toMillis(run.created_at))} · Kosten {euro(run.total_cost_eur)}
          </p>
        </div>
        {state.resumeOutcome ? <Hint tone={state.resumeOutcome.progressed ? "ok" : "warn"}>{state.resumeOutcome.message}</Hint> : null}
        {state.actionError ? <Hint tone="bad">{state.actionError.message}</Hint> : null}
        {failed ? (
          <Hint tone="bad">
            <b className="font-semibold">Schritt {failedAt + 1} ist fehlgeschlagen</b>
            <br />
            {reasonSentence(failed.error)}
          </Hint>
        ) : group === "failed" ? (
          <Hint tone="bad">Der Lauf wurde abgebrochen, ohne dass ein Schritt einen Grund genannt hat.</Hint>
        ) : null}
        {group === "waiting" && waitingAt >= 0 ? (
          <Hint tone="warn" icon={<CircleAlert />}>
            Schritt {waitingAt + 1} wartet auf deine Entscheidung.
          </Hint>
        ) : null}
        <ol className="divide-y divide-[var(--ds-border)]">
          {steps.map((step) => (
            <StepRow key={step.id} step={step} who={whoOf(step)} runId={run.run_id} />
          ))}
        </ol>
        {steps.length === 0 ? <p className="text-[13px] text-[var(--ds-text-muted)]">Zu diesem Lauf sind keine Schritte gespeichert.</p> : null}
        <Fold label={points.length ? `Zwischenstände (${points.length}), technische Details` : "Technische Details"}>
          <div className="space-y-3">
            {points.length ? (
              <ul className="divide-y divide-[var(--ds-border)]">
                {points.map((c) => (
                  <CheckpointRow
                    key={c.checkpoint_id}
                    item={c}
                    busy={busy || state.busyKey === `cp:${c.checkpoint_id}`}
                    onResume={group === "done" || group === "waiting" ? undefined : () => void state.resumeCheckpoint(c.checkpoint_id).then(resume)}
                  />
                ))}
              </ul>
            ) : null}
            <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-y-1 text-xs [&_dd]:break-all [&_dd]:select-all [&_dt]:text-[var(--ds-text-muted)]">
              <dt>Kennung</dt>
              <dd>{run.run_id}</dd>
              <dt>Vorlage</dt>
              <dd>{run.workflow_id}</dd>
              <dt>Zustand</dt>
              <dd>{run.status}</dd>
              <dt>Zuletzt</dt>
              <dd>{longWhen(toMillis(run.updated_at))}</dd>
              {failed?.error ? (
                <>
                  <dt>Meldung</dt>
                  <dd>{failed.error}</dd>
                </>
              ) : null}
            </dl>
          </div>
        </Fold>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        {template ? (
          <Button variant="secondary" disabled={starting} title="Startet einen neuen Lauf mit denselben Angaben" onClick={() => onRestart(template, { inputs: restartInputs(run, template), execute: true })}>
            <RotateCcw className="h-4 w-4" />
            {starting ? "Starte …" : "Neu starten"}
          </Button>
        ) : null}
        {group === "waiting" && !suspended ? (
          <Button variant="primary" onClick={() => goTo("/app/operations?tab=foryou")}>
            Zur Freigabe
          </Button>
        ) : group !== "done" ? (
          <Button variant="primary" disabled={busy || steps.length === 0} title="Fertige Schritte laufen nicht noch einmal" onClick={resume}>
            <Play className="h-4 w-4" />
            {busy ? "Setze fort …" : next >= 0 ? `Ab Schritt ${next + 1} weiter` : "Weiter"}
          </Button>
        ) : null}
      </div>
    </Pane>
  );
}

export interface RunsPaneProps {
  head: ReactNode;
  state: RunsState;
  templates: ReadonlyArray<WorkflowTemplate>;
  aliases: Readonly<Record<string, string>>;
  starting: boolean;
  onRestart: (template: WorkflowTemplate, payload: TemplateRunPayload) => void;
}

export function RunsPane({ head, state, templates, aliases, starting, onRestart }: RunsPaneProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RunGroup | "all">("all");
  const [people, setPeople] = useState<ChatProfile[]>([]);
  useEffect(() => void getChatProfiles().then(setPeople), []);

  const tplOf = (id?: string) => templates.find((t) => t.id === id);
  const nameOf = (run: WorkflowRunSummary) => {
    const tpl = tplOf(run.workflow_id);
    return runName(run, tpl && shortTitle(tpl));
  };
  const needle = query.trim().toLowerCase();
  const shown = state.runs.filter((r) => (filter === "all" || runGroup(r.status) === filter) && (!needle || `${nameOf(r)} ${r.run_id}`.toLowerCase().includes(needle)));
  const groups = GROUPS.map((g) => ({ ...g, runs: shown.filter((r) => runGroup(r.status) === g.id) })).filter((g) => g.runs.length > 0);
  const firstId = groups[0]?.runs[0]?.run_id;
  const { detailId, openDetail, detail } = state;

  useEffect(() => {
    if (!detailId && firstId) void openDetail(firstId);
  }, [detailId, firstId, openDetail]);

  const orphans = state.checkpoints.filter((c) => !state.runs.some((r) => r.run_id === c.workflow_id || r.workflow_id === c.workflow_id));

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex items-center gap-2">
          <span className="w-[210px]">
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Lauf suchen" aria-label="Lauf suchen" leadingIcon={<Search className="h-4 w-4" />} />
          </span>
          <Select aria-label="Zustand" value={filter} onChange={(e) => setFilter(e.target.value as RunGroup | "all")}>
            <option value="all">Alle</option>
            {GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </Select>
        </span>
      </div>
      {state.error ? <Hint tone="bad">{state.error.message}</Hint> : null}
      {state.cpError ? <Hint tone="warn">Zwischenstände: {state.cpError.message}</Hint> : null}

      {!state.isLoading && state.runs.length === 0 && !state.error ? (
        <EmptyState icon={<ListChecks className="h-4 w-4" />} title="Noch kein Lauf" description="Starte unter „Vorlagen“ einen Ablauf, dann siehst du hier jeden Schritt." />
      ) : (
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
          <div className="min-h-0 space-y-4 lg:overflow-y-auto lg:pr-1">
            {groups.map((g) => (
              <section key={g.id} className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--ds-text-muted)]">{g.label}</h3>
                {g.runs.map((run) => (
                  <ListRow
                    key={run.run_id}
                    title={nameOf(run)}
                    sub={runSubline(run, longWhen(toMillis(run.updated_at ?? run.created_at)))}
                    lead={<IconTile>{g.icon}</IconTile>}
                    trail={g.id === "done" ? <span className="text-xs text-[var(--ds-text-muted)]">{run.status === "completed" ? euro(run.total_cost_eur) : "abgebrochen"}</span> : <Chip tone={g.tone}>{g.chip}</Chip>}
                    selected={run.run_id === detailId}
                    onClick={() => {
                      state.setResumeOutcome(null);
                      state.setActionError(null);
                      void openDetail(run.run_id);
                    }}
                  />
                ))}
              </section>
            ))}
            {state.isLoading && state.runs.length === 0 ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Lade …</p> : null}
            {!state.isLoading && groups.length === 0 ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Kein Lauf passt zu Suche und Filter.</p> : null}
            {state.hasOlder ? (
              <Button variant="secondary" size="sm" disabled={state.isLoading} onClick={state.loadOlder}>
                Ältere Läufe zeigen
              </Button>
            ) : null}
            {orphans.length ? (
              <Fold label={`Andere Zwischenstände (${orphans.length})`}>
                <ul className="divide-y divide-[var(--ds-border)]">
                  {orphans.map((c) => (
                    <CheckpointRow key={c.checkpoint_id} item={c} busy={false} />
                  ))}
                </ul>
              </Fold>
            ) : null}
          </div>
          {state.detailError ? (
            <Hint tone="bad">{state.detailError.message}</Hint>
          ) : detail ? (
            <RunPane
              key={detail.run_id}
              run={detail}
              summary={state.runs.find((r) => r.run_id === detail.run_id)}
              template={tplOf(detail.workflow_id)}
              people={people}
              aliases={aliases}
              state={state}
              starting={starting}
              onRestart={onRestart}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
