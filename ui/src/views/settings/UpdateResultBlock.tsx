/* Post-action verdicts for tab 6, part 1 (system update & rollback).
 *
 * Both endpoints answer HTTP 200 even when the action failed or was refused
 * (`unsupported_in_container`, `error`, a partial rollback). The verdict is
 * therefore read from `status`, never from the transport, and the message text
 * comes straight from the backend without re-wording.
 */

import { Badge, Button } from "@/components/ui";
import { InfoRow, Panel } from "./SettingsKit";
import type { UseSystemUpdate } from "./useSystemUpdate";
import type { TFn } from "./shared";

function shortCommit(value?: string): string {
  if (!value) return "—";
  return value.slice(0, 7);
}

export function UpdateResultBlock({ state, t }: { state: UseSystemUpdate; t: TFn }) {
  const applied = state.applyResult;
  const rolled = state.rollbackResult;
  if (!applied && !rolled) return null;

  return (
    <div className="space-y-2">
      {applied && (
        <Panel
          title={t("settings.backup.apply_result", "Ergebnis: Update")}
          actions={
            <Button variant="ghost" size="xs" onClick={state.dismissApplyResult}>
              {t("common.close", "Schließen")}
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={applied.status === "success" ? "success" : "danger"}>
              {applied.status ?? "?"}
            </Badge>
            {/*
              `restart_required` is set even on success: the production image
              runs without --reload, so the code is on disk but not live.
            */}
            {applied.restart_required && (
              <Badge tone="warning">
                {t("settings.backup.restart_required", "Container-Neustart erforderlich")}
              </Badge>
            )}
            {applied.new_commit && <Badge tone="neutral">{shortCommit(applied.new_commit)}</Badge>}
          </div>
          {applied.message && (
            <p className="select-text break-words text-xs leading-snug text-[var(--text-secondary)]">
              {applied.message}
            </p>
          )}
          {applied.snapshot?.snapshot_id && (
            <InfoRow
              label={t("settings.backup.pre_snapshot", "Pre-Update-Snapshot")}
              value={applied.snapshot.snapshot_id}
              mono
            />
          )}
          {applied.git_output && (
            <pre className="max-h-32 overflow-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2 font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
              {applied.git_output}
            </pre>
          )}
        </Panel>
      )}

      {rolled && (
        <Panel
          title={t("settings.backup.rollback_result", "Ergebnis: Rollback")}
          actions={
            <Button variant="ghost" size="xs" onClick={state.dismissRollbackResult}>
              {t("common.close", "Schließen")}
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={rolled.status === "success" ? "success" : "danger"}>
              {rolled.status ?? "?"}
            </Badge>
            <Badge tone="neutral">
              {t("settings.backup.rollback_files", "{n} Dateien", {
                n: String(rolled.restored_files?.length ?? 0),
              })}
            </Badge>
            {/*
              `rollbacks[]` lists databases the updater had to revert because the
              post-replace verification failed — visible evidence, not noise.
            */}
            {(rolled.rollbacks?.length ?? 0) > 0 && (
              <Badge tone="warning">
                {t("settings.backup.rollback_reverted", "{n} zurückgerollt", {
                  n: String(rolled.rollbacks?.length ?? 0),
                })}
              </Badge>
            )}
          </div>
          {rolled.message && (
            <p className="select-text break-words text-xs leading-snug text-[var(--text-secondary)]">
              {rolled.message}
            </p>
          )}
          {(rolled.errors?.length ?? 0) > 0 && (
            <ul className="space-y-0.5 font-mono font-sans! text-xs text-[var(--status-danger)]">
              {(rolled.errors ?? []).map((line) => (
                <li key={line} className="select-text break-words">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}
