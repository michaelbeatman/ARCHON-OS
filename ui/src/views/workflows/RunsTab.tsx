/* Tab 2 — composition: run list, run detail, checkpoint portal.
 *
 * The three resume paths are kept visually distinct because they mean different
 * things: `resume` (queued background task), `resume-suspended` (real executor
 * continuation from node states), `checkpoints/{id}/resume` (flag only).
 */

import { Banner, ErrorBanner, Panel, StatusPill } from "./WorkflowsKit";
import { RunListPanel } from "./RunListPanel";
import { CheckpointPanel, RunDetailPanel } from "./RunDetailPanel";
import type { useWorkflowRuns } from "./useWorkflowRuns";

type RunsState = ReturnType<typeof useWorkflowRuns>;

export function RunsTab({ state, lang }: { state: RunsState; lang: string }) {
  const outcome = state.resumeOutcome;

  const onResume = (runId: string, mode: "run" | "suspended") => {
    if (mode === "suspended") void state.resumeSuspended(runId);
    else void state.resumeRun(runId);
  };

  return (
    <div className="space-y-3">
      {state.actionError && (
        <ErrorBanner error={state.actionError} onDismiss={() => state.setActionError(null)} />
      )}

      {outcome && (
        <Banner
          tone={
            outcome.progressed
              ? "success"
              : outcome.status === "resume_blocked" || outcome.status === "skipped"
                ? "warning"
                : "info"
          }
          title={
            outcome.progressed
              ? "Fortsetzung angestoßen"
              : outcome.kind === "checkpoint"
                ? "Checkpoint reaktiviert"
                : "Keine Fortsetzung"
          }
          message={outcome.message}
          hint={
            outcome.missingOutputs && outcome.missingOutputs.length > 0
              ? `Betroffene Knoten: ${outcome.missingOutputs.join(", ")}`
              : undefined
          }
          onDismiss={() => state.setResumeOutcome(null)}
        />
      )}

      {state.detailId ? (
        <RunDetailPanel
          run={state.detail}
          isLoading={state.isLoadingDetail}
          error={state.detailError}
          busyKey={state.busyKey}
          lang={lang}
          onBack={state.closeDetail}
          onResume={onResume}
        />
      ) : (
        <RunListPanel
          runs={state.runs}
          isLoading={state.isLoading}
          error={state.error}
          busyKey={state.busyKey}
          lang={lang}
          onReload={() => void state.reloadRuns()}
          onOpen={(runId) => void state.openDetail(runId)}
          onResume={(runId) => {
            const hit = state.runs.find((r) => r.run_id === runId);
            const suspended = (hit?.status ?? "").toLowerCase() === "suspended";
            onResume(runId, suspended ? "suspended" : "run");
          }}
        />
      )}

      <CheckpointPanel
        checkpoints={state.checkpoints}
        isLoading={state.isLoadingCps}
        error={state.cpError}
        busyKey={state.busyKey}
        lang={lang}
        onReload={() => void state.reloadCheckpoints()}
        onResume={(id) => void state.resumeCheckpoint(id)}
      />

      <Panel
        title="Resume-Pfade"
        description="Drei Endpunkte, drei Bedeutungen — die Ansicht verwechselt sie nicht."
      >
        <ul className="space-y-1.5 text-xs leading-snug text-[var(--text-secondary)]">
          <li className="flex flex-wrap items-center gap-2">
            <StatusPill status="resume_scheduled" />
            <span>
              <code className="font-mono font-sans! text-xs">dag/runs/{"{id}"}/resume</code> — plant einen Task ein.
              Der Lauf schreitet im Hintergrund fort; die Antwort ist kein Ergebnis.
            </span>
          </li>
          <li className="flex flex-wrap items-center gap-2">
            <StatusPill status="suspended" />
            <span>
              <code className="font-mono font-sans! text-xs">runs/{"{id}"}/resume-suspended</code> — der echte Executor.
              Abgeschlossene Knoten werden über den Fingerprint-Cache übersprungen, nicht neu ausgeführt.
            </span>
          </li>
          <li className="flex flex-wrap items-center gap-2">
            <StatusPill status="resumed" />
            <span>
              <code className="font-mono font-sans! text-xs">checkpoints/{"{id}"}/resume</code> — setzt nur ein Flag.
              Reaktiviert den Snapshot, startet aber keinen Lauf.
            </span>
          </li>
        </ul>
      </Panel>
    </div>
  );
}
