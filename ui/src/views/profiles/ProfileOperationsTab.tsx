/**
 * Reiter „Operations“: Zustand dieses Agenten und seine Aufgaben.
 *
 * Starten, Autostart, Auto-Stopp und „Alle stoppen“ für das Gateway liegen hinter dem
 * ersten Symbol unten links (openGatewayManagerModal) und nicht mehr doppelt hier.
 */
import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { apiFetch, type AgentProfile, type KanbanTask } from "@/lib/api";
import { Button, Chip, Dot, EmptyState, Hint, ListRow, Pane, Skeleton, TextLink, type Tone } from "@/components/ui";
import { goTo, openDialog } from "@/lib/navigate";
import { TASKS_API, STATUS_BADGES, normalizePriority, priorityShort } from "@/views/operations/shared";
import { describeError } from "@/views/profiles/errors";
import type { ScorecardData } from "@/views/profiles/scorecard";
import { normalizeStatus, personLabel, providerLabel } from "@/views/profiles/shared";
import { useGateway } from "@/views/profiles/useGateway";

const TASK_TONE: Record<string, Tone> = { done: "ok", in_progress: "ok", review: "warn", blocked: "warn", failed: "bad" };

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

export function ProfileOperationsTab({ profile, scorecard }: { profile: AgentProfile | null; scorecard: ScorecardData | null }) {
  const gateway = useGateway();
  const [tasks, setTasks] = useState<KanbanTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const profileId = profile?.id ?? "";

  const loadTasks = useCallback(async () => {
    if (!profileId) return;
    setError(null);
    try {
      const all = flattenBoard(await apiFetch<unknown>(TASKS_API, { timeoutMs: 20_000 }));
      setTasks(all.filter((task) => String(task.assignee ?? "").trim() === profileId));
    } catch (e) {
      setError(describeError(e).message);
      setTasks([]);
    }
  }, [profileId]);

  useEffect(() => {
    setTasks(null);
    void loadTasks();
  }, [loadTasks]);

  if (!profile) return null;

  const own = gateway.profiles.find((entry) => entry.id === profile.id);
  const running = profile.id === "default" || own?.status === "running";
  const tiles = [
    { label: "Status", value: { active: "Bereit", standby: "Bereit im Hintergrund", inactive: "Pausiert" }[normalizeStatus(profile.status)] },
    { label: "Modell", value: (profile.model ?? "").split("/").pop() || "Keins gewählt", title: profile.model },
    { label: "Anbieter", value: providerLabel(profile.provider ?? "") || "Keiner gewählt" },
    {
      label: "Gateway",
      value: profile.id === "default" ? "Läuft immer" : running ? "Läuft" : own ? "Gestoppt" : "Unbekannt",
      dot: running ? ("ok" as const) : ("neutral" as const),
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1 pb-2">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((tile) => (
          <Pane key={tile.label} className="px-3.5 py-3" title={tile.title}>
            <p className="text-xs text-[var(--ds-text-muted)]">{tile.label}</p>
            <p className="flex items-center gap-1.5 truncate text-[14.5px] font-semibold">
              {tile.dot ? <Dot tone={tile.dot} /> : null}
              <span className="truncate">{tile.value}</span>
              {tile.label === "Gateway" ? (
                <TextLink className="ml-auto" onClick={() => openDialog("openGatewayManagerModal")}>
                  Verwalten
                </TextLink>
              ) : null}
            </p>
          </Pane>
        ))}
      </div>

      <section className="space-y-2" aria-label="Aufgaben">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-semibold">Aufgaben von {personLabel(profile)}</h2>
          {typeof scorecard?.successRate === "number" ? (
            <span className="text-xs text-[var(--ds-text-muted)]">
              {scorecard.successBasis === "review" ? "Prüfnote" : "Abschlussquote"} {scorecard.successRate.toLocaleString("de-DE")} %
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => void loadTasks()} title="Aktualisieren" aria-label="Aktualisieren">
              <RefreshCw className="h-4 w-4 shrink-0" />
            </Button>
            <Button variant="primary" onClick={() => openDialog("openNewTaskModal", { args: [], assignee: profile.id })}>
              <Plus className="h-4 w-4" />
              Neue Aufgabe
            </Button>
          </span>
        </div>
        {error ? <Hint tone="bad">Die Aufgaben sind nicht erreichbar: {error}</Hint> : null}
        {tasks === null ? <Skeleton className="h-24 w-full" /> : null}
        {tasks?.length === 0 && !error ? <EmptyState title="Keine Aufgaben" description="Dieser Agent hat gerade nichts auf dem Tisch." /> : null}
        <div className="space-y-1.5">
          {tasks?.map((task) => {
            const status = String(task.status ?? "").toLowerCase();
            return (
              <ListRow
                key={String(task.id)}
                onClick={() => goTo(`/app/operations?tab=kanban&task=${encodeURIComponent(String(task.id))}`)}
                title={task.title || task.id}
                sub={[priorityShort(normalizePriority(task.priority)), task.due_date ? `fällig ${String(task.due_date)}` : ""].filter(Boolean).join(" · ")}
                trail={<Chip tone={TASK_TONE[status]}>{STATUS_BADGES[status]?.fallback ?? "Offen"}</Chip>}
              />
            );
          })}
        </div>
        <TextLink onClick={() => goTo("/app/operations?tab=kanban")}>Alle im Kanban</TextLink>
      </section>
    </div>
  );
}
