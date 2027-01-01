/** Läufe in einfachen Worten: Gruppen, Schritte, Fehlergründe. */

import { plainOutput } from "../../lib/plainOutput.ts";
import type { TemplateNode, WorkflowNodeState, WorkflowRun, WorkflowRunSummary, WorkflowTemplate } from "./contracts";

export type RunGroup = "waiting" | "running" | "failed" | "done";

export function runGroup(status?: string): RunGroup {
  const value = (status ?? "").toLowerCase();
  if (["paused", "suspended", "awaiting_gate", "awaiting_hitl"].includes(value)) return "waiting";
  if (["running", "pending", "queued", "claimed"].includes(value)) return "running";
  if (["failed", "error", "blocked"].includes(value)) return "failed";
  return "done";
}

const withoutPlaceholders = (title: string) => title.replace(/\s*:?\s*\{\{.*?\}\}/g, "").trim();

/** „Kurzvideo: Spritpreise“ statt „wf-kurzvideo_pi-a37032“. */
export function runName(run: WorkflowRunSummary, shortTitle?: string): string {
  const flow = shortTitle || withoutPlaceholders(run.title ?? "") || run.workflow_id || run.run_id;
  return run.topic ? `${flow}: ${run.topic}` : flow;
}

export function runSubline(run: WorkflowRunSummary, when: string): string {
  const steps = run.step_count ?? 0;
  const title = withoutPlaceholders(run.current_title ?? "");
  const group = runGroup(run.status);
  let place = steps ? `${run.done_count ?? 0} von ${steps} Schritten` : "";
  if (group === "waiting" && title) place = `Wartet bei „${title}“`;
  else if (group === "failed" && run.current_step) place = `Schritt ${run.current_step} von ${steps}${title ? `, „${title}“` : ""}`;
  return [place, when].filter(Boolean).join(", ");
}

const REASONS: ReadonlyArray<[RegExp, string]> = [
  [/GLOBAL_DAILY_EUR_BUDGET|DAILY.*BUDGET|tagesbudget/i, "Das Tagesbudget war aufgebraucht."],
  [/RUN_CAP|DAG_BUDGET|NODE_BUDGET|BUDGET_EXHAUSTED|TASK_(EUR|TOKEN)_BUDGET|budget_exceeded/i, "Die Kostengrenze für diesen Lauf war erreicht."],
  [/ROLE_.*BUDGET/i, "Das Budget dieser Person war aufgebraucht."],
  [/BUDGET_NOT_REGISTERED/i, "Für diesen Schritt war kein Budget angelegt."],
  [/HOP_CAP|REPEAT_STEPS|REPLAN_CAP|TRAJECTORY/i, "Der Lauf hat zu viele Anläufe gebraucht und wurde angehalten."],
  [/timeout|timed out/i, "Der Schritt hat zu lange gedauert."],
  [/HITL_GATE|gate_rejected|abgelehnt/i, "Die Freigabe wurde abgelehnt."],
  [/hitl_decision_failed/i, "Die Freigabe konnte nicht angelegt werden."],
  [/lease_lost|kernel/i, "Der Lauf wurde unterbrochen, zum Beispiel durch einen Neustart."],
  [/fanout_branches_missing/i, "Für den Parallel-Schritt war niemand ausgewählt."],
  [/schema|json|parsed/i, "Die Antwort hatte nicht das erwartete Format."],
  [/401|403|unauthori[sz]ed|forbidden|api.?key/i, "Die Anmeldung beim Anbieter hat nicht geklappt."],
  [/429|rate.?limit/i, "Der Anbieter hat zu viele Anfragen gemeldet."],
  [/connect|network|unreachable|ECONN|resolve/i, "Der Anbieter war nicht erreichbar."],
];

/** Grund in einem Satz. Sätze vom Server bleiben stehen, Kürzel werden übersetzt. */
export function reasonSentence(raw: string): string {
  const text = raw.trim();
  if (!text) return "Der Schritt hat keinen Grund genannt.";
  const known = REASONS.find(([pattern]) => pattern.test(text));
  const isSentence = /\s/.test(text) && /[äöüß]|\b(der|die|das|nicht|kein|wurde|ist)\b/i.test(text);
  if (isSentence && text.length <= 160) return text;
  return known?.[1] ?? (isSentence ? `${text.slice(0, 157)}…` : "Der Schritt ist mit einer technischen Meldung abgebrochen.");
}

function errorOf(state?: WorkflowNodeState): string {
  const out = state?.output ?? {};
  for (const key of ["error", "reason", "error_message", "failure_reason"]) {
    if (typeof out[key] === "string" && out[key]) return plainOutput(out[key]);
  }
  const failed = ["failed", "error", "blocked"].includes((state?.status ?? "").toLowerCase());
  return failed ? plainOutput(String(out.content ?? "")) : "";
}

function resultOf(state?: WorkflowNodeState): string {
  const out = state?.output;
  if (!out) return "";
  for (const key of ["content", "summary", "result", "message", "text"]) {
    if (typeof out[key] === "string" && out[key].trim()) return plainOutput(out[key]);
  }
  return Object.keys(out).length ? JSON.stringify(out, null, 2) : "";
}

export type StepMark = "done" | "failed" | "waiting" | "running" | "skipped" | "open";

export interface RunStep {
  id: string;
  title: string;
  mark: StepMark;
  node: TemplateNode;
  error: string;
  result: string;
  /** Ein Agenten-Programm hat Dateien geändert, die sich übernehmen lassen. */
  hasChanges: boolean;
  updatedAt?: string | number;
}

function markOf(status?: string): StepMark {
  const value = (status ?? "").toLowerCase();
  if (["completed", "skipped_cached", "success"].includes(value)) return "done";
  if (["failed", "error", "blocked"].includes(value)) return "failed";
  if (/await|paused|suspended/.test(value)) return "waiting";
  if (value === "running") return "running";
  return value.startsWith("skipped") ? "skipped" : "open";
}

export function runSteps(run: WorkflowRun): RunStep[] {
  const states = run.nodes ?? {};
  const declared = (run.dag?.nodes ?? []).map((node, index) => ({ ...node, id: String(node.id ?? `step_${index + 1}`) }));
  const extra = Object.keys(states)
    .filter((id) => !declared.some((n) => n.id === id))
    .map((id): TemplateNode & { id: string } => ({ id, title: id }));
  return [...declared, ...extra].map((node) => {
    const state = states[node.id];
    const mark = markOf(state?.status);
    return {
      id: node.id,
      title: withoutPlaceholders(String(node.title ?? node.id)) || node.id,
      mark,
      node,
      error: mark === "failed" || mark === "skipped" ? errorOf(state) : "",
      result: resultOf(state),
      hasChanges: mark === "done" && typeof state?.output?.patch_path === "string",
      updatedAt: state?.updated_at,
    };
  });
}

/** Startangaben eines alten Laufs, wieder den Fragen der Vorlage zugeordnet. */
export function restartInputs(run: WorkflowRun, tpl: WorkflowTemplate): Record<string, string> {
  const answers = run.dag?.inputs ?? [];
  return Object.fromEntries(
    (tpl.inputs ?? []).flatMap((question, index) => {
      if (!question.key) return [];
      const answer = answers.find((a) => a.label === (question.label ?? question.key)) ?? answers[index];
      return [[question.key, String(answer?.value ?? question.default ?? "")]];
    }),
  );
}
