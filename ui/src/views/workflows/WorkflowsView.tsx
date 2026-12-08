/* Workflows & Automationen — shell.
 *
 * Three tabs, one confirmation state. Every destructive or long-running action
 * is funnelled through `pending` below so exactly one dialog can be open at a
 * time and a cancelled dialog cannot leak its target into another row:
 *
 *   pending.kind = "delete-template"  → DELETE /api/v2/workflows/templates/{id}
 *   pending.kind = "delete-schedule"  → DELETE /api/v2/workflows/schedules/{id}
 *
 * The other dialogs (run, n8n import, template detail, schedule editor, event
 * emit) are non-destructive and keep their own local state in their component.
 *
 * RBAC note: **all** routes in this view sit behind `require_admin_or_503`, so a
 * 503 is a permission wall (not a crash) and is rendered as a warning banner —
 * see `errors.ts`.
 */

import { useMemo, useState } from "react";
import { CalendarClock, Layers, ListChecks, Workflow } from "lucide-react";
import { Tabs } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { ConfirmDialog } from "@/views/credentials/ConfirmDialog";
import { useWorkflowTemplates } from "./useWorkflowTemplates";
import { useWorkflowRuns } from "./useWorkflowRuns";
import { useWorkflowSchedules } from "./useWorkflowSchedules";
import { WorkflowMatrixEditor } from "./WorkflowMatrixEditor";
import { TemplatesTab } from "./TemplatesTab";
import { RunsTab } from "./RunsTab";
import { ScheduleTab } from "./ScheduleTab";
import { RunTemplateDialog } from "./TemplateDialogs";
import { N8nImportDialog, TemplateDetailDialog } from "./TemplateImportDialogs";
import { ScheduleEditorDialog } from "./ScheduleEditorDialog";
import { EventEmitDialog } from "./EventEmitDialog";
import type { WorkflowSchedule } from "./contracts-schedule";
import type { WorkflowTemplate } from "./contracts";
import { DEFAULT_WORKFLOWS_TAB, WORKFLOWS_TABS, tabBadge, type WorkflowsTabId } from "./types";

type Pending =
  | { kind: "delete-template"; template: WorkflowTemplate }
  | { kind: "delete-schedule"; schedule: WorkflowSchedule }
  | null;

export function WorkflowsView() {
  const { t, lang } = useI18n();
  const [active, setActive] = useState<WorkflowsTabId>(DEFAULT_WORKFLOWS_TAB);
  const [pending, setPending] = useState<Pending>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const templates = useWorkflowTemplates();
  const runs = useWorkflowRuns();
  const schedules = useWorkflowSchedules();

  const [runTarget, setRunTarget] = useState<WorkflowTemplate | null>(null);
  const [detailTarget, setDetailTarget] = useState<WorkflowTemplate | null>(null);
  const [studioTemplate, setStudioTemplate] = useState<WorkflowTemplate | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [emitOpen, setEmitOpen] = useState(false);
  const [scheduleEditor, setScheduleEditor] = useState<{ open: boolean; schedule: WorkflowSchedule | null }>({
    open: false,
    schedule: null,
  });

  const items = useMemo(
    () =>
      WORKFLOWS_TABS.map((tab) => ({
        id: tab.id,
        label: t(tab.labelKey, tab.labelFallback),
        title: t(tab.labelKey, tab.labelFallback),
        icon:
          tab.id === "studio" ? (
            <Workflow className="w-3.5 h-3.5" />
          ) : tab.id === "templates" ? (
            <Layers className="w-3.5 h-3.5" />
          ) : tab.id === "runs" ? (
            <ListChecks className="w-3.5 h-3.5" />
          ) : (
            <CalendarClock className="w-3.5 h-3.5" />
          ),
        badge:
          tab.id === "runs"
            ? tabBadge(runs.runs.length || undefined)
            : tab.id === "schedule"
              ? tabBadge(schedules.schedules.length || undefined)
              : undefined,
      })),
    [t, runs.runs.length, schedules.schedules.length],
  );

  const templateIds = useMemo(() => templates.templates.map((tpl) => tpl.id), [templates.templates]);
  const currentHint = WORKFLOWS_TABS.find((tab) => tab.id === active)?.hintFallback ?? "";

  const closePending = () => {
    setPending(null);
    setConfirmError(null);
  };

  const confirmPending = async () => {
    if (!pending) return;
    setConfirmError(null);
    if (pending.kind === "delete-template") {
      const ok = await templates.deleteTemplate(pending.template.id);
      if (!ok) {
        setConfirmError("Vorlage konnte nicht gelöscht werden — siehe Fehlermeldung in der Liste.");
        return;
      }
    } else {
      const ok = await schedules.deleteSchedule(pending.schedule.id);
      if (!ok) {
        setConfirmError("Zeitplan konnte nicht gelöscht werden — siehe Fehlermeldung in der Liste.");
        return;
      }
    }
    closePending();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {t("view.workflows.title", "Workflows & Automationen")}
          </h1>
          <p className="mt-0.5 max-w-3xl text-[10.5px] leading-snug text-[var(--text-muted)]">{currentHint}</p>
        </div>
      </header>

      <div className="overflow-x-auto">
        <Tabs items={items} value={active} onChange={setActive} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {active === "studio" && (
          <WorkflowMatrixEditor
            templates={templates.templates}
            initialTemplate={studioTemplate}
            scheduleCount={schedules.schedules.length}
            onReloadTemplates={templates.reload}
            onRunTemplate={(tpl) => setRunTarget(tpl)}
            onOpenImport={() => setImportOpen(true)}
            onOpenSchedules={() => setActive("schedule")}
            onOpenTemplatesTab={() => setActive("templates")}
          />
        )}

        {active === "templates" && (
          <TemplatesTab
            state={templates}
            onRun={(tpl) => setRunTarget(tpl)}
            onDelete={(template) => setPending({ kind: "delete-template", template })}
            onImport={() => setImportOpen(true)}
            onEdit={(tpl) => {
              setStudioTemplate(tpl);
              setActive("studio");
            }}
          />
        )}

        {active === "runs" && <RunsTab state={runs} lang={lang} />}

        {active === "schedule" && (
          <ScheduleTab
            state={schedules}
            lang={lang}
            onCreate={() => setScheduleEditor({ open: true, schedule: null })}
            onEdit={(schedule) => setScheduleEditor({ open: true, schedule })}
            onDelete={(schedule) => setPending({ kind: "delete-schedule", schedule })}
            onEmit={() => setEmitOpen(true)}
          />
        )}
      </div>

      {/* ---- Destructive confirmations ---- */}
      {pending?.kind === "delete-template" && (
        <ConfirmDialog
          t={t}
          tone="danger"
          title="Vorlage löschen"
          body={`Die eigene Vorlage „${pending.template.title || pending.template.id}“ wird aus dem Store entfernt. Laufende Runs bleiben bestehen; neue Starts sind nicht mehr möglich. Eingebaute Vorlagen lassen sich nicht löschen.${confirmError ? `\n\n${confirmError}` : ""}`}
          confirmLabel="Löschen"
          busy={templates.isDeleting}
          onCancel={closePending}
          onConfirm={() => void confirmPending()}
        />
      )}

      {pending?.kind === "delete-schedule" && (
        <ConfirmDialog
          t={t}
          tone="danger"
          title="Zeitplan löschen"
          body={`Der Zeitplan „${pending.schedule.title || pending.schedule.id}“ für „${pending.schedule.template_id}“ wird gelöscht. Ausgelöste Runs und protokollierte Events bleiben erhalten.${confirmError ? `\n\n${confirmError}` : ""}`}
          confirmLabel="Löschen"
          busy={schedules.isDeleting}
          onCancel={closePending}
          onConfirm={() => void confirmPending()}
        />
      )}

      {/* ---- Non-destructive dialogs ---- */}
      {runTarget && (
        <RunTemplateDialog
          template={runTarget}
          busy={templates.isRunning}
          error={templates.actionError}
          outcome={
            templates.runOutcome && templates.runOutcome.templateId === runTarget.id && !templates.runOutcome.rejected
              ? {
                  runId: templates.runOutcome.response.run_id,
                  execution: templates.runOutcome.response.execution,
                  createdTasks: templates.runOutcome.response.created_tasks?.length ?? 0,
                  dagNodes: templates.runOutcome.response.dag_nodes,
                }
              : null
          }
          onClose={() => {
            setRunTarget(null);
            templates.clearRunOutcome();
          }}
          onSubmit={(payload) => void templates.runTemplate(runTarget.id, payload)}
        />
      )}

      {importOpen && (
        <N8nImportDialog
          busy={templates.isImporting}
          error={templates.actionError}
          onClose={() => {
            setImportOpen(false);
            templates.clearRunOutcome();
          }}
          onSubmit={(workflow, title) => {
            void templates.importN8n(workflow, title).then((tpl) => {
              if (tpl) {
                setImportOpen(false);
                setActive("templates");
              }
            });
          }}
        />
      )}

      {detailTarget && (
        <TemplateDetailDialog template={detailTarget} onClose={() => setDetailTarget(null)} />
      )}

      {scheduleEditor.open && (
        <ScheduleEditorDialog
          schedule={scheduleEditor.schedule}
          templateIds={templateIds}
          busy={schedules.isSaving}
          error={schedules.saveError}
          onClose={() => setScheduleEditor({ open: false, schedule: null })}
          onSubmit={(payload) => {
            void schedules.saveSchedule(payload).then((ok) => {
              if (ok) setScheduleEditor({ open: false, schedule: null });
            });
          }}
        />
      )}

      {emitOpen && (
        <EventEmitDialog
          sources={schedules.eventSources}
          busy={schedules.isEmitting}
          error={schedules.actionError}
          onClose={() => {
            setEmitOpen(false);
            schedules.setVerdict(null);
          }}
          onSubmit={(payload) => {
            void schedules.emitEvent(payload).then(() => setEmitOpen(false));
          }}
        />
      )}
    </div>
  );
}

export default WorkflowsView;
