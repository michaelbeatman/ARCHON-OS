import { useCallback, useEffect, useMemo, useState } from "react";
import { KanbanSquare } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import type { KanbanTask } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { ArchivePanel } from "@/views/operations/ArchivePanel";
import { BulkActionBar, UndoBanner } from "@/views/operations/BulkActionBar";
import { ErrorBanner, Banner } from "@/views/operations/Feedback";
import { GanttPanel, GraphPanel } from "@/views/operations/GanttGraphPanel";
import { KanbanBoard } from "@/views/operations/KanbanBoard";
import { KanbanToolbar, type ProjectOption } from "@/views/operations/KanbanToolbar";
import { NewTaskModal } from "@/views/operations/NewTaskModal";
import { ScrumPanel } from "@/views/operations/ScrumPanel";
import { TaskDetailDrawer } from "@/views/operations/TaskDetailDrawer";
import { taskFromUrl } from "@/views/foryou/ForYouContext";
import {
  COLUMNS,
  EMPTY_FILTERS,
  isWorkflowStep,
  taskProject,
  type ColumnId,
  type KanbanFilters,
} from "@/views/operations/shared";
import {
  taskTitle,
} from "@/views/operations/format";
import { useKanban } from "@/views/operations/useKanban";

/** Projekte mit ihrem Stand, für das Filtermenü. */
function projectOptions(tasks: readonly KanbanTask[]): ProjectOption[] {
  const map = new Map<string, { total: number; done: number; waiting: number }>();
  for (const task of tasks) {
    const id = taskProject(task);
    if (!id) continue;
    const entry = map.get(id) ?? { total: 0, done: 0, waiting: 0 };
    const status = String(task.status ?? "").toLowerCase();
    entry.total += 1;
    if (status === "done") entry.done += 1;
    if (status === "blocked" || status === "failed" || task.block_kind === "approval") entry.waiting += 1;
    map.set(id, entry);
  }
  return [...map].map(([id, { total, done, waiting }]) => ({
    id,
    state: `${done} von ${total}${waiting ? `, ${waiting} wartet` : ""}`,
  }));
}

/**
 * Operations-Kanban: Board / Gantt / Graph mit Detail-Drawer, Mehrfachauswahl,
 * Undo und Archiv.
 *
 * Alle Schreibwege laufen ueber `useKanban()`; die View selbst haelt nur
 * UI-Zustand (Filter, offenes Modal, Vorbelegung).
 */
export default function OperationsKanbanView() {
  const { t } = useI18n();
  const controller = useKanban();

  const [filters, setFilters] = useState<KanbanFilters>(EMPTY_FILTERS);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskPrefill, setNewTaskPrefill] = useState<{ title: string; body: string; assignee: string }>({
    title: "",
    body: "",
    assignee: "",
  });

  // Externe „Neue Aufgabe"-Aufrufe (Paket 4a-Brücke): Die Operations-Shell
  // leitet archon:open-dialog {name:"…newtask…", args} hierher um.
  // Args-Semantik: [columnId, …] (Org/Bus) oder [title, body] (Inbox).
  const reloadBoard = controller.reload;
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ args?: unknown[]; assignee?: string }>).detail;
      const args = detail?.args ?? [];
      const assignee = typeof detail?.assignee === "string" ? detail.assignee : "";
      const first = typeof args[0] === "string" ? args[0] : "";
      const second = typeof args[1] === "string" ? args[1] : "";
      if (COLUMNS.some((c) => c.id === first)) {
        setNewTaskPrefill({ title: "", body: "", assignee });
      } else {
        setNewTaskPrefill({ title: first, body: second, assignee });
      }
      setNewTaskOpen(true);
    };
    window.addEventListener("archon:ops-new-task", handler as EventListener);
    const onCreated = () => {
      void reloadBoard();
    };
    window.addEventListener("archon:ops-task-created", onCreated);
    return () => {
      window.removeEventListener("archon:ops-new-task", handler as EventListener);
      window.removeEventListener("archon:ops-task-created", onCreated);
    };
  }, [reloadBoard]);

  // „Freigaben“ öffnet Karten ohne eigenes Werkzeug im bekannten Karten-Fenster.
  const openDetail = controller.openDetail;
  useEffect(() => {
    const onOpenCard = (event: Event) => {
      const taskId = (event as CustomEvent<{ taskId?: string }>).detail?.taskId;
      if (taskId) void openDetail(taskId);
    };
    const linked = taskFromUrl("kanban");
    if (linked) {
      // Direktlink nur einmal einlösen, sonst öffnet sich das Fenster bei jeder Rückkehr ins Kanban.
      window.history.replaceState(null, "", `${window.location.pathname}?tab=kanban`);
      void openDetail(linked);
    }
    // „Im Kanban“ aus einem Projekt: nur dessen Aufgaben zeigen, ebenfalls nur einmal.
    const showProject = () => {
      const params = new URLSearchParams(window.location.search);
      const project = params.get("tab") === "kanban" ? params.get("project") : null;
      if (!project) return;
      window.history.replaceState(null, "", `${window.location.pathname}?tab=kanban`);
      setFilters({ ...EMPTY_FILTERS, project });
    };
    showProject();
    window.addEventListener("popstate", showProject);
    window.addEventListener("archon:ops-open-task", onOpenCard);
    return () => {
      window.removeEventListener("popstate", showProject);
      window.removeEventListener("archon:ops-open-task", onOpenCard);
    };
  }, [openDetail]);

  const { tasks, archived, wip, stats, profiles, gantt, graph } = controller.data;

  const projects = useMemo(() => projectOptions(tasks), [tasks]);
  const stepCount = useMemo(() => tasks.filter(isWorkflowStep).length, [tasks]);

  // Esc hebt die Mehrfachauswahl auf (Legacy-Verhalten).
  useEffect(() => {
    if (controller.selection.size === 0) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") controller.clearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller]);

  // Neue Aufgaben beginnen immer in „To-Do“, egal über welche Spalte geöffnet wird.
  const openCreate = useCallback(() => {
    setNewTaskPrefill({ title: "", body: "", assignee: "" });
    setNewTaskOpen(true);
  }, []);

  const handleCreate = useCallback(
    async (payload: Record<string, unknown>) => {
      const ok = await controller.createTask(payload);
      if (ok) setNewTaskOpen(false);
      return ok;
    },
    [controller],
  );

  // Kopieren öffnet „Neue Aufgabe“ mit denselben Angaben, gestartet wird nichts von selbst.
  const handleCopy = useCallback(
    (task: KanbanTask) => {
      controller.closeDetail();
      setNewTaskPrefill({
        title: `${taskTitle(task)} (Kopie)`,
        body: String(task.body ?? ""),
        assignee: String(task.assignee ?? ""),
      });
      setNewTaskOpen(true);
    },
    [controller],
  );

  const handleArchive = useCallback(
    (taskId: string) => {
      const label = t("ui.operations_kanban.task_archived", "Task {id} archiviert.", { id: taskId });
      // Einzelarchivierung laeuft ueber die Bulk-Route mit genau einer ID
      // (es gibt keinen eigenen DELETE-Endpoint) — inkl. Undo-Token.
      void controller.bulkAction("delete", { task_id: taskId }, label, [taskId]).then(() => {
        controller.closeDetail();
      });
    },
    [controller, t],
  );

  // Stabile Board-Callbacks: React.memo auf KanbanCard greift auch bei Parent-Rerenders.
  const { toggleSelect, moveTask, approveTask, bulkAction } = controller;
  const handleBoardOpen = useCallback((taskId: string) => void openDetail(taskId), [openDetail]);
  const handleBoardMove = useCallback(
    (taskId: string, column: ColumnId, status: string) => void moveTask(taskId, column, status),
    [moveTask],
  );
  const handleBoardApprove = useCallback((taskId: string) => void approveTask(taskId), [approveTask]);
  const handleBoardArchiveDone = useCallback(
    (ids: string[]) =>
      void bulkAction("delete", {}, `${ids.length} erledigte Aufgaben archiviert.`, ids),
    [bulkAction],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pb-1">

      {controller.bulk && (
        <UndoBanner
          label={controller.bulk.label}
          count={controller.bulk.count}
          t={t}
          busy={controller.busy}
          onUndo={() => void controller.undoBulk()}
          onDismiss={controller.dismissBulk}
        />
      )}

      <KanbanToolbar
        filters={filters}
        onFiltersChange={setFilters}
        mode={controller.mode}
        onModeChange={controller.setMode}
        profiles={profiles}
        projects={projects}
        stepCount={stepCount}
        wip={wip}
        onSaveWip={(limits) => void controller.saveWip(limits)}
        stats={stats}
        archiveOpen={controller.archiveOpen}
        onToggleArchive={controller.toggleArchive}
        onNewTask={() => openCreate()}
        t={t}
      />

      <ArchivePanel
        open={controller.archiveOpen}
        tasks={archived}
        total={stats?.archived_total ?? archived.length}
        loading={controller.loading}
        t={t}
        onClose={controller.toggleArchive}
        onOpen={(taskId) => void controller.openDetail(taskId)}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pb-16">
        {controller.mode === "board" && (
          tasks.length === 0 && !controller.loading && !controller.loadError ? (
            <EmptyState
              icon={<KanbanSquare className="w-5 h-5" />}
              title="Gerade ist nichts zu tun"
              description={
                stats?.archived_total
                  ? `Lege eine Aufgabe an, oder schau ins Archiv: Dort liegen ${stats.archived_total} abgeschlossene Aufgaben.`
                  : "Lege die erste Aufgabe an."
              }
              action={
                <div className="flex items-center gap-2">
                  <Button variant="primary" size="sm" onClick={() => openCreate()}>
                    {t("view.operations.action_new_task", "Neue Aufgabe")}
                  </Button>
                  {stats?.archived_total && !controller.archiveOpen ? (
                    <Button size="sm" onClick={controller.toggleArchive}>
                      Archiv öffnen
                    </Button>
                  ) : null}
                </div>
              }
            />
          ) : (
            <KanbanBoard
              tasks={tasks}
              filters={filters}
              wip={wip}
              loading={controller.loading}
              busy={controller.busy}
              selection={controller.selection}
              pending={controller.pending}
              t={t}
              onOpen={handleBoardOpen}
              onToggleSelect={toggleSelect}
              onMove={handleBoardMove}
              onAddTask={openCreate}
              onApprove={handleBoardApprove}
              onArchiveDone={handleBoardArchiveDone}
            />
          )
        )}

        {controller.mode === "gantt" && (
          <GanttPanel
            data={gantt}
            loading={controller.loading}
            t={t}
            onOpen={(taskId) => void controller.openDetail(taskId)}
          />
        )}

        {controller.mode === "graph" && (
          <GraphPanel
            data={graph}
            loading={controller.loading}
            t={t}
            onOpen={(taskId) => void controller.openDetail(taskId)}
          />
        )}

        {controller.mode === "scrum" && (
          <ScrumPanel
            tasks={tasks}
            onOpenTask={(taskId) => void controller.openDetail(taskId)}
          />
        )}
      </div>

      {(controller.loadError || controller.actionError || controller.notice) && (
        <div className="shrink-0 space-y-1.5">
          {controller.loadError && (
            <ErrorBanner error={controller.loadError} t={t} />
          )}
          {controller.actionError && (
            <ErrorBanner error={controller.actionError} t={t} onDismiss={controller.dismissError} />
          )}
          {controller.notice && (
            <Banner tone="success" onDismiss={controller.dismissNotice}>
              {controller.notice}
            </Banner>
          )}
        </div>
      )}

      <BulkActionBar
        count={controller.selection.size}
        profiles={profiles}
        t={t}
        busy={controller.busy}
        onClear={controller.clearSelection}
        onMove={(status, label) => void controller.bulkAction("move", { status }, label)}
        onAssign={(assignee) =>
          void controller.bulkAction(
            "assign",
            { assignee },
            `${t("ui.operations_kanban.tasks_assigned", "{count} Aufgaben zugewiesen", { count: controller.selection.size })}`,
          )
        }
        onTag={(tag) =>
          void controller.bulkAction(
            "tag",
            { tag },
            `${t("ui.operations_kanban.tasks_tagged", "{count} Aufgaben getaggt (#{tag})", {
              count: controller.selection.size,
              tag,
            })}`,
          )
        }
        onArchive={() =>
          void controller.bulkAction(
            "delete",
            {},
            `${t("ui.operations_kanban.tasks_archived", "{count} Aufgaben archiviert", {
              count: controller.selection.size,
            })}`,
          )
        }
      />

      <NewTaskModal
        open={newTaskOpen}
        initialTitle={newTaskPrefill.title}
        initialBody={newTaskPrefill.body}
        initialAssignee={newTaskPrefill.assignee}
        profiles={profiles}
        busy={controller.busy}
        error={controller.actionError?.message}
        t={t}
        onClose={() => setNewTaskOpen(false)}
        onCreate={handleCreate}
      />

      <TaskDetailDrawer
        taskId={controller.detailId}
        detail={controller.detail}
        profiles={profiles}
        loading={controller.detailLoading}
        busy={controller.busy}
        error={controller.actionError?.message}
        t={t}
        onClose={controller.closeDetail}
        onOpenTask={(taskId) => void controller.openDetail(taskId)}
        onStatusChange={(status) => {
          const id = controller.detailId;
          if (!id) return;
          const column = COLUMNS.find((entry) => entry.writeStatus === status)?.id ?? "todo";
          void controller.moveTask(id, column, status);
        }}
        onComment={controller.addComment}
        onRework={controller.sendRework}
        onRate={controller.rateResult}
        onEdit={(changes) => (controller.detailId ? controller.editTask(controller.detailId, changes) : Promise.resolve(false))}
        onMeta={(meta) => {
          if (controller.detailId) void controller.saveTaskMeta(controller.detailId, meta);
        }}
        onCopy={handleCopy}
        onQualityReview={() => void controller.runQualityReview()}
        onApprove={(taskId) => void controller.approveTask(taskId)}
        onDecide={(taskId, decision) => void controller.decideTask(taskId, decision)}
        onHitl={(taskId, action) => void controller.resolveHitl(taskId, action)}
        onArchive={handleArchive}
      />

      {controller.detailId && controller.detail?.task && (
        <p className="sr-only" aria-live="polite">
          {taskTitle(controller.detail.task)}
        </p>
      )}
    </div>
  );
}
