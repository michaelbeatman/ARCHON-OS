/**
 * Reine Logik fuer das Aufgabenfenster: Entscheidungs-Anzeige, Berichtspfad,
 * Projekt-Bruecke (Obsidian), Archiv-Kopie, Feedback, Chat-Fallback und
 * Governance-Metadaten. Bewusst frei von React und Alias-Importen, damit
 * `node --test` die Funktionen direkt laden kann.
 */

export type TaskRecord = Record<string, unknown>;

/** Meta-Patch fuer `POST /api/operations/kanban/meta` (kind=task). */
export interface TaskMetaPatch {
  due?: string;
  clear_due?: boolean;
  tags?: string[];
  soul_mode?: string;
  reasoning_effort?: string;
  tool_preset?: string;
  token_budget?: string | number;
  require_hitl?: boolean;
}

/* ------------------------------------------------------------------ *
 * Entscheidungs-Panel
 * ------------------------------------------------------------------ */

const DECISION_TYPE_LABELS: Record<string, string> = {
  delegation_review: "Delegation prüfen",
  synthesis_freigabe: "Synthese freigeben",
  mission_freigabe: "Mission freigeben",
  permission_gate: "Rechte freigeben",
  workflow_hitl_gate: "Workflow-Freigabe",
  boardroom_no_consensus: "Boardroom-Entscheid",
};

export function decisionTypeLabel(typ: unknown): string {
  const raw = String(typ ?? "").trim();
  return DECISION_TYPE_LABELS[raw] ?? (raw || "—");
}

export function decisionStatusLabel(status: unknown): string {
  const raw = String(status ?? "offen").trim().toLowerCase();
  if (raw === "offen" || !raw) return "offen";
  if (raw === "freigegeben" || raw === "approved") return "freigegeben";
  return raw;
}

export function isDecisionOpen(decision: TaskRecord | null | undefined): boolean {
  if (!decision) return false;
  return decisionStatusLabel(decision.status) === "offen";
}

export interface DecisionMetaLine {
  typeLabel: string;
  refId: string;
  decidedBy: string;
  decidedAt: string;
}

export function decisionMeta(dec: TaskRecord): DecisionMetaLine {
  return {
    typeLabel: decisionTypeLabel(dec.typ),
    refId: String(dec.ref_id ?? "").trim(),
    decidedBy: String(dec.entschieden_von ?? "").trim(),
    decidedAt: String(dec.entschieden_am ?? "").trim().replace("T", " ").slice(0, 16),
  };
}

export function decisionSummary(dec: TaskRecord): string {
  const text = String(dec.kurzfassung ?? "").trim();
  return text || "(keine Kurzfassung hinterlegt)";
}

/* ------------------------------------------------------------------ *
 * Bericht-Reader (Entscheidung)
 * ------------------------------------------------------------------ */

export interface ReportPath {
  /** Pfad relativ zum Projektordner, z. B. `03_Endprodukte/report.html`. */
  rel: string;
  /** `true`, wenn die geladene Datei als HTML gerendert werden darf. */
  isHtml: boolean;
  fileName: string;
}

/**
 * Leitet aus `decision.dossier` den Projektdatei-Pfad ab (Legacy-Regel):
 * Ordner `03_Endprodukte` bevorzugt, sonst `01_Zwischenberichte`; `.pdf` wird
 * auf die gleichnamige `.html`-Fassung abgebildet.
 */
export function resolveReportPath(dossier: unknown): ReportPath | null {
  const raw = String(dossier ?? "").trim();
  if (!raw || raw.endsWith("/")) return null;
  const fileName = raw.split("/").filter(Boolean).pop() ?? "";
  if (!fileName) return null;
  const subfolder = raw.includes("03_Endprodukte") ? "03_Endprodukte" : "01_Zwischenberichte";
  const target = /\.pdf$/i.test(fileName) ? fileName.replace(/\.pdf$/i, ".html") : fileName;
  return {
    rel: `${subfolder}/${target}`,
    isHtml: /\.html?$/i.test(target),
    fileName: target,
  };
}

/* ------------------------------------------------------------------ *
 * Projekt-Bruecke (Obsidian)
 * ------------------------------------------------------------------ */

export interface ProjectFileEntry {
  path?: string;
  name?: string;
  dir?: string;
  size?: number;
}

/** Hauptdokument: erst `03_Endprodukte/*`, dann `PROJEKT.md`, dann die erste Datei. */
export function resolveMainProjectFile(files: readonly ProjectFileEntry[] | null | undefined): string | null {
  const list = Array.isArray(files) ? files : [];
  const paths = list.map((entry) => String(entry?.path ?? "").trim()).filter(Boolean);
  if (paths.length === 0) return null;
  return (
    paths.find((path) => path.startsWith("03_Endprodukte/")) ??
    paths.find((path) => path === "PROJEKT.md") ??
    paths[0] ??
    null
  );
}

export function obsidianOpenUri(obsidian: unknown, vault = "obsidian_vault"): string | null {
  const rel = String(obsidian ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!rel) return null;
  const cleanRel = rel.toLowerCase().endsWith(".md") ? rel : `${rel}/PROJEKT.md`;
  return `obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(cleanRel)}`;
}

/* ------------------------------------------------------------------ *
 * Archiv: Kopie nach To-Do
 * ------------------------------------------------------------------ */

export function isArchivedStatus(status: unknown): boolean {
  return String(status ?? "").trim().toLowerCase() === "archived";
}

/** Payload fuer `POST /api/operations/kanban/tasks` — Vollkopie aller Felder. */
export function buildClonePayload(task: TaskRecord): Record<string, unknown> {
  const title = String(task.title ?? task.id ?? "").trim();
  return {
    title: `${title} (Kopie)`,
    body: String(task.body ?? ""),
    column: "todo",
    priority: task.priority ?? 0,
    assignee: task.assignee || null,
    model_override: task.model_override || null,
    provider_override: task.provider_override || null,
    soul_mode: task.soul_mode || null,
    reasoning_effort: task.reasoning_effort || null,
    tool_preset: task.tool_preset || null,
    token_budget: task.token_budget || null,
    cost_limit_usd: task.cost_limit_usd || null,
    require_hitl: Boolean(task.require_hitl),
    due_date: task.due_date || null,
    cron_schedule: task.cron_schedule || null,
  };
}

/* ------------------------------------------------------------------ *
 * Human-Feedback
 * ------------------------------------------------------------------ */

export interface FeedbackEntry {
  score?: number;
  auto_eval_case_id?: string;
  comment?: string;
  corrected_text?: string;
}

export interface FeedbackStatus {
  kind: "none" | "positive" | "negative";
  label: string;
}

export function latestFeedback(feedbacks: readonly FeedbackEntry[] | null | undefined): FeedbackEntry | null {
  const list = Array.isArray(feedbacks) ? feedbacks : [];
  return list[0] ?? null;
}

export function feedbackStatus(feedbacks: readonly FeedbackEntry[] | null | undefined): FeedbackStatus {
  const latest = latestFeedback(feedbacks);
  if (!latest) return { kind: "none", label: "Noch nicht bewertet" };
  if (Number(latest.score ?? 0) > 0) return { kind: "positive", label: "Positiv bewertet" };
  const caseId = String(latest.auto_eval_case_id ?? "").trim() || "Testfall";
  return { kind: "negative", label: `Mangelhaft gemeldet (${caseId})` };
}

export function buildFeedbackPayload(input: {
  taskId: string;
  agentId?: unknown;
  taskPrompt?: unknown;
  score: 1 | -1;
  comment?: string;
  correction?: string;
  source?: string;
}): Record<string, unknown> {
  const agent = String(input.agentId ?? "").trim() || "default";
  const comment = String(input.comment ?? "").trim();
  const correction = String(input.correction ?? "").trim();
  return {
    task_id: input.taskId,
    agent_id: agent,
    score: input.score,
    ...(comment ? { comment } : {}),
    ...(correction ? { corrected_text: correction } : {}),
    task_prompt: String(input.taskPrompt ?? ""),
    source: input.source || "kanban_modal",
  };
}

/* ------------------------------------------------------------------ *
 * Ergebnis-Fallback aus der Chat-Session
 * ------------------------------------------------------------------ */

export interface ChatSessionLike {
  id?: string;
  title?: string;
}

export interface ChatMessageLike {
  role?: string;
  content?: string;
}

/** Sucht die Session zur Aufgabe: Agenten-Suffix in der ID + Titel-Prefix. */
export function matchChatSession(
  sessions: readonly ChatSessionLike[] | null | undefined,
  task: { title?: unknown; assignee?: unknown },
): ChatSessionLike | null {
  const list = Array.isArray(sessions) ? sessions : [];
  const title = String(task.title ?? "").trim();
  const assignee = String(task.assignee ?? "").trim();
  if (!title) return null;
  return (
    list.find((session) => {
      const id = String(session?.id ?? "");
      const sessionTitle = String(session?.title ?? "");
      if (assignee && !id.endsWith(`_${assignee}`)) return false;
      if (!sessionTitle) return false;
      return title.startsWith(sessionTitle) || sessionTitle.startsWith(title.slice(0, 30));
    }) ?? null
  );
}

export function lastAssistantContent(messages: readonly ChatMessageLike[] | null | undefined): string | null {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const message = list[i];
    if (message?.role !== "assistant") continue;
    const content = String(message.content ?? "").trim();
    if (content) return content;
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Governance (Sidecar-Metadaten)
 * ------------------------------------------------------------------ */

export interface GovernanceDraft {
  soul_mode: string;
  reasoning_effort: string;
  tool_preset: string;
  token_budget: string;
  require_hitl: boolean;
}

export function governanceDraft(task: TaskRecord): GovernanceDraft {
  const tokenBudget = task.token_budget;
  return {
    soul_mode: String(task.soul_mode ?? "").trim() || "compact",
    reasoning_effort: String(task.reasoning_effort ?? "").trim(),
    tool_preset: String(task.tool_preset ?? "").trim() || "standard",
    token_budget: tokenBudget === null || tokenBudget === undefined ? "" : String(tokenBudget),
    require_hitl: Boolean(task.require_hitl),
  };
}

/** Payload fuer `POST /api/operations/kanban/meta` (kind=task). */
export function buildGovernanceMeta(draft: GovernanceDraft): TaskMetaPatch {
  return {
    soul_mode: draft.soul_mode,
    reasoning_effort: draft.reasoning_effort,
    tool_preset: draft.tool_preset === "standard" ? "" : draft.tool_preset,
    token_budget: draft.token_budget.trim(),
    require_hitl: Boolean(draft.require_hitl),
  };
}

export function governanceDirty(draft: GovernanceDraft, task: TaskRecord): boolean {
  return JSON.stringify(buildGovernanceMeta(draft)) !== JSON.stringify(buildGovernanceMeta(governanceDraft(task)));
}
