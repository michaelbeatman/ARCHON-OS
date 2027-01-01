/** Workflows: Abläufe bauen, Vorlagen starten, Läufe ansehen und Zeitpläne stellen. */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import { ConfirmDialog, Hint, Tabs, TextLink } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { TemplateRunPayload, WorkflowTemplate } from "./contracts";
import { FlowEditor } from "./FlowEditor";
import { ImportModal } from "./ImportModal";
import { runGroup } from "./runText";
import { RunsPane } from "./RunsPane";
import { newDraft, type ScheduleDraft } from "./scheduleText";
import { SchedulesPane } from "./SchedulesPane";
import { StartDialog } from "./StartForm";
import { TemplatesPane } from "./TemplatesPane";
import { cleanTitle } from "./templateText";
import { DEFAULT_WORKFLOWS_TAB, WORKFLOWS_TABS, type WorkflowsTabId } from "./types";
import { useWorkflowRuns } from "./useWorkflowRuns";
import { useWorkflowSchedules } from "./useWorkflowSchedules";
import { useWorkflowTemplates } from "./useWorkflowTemplates";

function runsSummary(runs: ReturnType<typeof useWorkflowRuns>["runs"]): string {
  const count = (group: string) => runs.filter((r) => runGroup(r.status) === group).length;
  const parts = [
    [count("waiting"), "wartet auf dich", "warten auf dich"],
    [count("running"), "läuft", "laufen"],
    [count("failed"), "fehlgeschlagen", "fehlgeschlagen"],
  ] as const;
  const text = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return text.length ? text.join(", ") : runs.length ? "Alles fertig" : "Noch kein Lauf";
}

export function WorkflowsView({ onSummary, visible = true }: { onSummary?: (text: string) => void; visible?: boolean }) {
  const { t } = useI18n();
  const [active, setActive] = useState<WorkflowsTabId>(DEFAULT_WORKFLOWS_TAB);
  const templates = useWorkflowTemplates();
  const runs = useWorkflowRuns(visible);
  const schedules = useWorkflowSchedules();

  const [editRequest, setEditRequest] = useState<{ template: WorkflowTemplate | null } | null>(null);
  const [planRequest, setPlanRequest] = useState<ScheduleDraft | null>(null);
  const [startTarget, setStartTarget] = useState<WorkflowTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkflowTemplate | null>(null);
  const [importing, setImporting] = useState(false);
  const [started, setStarted] = useState<{ runId: string; text: string } | null>(null);
  const [wantedFlow, setWantedFlow] = useState<string | null>(null);

  const { openDetail, reloadRuns, reloadCheckpoints } = runs;
  const { reload: reloadTemplates } = templates;
  const { reloadSchedules, reloadEvents } = schedules;

  const openRun = useCallback(
    (id: string) => {
      setActive("runs");
      setStarted(null);
      void openDetail(id);
    },
    [openDetail],
  );

  // Direktlinks: ?run=<id> öffnet einen Lauf, ?flow=<id> eine Vorlage im Editor.
  useEffect(() => {
    const follow = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") !== "workflows") return;
      const run = params.get("run");
      if (run) openRun(run);
      setWantedFlow(params.get("flow"));
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [openRun]);

  const wanted = wantedFlow ? templates.templates.find((tpl) => tpl.id === wantedFlow) : undefined;
  useEffect(() => {
    if (!wanted) return;
    setWantedFlow(null);
    setEditRequest({ template: wanted });
    setActive("studio");
  }, [wanted]);

  useEffect(() => {
    const sync = () => {
      void reloadTemplates();
      void reloadRuns();
      void reloadCheckpoints();
      void reloadSchedules();
      void reloadEvents();
    };
    window.addEventListener("archon:sync", sync);
    return () => window.removeEventListener("archon:sync", sync);
  }, [reloadTemplates, reloadRuns, reloadCheckpoints, reloadSchedules, reloadEvents]);

  const summary = {
    studio: "Abläufe bauen, starten und planen",
    templates: templates.isLoading && !templates.templates.length ? "Lade …" : `${templates.templates.length} fertige Abläufe`,
    runs: runsSummary(runs.runs),
    schedule: "Was von selbst startet",
  }[active];
  useEffect(() => onSummary?.(summary), [onSummary, summary]);

  const items = useMemo(
    () =>
      WORKFLOWS_TABS.map((tab) => {
        const count = tab.id === "templates" ? templates.templates.length : tab.id === "runs" ? runs.runs.length : 0;
        return { id: tab.id, label: t(tab.labelKey, tab.labelFallback), badge: count || undefined };
      }),
    [t, templates.templates.length, runs.runs.length],
  );
  const show = (tab: WorkflowsTabId) => {
    templates.setActionError(null);
    setActive(tab);
  };
  const head = <Tabs aria-label="Workflows" items={items} value={active} onChange={show} />;

  const start = (template: WorkflowTemplate, payload: TemplateRunPayload) =>
    void templates.runTemplate(template.id, payload).then((res) => {
      if (!res) return;
      setStartTarget(null);
      const made = res.created_tasks?.length ?? 0;
      setStarted({ runId: res.run_id ?? "", text: payload.execute === false ? `${made === 1 ? "1 Aufgabe" : `${made} Aufgaben`} im Kanban angelegt.` : `„${cleanTitle(template)}“ ist gestartet.` });
      void reloadRuns();
    });
  const plan = (template: WorkflowTemplate, inputs: Record<string, string> = {}) => {
    setPlanRequest(newDraft(template.id, template.schedule_hint || undefined, inputs));
    show("schedule");
  };
  const edit = (template: WorkflowTemplate | null) => {
    setEditRequest({ template });
    show("studio");
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      {started ? (
        <Hint tone="ok" icon={<CircleCheck />}>
          <span className="flex items-center gap-3">
            <span className="min-w-0 flex-1">{started.text}</span>
            {started.runId ? <TextLink onClick={() => openRun(started.runId)}>Lauf ansehen</TextLink> : null}
            <button type="button" aria-label="Meldung schließen" onClick={() => setStarted(null)} className="cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </span>
        </Hint>
      ) : null}
      <div className="min-h-0 flex-1">
        {/* Der Editor bleibt geladen, damit ein angefangener Ablauf beim Reiterwechsel stehen bleibt. */}
        <div className={active === "studio" ? "h-full" : "hidden"}>
          <FlowEditor
            head={head}
            templates={templates.templates}
            aliases={templates.aliases}
            request={editRequest}
            scheduleCount={schedules.schedules.length}
            saving={templates.isSaving}
            saveError={templates.saveError}
            onSave={templates.saveTemplate}
            onStart={setStartTarget}
            onPlan={(template) => plan(template)}
            onDelete={setDeleteTarget}
            onImport={() => setImporting(true)}
            onOpenSchedules={() => show("schedule")}
          />
        </div>
        {active === "templates" ? (
          <TemplatesPane
            head={head}
            templates={templates.templates}
            runs={runs.runs}
            loading={templates.isLoading}
            error={templates.error ?? (startTarget || importing ? null : templates.actionError)}
            busy={templates.isRunning}
            onStart={start}
            onEdit={edit}
            onNew={() => edit(null)}
            onPlan={plan}
            onDelete={setDeleteTarget}
            onImport={() => setImporting(true)}
          />
        ) : null}
        {active === "runs" ? <RunsPane head={head} state={runs} templates={templates.templates} aliases={templates.aliases} starting={templates.isRunning} onRestart={start} /> : null}
        {active === "schedule" ? (
          <SchedulesPane
            head={head}
            state={schedules}
            templates={templates.templates}
            request={planRequest}
            starting={templates.isRunning}
            onRequestDone={() => setPlanRequest(null)}
            onStart={(template, inputs) => start(template, { inputs, execute: true })}
            onOpenRun={openRun}
          />
        ) : null}
      </div>

      {startTarget ? (
        <StartDialog
          template={startTarget}
          runs={runs.runs}
          busy={templates.isRunning}
          error={templates.actionError}
          onStart={(payload) => start(startTarget, payload)}
          onClose={() => {
            setStartTarget(null);
            templates.setActionError(null);
          }}
        />
      ) : null}
      {importing ? (
        <ImportModal
          state={templates}
          onImported={(template) => {
            setImporting(false);
            edit(template);
          }}
          onClose={() => {
            setImporting(false);
            templates.setActionError(null);
            templates.clearDagOutcome();
            void reloadRuns();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleteTarget !== null}
        tone="danger"
        title={deleteTarget?.overrides_builtin ? "Auf das Original zurücksetzen?" : "Ablauf löschen?"}
        description={
          templates.deleteError?.message ??
          (deleteTarget?.overrides_builtin
            ? `Deine Änderungen an „${cleanTitle(deleteTarget)}“ gehen verloren, die mitgelieferte Vorlage kommt zurück.`
            : deleteTarget
              ? `„${cleanTitle(deleteTarget)}“ wird gelöscht. Bisherige Läufe bleiben.`
              : "")
        }
        confirmLabel={deleteTarget?.overrides_builtin ? "Zurücksetzen" : "Löschen"}
        loading={templates.isDeleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget || !(await templates.deleteTemplate(deleteTarget.id))) return;
          setDeleteTarget(null);
          if (active === "studio") setEditRequest({ template: null });
        }}
      />
    </div>
  );
}

export default WorkflowsView;
