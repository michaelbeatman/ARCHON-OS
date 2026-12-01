/* Tab 3 — composition: schedules, event log, delivery policies.
 *
 * The dialogs live in the shell (schedule editor, event emit); this component
 * only composes the three panels and forwards the error banners the hook
 * reports for create/update/delete.
 */

import { ErrorBanner } from "./WorkflowsKit";
import { ScheduleListPanel } from "./ScheduleListPanel";
import { EventLogPanel, PolicyPanel } from "./EventLogPanel";
import type { useWorkflowSchedules } from "./useWorkflowSchedules";
import type { WorkflowSchedule } from "./contracts-schedule";

type ScheduleState = ReturnType<typeof useWorkflowSchedules>;

export interface ScheduleTabProps {
  state: ScheduleState;
  lang: string;
  onCreate: () => void;
  onEdit: (schedule: WorkflowSchedule) => void;
  onDelete: (schedule: WorkflowSchedule) => void;
  onEmit: () => void;
}

export function ScheduleTab({
  state,
  lang,
  onCreate,
  onEdit,
  onDelete,
  onEmit,
}: ScheduleTabProps) {
  return (
    <div className="space-y-3">
      {state.actionError && (
        <ErrorBanner error={state.actionError} onDismiss={() => state.setActionError(null)} />
      )}
      {state.saveError && <ErrorBanner error={state.saveError} />}
      {state.deleteError && <ErrorBanner error={state.deleteError} />}

      <ScheduleListPanel
        schedules={state.schedules}
        activeCount={state.activeScheduleCount}
        isLoading={state.isLoading}
        error={state.error}
        lang={lang}
        onReload={() => void state.reloadSchedules()}
        onCreate={onCreate}
        onEdit={onEdit}
        onDelete={onDelete}
      />

      <EventLogPanel
        events={state.events}
        sources={state.eventSources}
        source={state.eventSource}
        isLoading={state.isLoadingEvents}
        error={state.eventsError}
        isReplaying={state.isReplaying}
        verdict={state.verdict}
        lang={lang}
        onSourceChange={state.setEventSource}
        onReload={() => void state.reloadEvents()}
        onReplay={(id) => void state.replayEvent(id)}
        onEmit={onEmit}
        onDismissVerdict={() => state.setVerdict(null)}
      />

      <PolicyPanel
        policies={state.policies}
        sources={state.policySources}
        targets={state.policyTargets}
        isLoading={state.isLoadingPolicies}
        error={state.policiesError}
        isSaving={state.isSavingPolicy}
        onReload={() => void state.reloadPolicies()}
        onSave={(payload) => void state.savePolicy(payload)}
      />
    </div>
  );
}
