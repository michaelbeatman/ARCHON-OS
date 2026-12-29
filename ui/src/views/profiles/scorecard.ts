/**
 * Scorecard — gemeinsame Auswertung für Personalakte und Agentenkader.
 *
 * Fehlt ein Messwert, bleibt er `undefined` und die Kachel sagt das. Es gibt
 * bewusst keinen Ersatzwert.
 */
import { formatCount, type TFn } from "@/views/profiles/shared";

export interface ScorecardData {
  successRate?: number;
  /** Woraus die Quote stammt: 4-Augen-Noten oder erledigte Aufgaben. */
  successBasis?: "review" | "completion";
  totalTasks?: number;
  completedTasks?: number;
  totalTokens?: number;
  totalCost?: number;
  avgCost?: number;
  llmCalls?: number;
  usageSince?: string;
  avgDurationMinutes?: number;
  feedbackRate?: number;
  feedbackCount?: number;
  autonomyRate?: number;
  learningsCount?: number;
  projects?: string[];
  recentTasks?: Array<{ title?: string; status?: string }>;
  operatorNotes?: string;
}

export function parseScorecard(raw: Record<string, unknown> | undefined): ScorecardData {
  const sc = raw ?? {};
  const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  return {
    successRate: num(sc.success_rate),
    successBasis: sc.success_basis === "review" || sc.success_basis === "completion" ? sc.success_basis : undefined,
    totalTasks: num(sc.total_tasks),
    completedTasks: num(sc.completed_tasks),
    totalTokens: num(sc.total_tokens),
    totalCost: num(sc.total_cost),
    avgCost: num(sc.avg_cost),
    llmCalls: num(sc.llm_calls),
    usageSince: typeof sc.usage_since === "string" ? sc.usage_since : undefined,
    avgDurationMinutes: num(sc.avg_duration_minutes),
    feedbackRate: num(sc.feedback_rate),
    feedbackCount: num(sc.feedback_count),
    autonomyRate: num(sc.autonomy_rate),
    learningsCount: num(sc.learnings_count),
    projects: Array.isArray(sc.projects) ? (sc.projects as string[]) : [],
    recentTasks: Array.isArray(sc.recent_tasks) ? (sc.recent_tasks as Array<{ title?: string; status?: string }>) : [],
    operatorNotes: typeof sc.operator_notes === "string" ? sc.operator_notes : "",
  };
}

export function successLabel(basis: ScorecardData["successBasis"], t: TFn): string {
  return basis === "review"
    ? t("view.agent_profiles.sc_review_score", "Prüfnote (4 Augen)")
    : t("view.agent_profiles.sc_completion", "Abschlussquote");
}

export type KpiId = "tasks" | "success" | "autonomy" | "duration" | "tokens" | "cost" | "feedback" | "learnings";

export interface ScorecardKpi {
  id: KpiId;
  label: string;
  /** `undefined` = nicht gemessen. */
  value?: string;
  hint: string;
}

const decimal = (v: number, digits: number) =>
  new Intl.NumberFormat("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
const percent = (v?: number) => (v === undefined ? undefined : `${decimal(v, 1)} %`);

function duration(minutes?: number): string | undefined {
  if (minutes === undefined) return undefined;
  if (minutes < 1) return "< 1 Min.";
  return minutes < 90 ? `${decimal(minutes, 0)} Min.` : `${decimal(minutes / 60, 1)} Std.`;
}

export function scorecardKpis(sc: ScorecardData | null, t: TFn): ScorecardKpi[] {
  const since = sc?.usageSince ? ` ${t("view.agent_profiles.sc_since", "Seit")} ${sc.usageSince}.` : "";
  return [
    {
      id: "tasks",
      label: t("view.agent_profiles.sc_tasks_done", "Erledigt"),
      value: sc?.totalTasks ? `${formatCount(sc.completedTasks ?? 0)} von ${formatCount(sc.totalTasks)}` : undefined,
      hint: t("view.agent_profiles.sc_tasks_hint", "Erledigte von allen Kanban-Aufgaben dieses Agenten."),
    },
    {
      id: "success",
      label: successLabel(sc?.successBasis, t),
      value: percent(sc?.successRate),
      hint:
        sc?.successBasis === "review"
          ? t("view.agent_profiles.sc_review_hint", "Durchschnitt der Noten aus der 4-Augen-Prüfung.")
          : t("view.agent_profiles.sc_completion_hint", "Anteil erledigter Aufgaben. Offene zählen als nicht erledigt."),
    },
    {
      id: "autonomy",
      label: t("view.agent_profiles.sc_first_pass", "Ohne Nacharbeit"),
      value: percent(sc?.autonomyRate),
      hint: t("view.agent_profiles.sc_first_pass_hint", "Erledigte Aufgaben, die nie blockiert, gescheitert oder beanstandet waren."),
    },
    {
      id: "duration",
      label: t("view.agent_profiles.sc_avg_duration", "Ø Dauer"),
      value: duration(sc?.avgDurationMinutes),
      hint: t("view.agent_profiles.sc_duration_hint", "Vom Start bis zum Abschluss, nur Aufgaben mit beiden Zeitpunkten."),
    },
    {
      id: "tokens",
      label: t("view.agent_profiles.sc_tokens_short", "Tokens"),
      value: sc?.totalTokens === undefined ? undefined : formatCount(sc.totalTokens),
      hint: t("view.agent_profiles.sc_tokens_hint", "Abgerechnete Tokens aus dem Budget-Buch.") + since,
    },
    {
      id: "cost",
      label: t("view.agent_profiles.sc_cost_total", "Kosten"),
      value: sc?.totalCost === undefined ? undefined : `${decimal(sc.totalCost, sc.totalCost > 0 && sc.totalCost < 0.1 ? 4 : 2)} €`,
      hint:
        t("view.agent_profiles.sc_cost_hint", "Aus dem Budget-Buch. Nennt der Anbieter keinen Preis, rechnet Archon mit der Preisliste.") + since,
    },
    {
      id: "feedback",
      label: t("view.agent_profiles.sc_feedback_positive", "Positives Feedback"),
      value: sc?.feedbackRate === undefined ? undefined : `${percent(sc.feedbackRate)} (${formatCount(sc.feedbackCount ?? 0)})`,
      hint: t("view.agent_profiles.sc_feedback_hint", "Anteil Daumen hoch, in Klammern die Zahl der Bewertungen."),
    },
    {
      id: "learnings",
      label: t("view.agent_profiles.sc_learnings", "Learnings"),
      value: sc?.learningsCount === undefined ? undefined : formatCount(sc.learningsCount),
      hint: t("view.agent_profiles.sc_learnings_hint", "Einträge dieses Agenten im Gedächtnis."),
    },
  ];
}
