/**
 * ProfileOperationsTab — Agent-Operations (Paket 5c): Statuskarten,
 * Scorecard-Recent-Tasks, echt zugewiesene Kanban-Tasks des Profils und
 * Gateway-Lifecycle.
 *
 * Aufgabenliste: `GET /api/operations/kanban/tasks` (Board-Buckets wie in
 * `useKanban`) gefiltert auf `assignee === profileId` — empirisch gegen
 * `operations/shared.ts`/`useKanban` gepinnt. „Aufgabe zuweisen"
 * dispatcht das P5d-Event `openNewTaskModal` (Shell-Brücke → natives
 * NewTaskModal mit Assignee-Vorbelegung, keine Dialog-Captures).
 */
import { useCallback, useEffect, useState } from "react";
import { OctagonX, Plus, RefreshCw } from "lucide-react";
import { apiFetch, type AgentProfile } from "@/lib/api";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { Banner, ErrorBanner } from "@/views/profiles/Feedback";
import { describeError, type ProfileError } from "@/views/profiles/errors";
import { normalizeStatus, type TFn } from "@/views/profiles/shared";
import { useGateway } from "@/views/profiles/useGateway";
import type { KanbanTask } from "@/lib/api";
import { TASKS_API, STATUS_BADGES, priorityLabel } from "@/views/operations/shared";
import { scorecardApi } from "@/views/profiles/shared";

interface ScorecardMini {
  successRate?: number;
  totalTasks?: number;
  completedTasks?: number;
  recentTasks?: Array<{ title?: string; status?: string }>;
}

function flattenBoard(raw: unknown): KanbanTask[] {
  if (!raw || typeof raw !== "object") return [];
  const columns = (raw as { columns?: Record<string, unknown> }).columns ?? {};
  const tasks: KanbanTask[] = [];
  for (const bucket of Object.values(columns)) {
    if (!Array.isArray(bucket)) continue;
    for (const task of bucket as Array<Record<string, unknown>>) {
      tasks.push(task as unknown as KanbanTask);
    }
  }
  return tasks;
}

export function ProfileOperationsTab({ profile, t }: { profile: AgentProfile | null; t: TFn }) {
  const gateway = useGateway();
  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<ProfileError | null>(null);
  const [scorecard, setScorecard] = useState<ScorecardMini | null>(null);
  const [idleInput, setIdleInput] = useState("30");

  useEffect(() => {
    setIdleInput(String(gateway.idleTimeout));
  }, [gateway.idleTimeout]);

  const loadTasks = useCallback(async () => {
    if (!profile?.id) {
      setTasks([]);
      return;
    }
    setTasksLoading(true);
    setTasksError(null);
    try {
      const raw = await apiFetch<unknown>(TASKS_API, { timeoutMs: 20_000 });
      const all = flattenBoard(raw);
      setTasks(all.filter((task) => String(task.assignee ?? "").trim() === profile.id));
    } catch (e) {
      setTasksError(describeError(e));
      setTasks([]);
    } finally {
      setTasksLoading(false);
    }
  }, [profile?.id]);

  const loadScorecard = useCallback(async () => {
    if (!profile?.id) return;
    try {
      const res = await apiFetch<{ scorecard?: Record<string, unknown> }>(scorecardApi(profile.id), {
        timeoutMs: 20_000,
      });
      const sc = (res?.scorecard ?? {}) as Record<string, unknown>;
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
      setScorecard({
        successRate: num(sc.success_rate),
        totalTasks: num(sc.total_tasks),
        completedTasks: num(sc.completed_tasks),
        recentTasks: Array.isArray(sc.recent_tasks) ? (sc.recent_tasks as ScorecardMini["recentTasks"]) : [],
      });
    } catch {
      setScorecard(null);
    }
  }, [profile?.id]);

  useEffect(() => {
    void loadTasks();
    void loadScorecard();
  }, [loadTasks, loadScorecard]);

  if (!profile) {
    return (
      <EmptyState
        icon={<Plus className="h-5 w-5" />}
        title={t("view.agent_profiles.ops_no_profile", "Kein Profil ausgewählt")}
        description={t("view.agent_profiles.ops_no_profile_hint", "Wähle links ein Profil, um seine Operations-Daten zu sehen.")}
      />
    );
  }

  const selGateway = gateway.profiles.find((p) => p.id === profile.id) ?? null;
  const statusBadge = STATUS_BADGES[normalizeStatus(profile.status) === "active" ? "todo" : normalizeStatus(profile.status)];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      {/* Statuskarten */}
      <section className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label={t("view.agent_profiles.ops_status_title", "Profilstatus")}>
        {[
          { label: t("view.agent_profiles.ops_status", "Status"), value: normalizeStatus(profile.status) },
          { label: t("view.agent_profiles.ops_model", "Modell"), value: profile.model || "—" },
          { label: t("view.agent_profiles.ops_provider", "Provider"), value: profile.provider || "—" },
          {
            label: t("view.agent_profiles.ops_gateway", "Gateway"),
            value: profile.id === "default" ? "immer aktiv" : (selGateway?.status ?? "unbekannt"),
          },
        ].map((card) => (
          <div key={card.label} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2">
            <p className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">{card.label}</p>
            <p className="truncate font-mono text-[12px] font-bold text-[var(--text-primary)]" title={card.value}>
              {card.value}
            </p>
          </div>
        ))}
      </section>
      {statusBadge && <span className="sr-only">{statusBadge.fallback}</span>}

      {gateway.error && (
        <ErrorBanner error={gateway.error} t={t} title={t("view.agent_profiles.ops_gateway_error", "Gateway-Aktion fehlgeschlagen")} onDismiss={gateway.clearError} />
      )}
      {gateway.notice && <Banner tone="success" title={gateway.notice} onDismiss={gateway.clearNotice} />}

      {/* Zugewiesene Aufgaben */}
      <section className="space-y-1.5" aria-label={t("view.agent_profiles.ops_tasks_title", "Zugewiesene Aufgaben")}>
        <div className="flex items-center gap-1.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
            {t("view.agent_profiles.ops_tasks_title", "Zugewiesene Aufgaben")} ({tasks.length})
          </h3>
          <span className="ml-auto flex items-center gap-1.5">
            <Button size="xs" variant="secondary" onClick={() => void loadTasks()} disabled={tasksLoading}>
              <RefreshCw className="h-3 w-3" />
              {t("ui.common.refresh_title", "Aktualisieren")}
            </Button>
            <Button
              size="xs"
              variant="primary"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("archon:open-dialog", {
                    detail: { name: "openNewTaskModal", args: [], assignee: profile.id },
                  }),
                )
              }
            >
              <Plus className="h-3 w-3" />
              {t("view.agent_profiles.ops_new_task", "Neue Aufgabe")}
            </Button>
          </span>
        </div>
        {tasksError && (
          <p className="rounded-[var(--radius-md)] border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11px] text-rose-600 dark:text-rose-400" role="alert">
            {tasksError.message}
          </p>
        )}
        {tasksLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : tasks.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            {t("view.agent_profiles.ops_tasks_empty", "Keine zugewiesenen Aufgaben für dieses Profil.")}
          </p>
        ) : (
          <ul className="space-y-1">
            {tasks.map((task) => {
              const badge = STATUS_BADGES[String(task.status ?? "").toLowerCase()] ?? STATUS_BADGES.todo!;
              return (
                <li
                  key={String(task.id)}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] font-semibold text-[var(--text-primary)]">{task.title || task.id}</span>
                    <span className="block truncate font-mono text-[9.5px] text-[var(--text-muted)]">
                      {priorityLabel(Number(task.priority ?? 2)).fallback}
                      {task.due_date ? ` · ${String(task.due_date)}` : ""}
                    </span>
                  </span>
                  <Badge tone={badge.tone}>{t(badge.key, badge.fallback)}</Badge>
                </li>
              );
            })}
          </ul>
        )}
        {!!scorecard?.recentTasks?.length && (
          <div className="space-y-1 pt-1">
            <p className="text-[9.5px] uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.agent_profiles.ops_recent_scorecard", "Zuletzt (Scorecard)")}
              {typeof scorecard.successRate === "number" ? ` · ${t("view.agent_profiles.sc_success", "Erfolgsquote")} ${scorecard.successRate.toFixed(1).replace(".", ",")} %` : ""}
            </p>
            <ul className="flex flex-wrap gap-1">
              {scorecard.recentTasks.slice(0, 5).map((task, i) => (
                <li key={i} className="rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                  {task.title ?? "—"}
                  {task.status ? ` · ${task.status}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Gateway-Lifecycle */}
      <section className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3" aria-label="Gateway">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-[var(--text-primary)]">Gateway</span>
          <span className="ml-auto flex items-center gap-1.5">
            <Button size="xs" variant="ghost" disabled={gateway.loading || gateway.busy} onClick={() => void gateway.load()}>
              <RefreshCw className="h-3 w-3" />
              {t("ui.common.refresh_title", "Aktualisieren")}
            </Button>
            <Button
              size="xs"
              variant="danger"
              disabled={gateway.busy || gateway.profiles.filter((p) => p.status === "running").length <= 1}
              onClick={() => void gateway.stopAll()}
            >
              <OctagonX className="h-3 w-3" />
              {t("view.agent_profiles.ops_gateway_stop_all", "Alle stoppen (außer Default)")}
            </Button>
          </span>
        </div>
        {gateway.loading && gateway.profiles.length === 0 ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <ul className="space-y-1">
            {gateway.profiles.map((gp) => {
              const isDefault = gp.id === "default";
              const running = gp.status === "running";
              return (
                <li key={gp.id} className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] px-2.5 py-1.5">
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[11px] font-semibold text-[var(--text-primary)]">{gp.id}</span>
                    <span className="block text-[9.5px] text-[var(--text-muted)]">
                      {running ? "Running" : "Stopped"}
                      {gp.lastUsed ? ` · ${gp.lastUsed}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                      <input
                        type="checkbox"
                        checked={gp.autostart || isDefault}
                        disabled={gateway.busy || isDefault}
                        onChange={(e) => void gateway.setAutostart(gp.id, e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                        aria-label={`Autostart für ${gp.id}`}
                      />
                      Autostart
                    </label>
                    {isDefault ? (
                      <span className="text-[10px] italic text-[var(--text-muted)]">immer aktiv</span>
                    ) : running ? (
                      <Button size="xs" variant="secondary" disabled={gateway.busy} onClick={() => void gateway.stop(gp.id)}>
                        Stop
                      </Button>
                    ) : (
                      <Button size="xs" variant="secondary" disabled={gateway.busy} onClick={() => void gateway.start(gp.id)}>
                        Start
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-1.5 border-t border-[var(--border-subtle)] pt-2">
          <label>
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.agent_profiles.ops_idle_timeout", "Auto-Stop nach Inaktivität (Minuten)")}
            </span>
            <Input
              type="number"
              min={1}
              max={480}
              value={idleInput}
              onChange={(e) => setIdleInput(e.target.value)}
              className="w-28 text-center font-mono"
              aria-label={t("view.agent_profiles.ops_idle_timeout", "Auto-Stop nach Inaktivität (Minuten)")}
            />
          </label>
          <Button size="sm" variant="secondary" disabled={gateway.busy} onClick={() => void gateway.saveIdleTimeout(Number(idleInput))}>
            {t("ui.common.save", "Speichern")}
          </Button>
        </div>
      </section>
    </div>
  );
}
