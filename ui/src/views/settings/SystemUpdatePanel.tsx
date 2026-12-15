/* System update panel (tab 6, part 1).
 *
 * Three cards, each keyed to one real backend answer:
 *   1. `get_update_status()` — version / commits behind / auth / message.
 *      `status:"offline_or_error"` is a *known* state (git fetch failed) and
 *      renders in warning tone, not as a crash.
 *   2. `get_local_changes()` — the porcelain file list that `apply_update()`
 *      will stash + re-apply. Non-empty is not an error, but it must be visible
 *      before the operator triggers the update.
 *   3. `list_snapshots()` / `create_snapshot()` / `rollback_snapshot()`.
 *
 * Destructive actions (`apply`, `rollback`) are routed through `ConfirmDialog`.
 * The pending intent lives in the `SystemUpdateDialogs` wrapper, whose state
 * comes from `useSystemUpdate` — the cards only raise it.
 */

import { useState } from "react";
import { CloudDownload, RotateCcw, Save, RefreshCw, GitBranch, ShieldCheck } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { ConfirmDialog } from "@/components/ui";
import { Busy, InfoRow, Panel, ResultBanner } from "./SettingsKit";
import type { SnapshotEntry } from "./s2-backup-tab-contracts";
import type { UseSystemUpdate } from "./useSystemUpdate";
import { MANUAL_SNAPSHOT_TAG } from "./s2-backup-contracts";
import { UpdateResultBlock } from "./UpdateResultBlock";
import type { TFn } from "./shared";

function shortCommit(value?: string): string {
  if (!value) return "—";
  return value.slice(0, 7);
}

function UpdateStatusCard({
  state,
  t,
  onRequestApply,
}: {
  state: UseSystemUpdate;
  t: TFn;
  onRequestApply: () => void;
}) {
  const check = state.check;
  const offline = check?.status === "offline_or_error";
  const containerNoGit = check?.git_available === false;
  const hostUpdaterReady = Boolean(check?.host_updater_available);
  const currentShort = shortCommit(check?.current_commit);
  const remoteShort = shortCommit(check?.remote_commit);
  const commitDiffers =
    Boolean(check?.current_commit && check?.remote_commit) &&
    check?.current_commit !== "Image-Build" &&
    currentShort !== remoteShort;

  return (
    <Panel
      title={t("settings.backup.update_title", "System-Update")}
      description={t(
        "settings.backup.update_desc",
        "Vergleicht den lokalen Stand mit origin/main. Das Anwenden ist ein git pull --rebase mit Pre-Update-Snapshot.",
      )}
      actions={
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void state.refresh()}
          disabled={state.isChecking}
        >
          {state.isChecking ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          <span>{t("settings.backup.check", "Prüfen")}</span>
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral">
          {t("settings.backup.installed", "Installiert")} {check?.version ?? "…"}
        </Badge>
        {check?.remote_version && (
          <Badge tone="neutral">
            {t("settings.backup.remote", "Remote")} {check.remote_version}
          </Badge>
        )}
        {containerNoGit && (
          <Badge tone={commitDiffers ? "warning" : "info"}>
            {t("settings.backup.container_no_git", "Container ohne .git")}
          </Badge>
        )}
        {commitDiffers && (
          <Badge tone="warning">
            {t("settings.backup.commit_differs", "Build {local} ≠ origin {remote}", {
              local: currentShort,
              remote: remoteShort,
            })}
          </Badge>
        )}
        {state.hasUpdate && (
          <Badge tone="warning">
            {t("settings.backup.commits_behind", "{n} Commits hinter origin", {
              n: String(check?.commits_behind ?? 0),
            })}
          </Badge>
        )}
        {state.isChecked && !state.hasUpdate && !commitDiffers && (
          <Badge tone="success">{t("settings.backup.up_to_date", "Aktuell")}</Badge>
        )}
        {!state.isChecked && !offline && !commitDiffers && (
          <Badge tone="neutral">
            {t("settings.backup.unchecked", "Nicht geprüft")}
          </Badge>
        )}
        {offline && <Badge tone="danger">{t("settings.backup.offline", "GitHub nicht erreichbar")}</Badge>}
      </div>

      {containerNoGit && (
        <ResultBanner
          tone={commitDiffers ? "warning" : "info"}
          message={
            commitDiffers
              ? t(
                  "settings.backup.container_ahead_hint",
                  "Container-Build ({local}) weicht von GitHub origin/main ({remote}) ab — lokale Commits und git push bitte direkt auf dem Host ausführen.",
                  { local: currentShort, remote: remoteShort },
                )
              : check?.push_hint ||
                t(
                  "settings.backup.container_hint",
                  "Container-Betrieb ohne lokales .git: Remote-Abgleich prüft nur GitHub; lokale Host-Commits und git push laufen auf dem Host.",
                )
          }
        />
      )}

      <div className="grid gap-1.5 sm:grid-cols-2">
        <InfoRow
          label={t("settings.backup.commit", "Commit")}
          value={shortCommit(check?.current_commit)}
          mono
        />
        <InfoRow
          label={t("settings.backup.branch", "Branch")}
          value={check?.branch ?? "—"}
          mono
        />
        <InfoRow
          label={t("settings.backup.remote_commit", "Remote-Commit")}
          value={shortCommit(check?.remote_commit)}
          mono
        />
        <InfoRow
          label={t("settings.backup.next_version", "Nächste Version")}
          value={check?.next_version ?? "—"}
          mono
        />
      </div>

      {check?.last_commit_info && (
        <p className="flex items-start gap-1.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
          <GitBranch className="mt-0.5 w-3 h-3 shrink-0" />
          <span className="select-text break-words">{check.last_commit_info}</span>
        </p>
      )}

      {check?.message && (
        <p className="select-text break-words text-[11px] leading-snug text-[var(--text-secondary)]">
          {check.message}
        </p>
      )}

      {(check?.incoming_commits?.length ?? 0) > 0 && (
        <ul className="max-h-32 space-y-0.5 overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          {(check?.incoming_commits ?? []).map((line) => (
            <li key={line} className="select-text truncate" title={line}>
              {line}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
        <Button
          variant="primary"
          size="xs"
          onClick={() => onRequestApply()}
          disabled={state.isApplying || state.isLoading || (containerNoGit && !hostUpdaterReady)}
        >
          <CloudDownload className="w-3 h-3" />
          <Busy pending={state.isApplying}>{t("settings.backup.apply", "Update anwenden")}</Busy>
        </Button>
        <span className="text-[10px] leading-snug text-[var(--text-muted)]">
          {containerNoGit && !hostUpdaterReady
            ? t(
                "settings.backup.apply_container_disabled",
                "Im Container ohne .git deaktiviert — Host-Updater (scripts/start_host_updater.ps1) starten oder Update auf dem Host ausführen.",
              )
            : hostUpdaterReady
              ? t(
                  "settings.backup.apply_host_passkey",
                  "Passkey-geschützt · stößt git pull + docker compose build über den Host-Updater an.",
                )
              : t(
                  "settings.backup.apply_hint",
                  "Erstellt vorher automatisch einen Snapshot und stasht lokale Änderungen.",
                )}
        </span>
      </div>
    </Panel>
  );
}

function LocalChangesCard({ state, t }: { state: UseSystemUpdate; t: TFn }) {
  const containerNoGit = state.check?.git_available === false;
  const files = state.local?.files ?? [];
  const total = state.local?.total ?? files.length;

  return (
    <Panel
      title={t("settings.backup.local_title", "Lokale Änderungen")}
      description={t(
        "settings.backup.local_desc",
        "git status --porcelain. Diese Dateien werden beim Update gestasht und danach wieder eingespielt.",
      )}
      actions={
        containerNoGit ? (
          <Badge tone="neutral">{t("settings.backup.local_no_git_badge", "Kein .git im Container")}</Badge>
        ) : (
          <Badge tone={total > 0 ? "warning" : "neutral"}>
            {t("settings.backup.local_count", "{n} Dateien", { n: String(total) })}
          </Badge>
        )
      }
    >
      {containerNoGit ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t(
            "settings.backup.local_container_notice",
            "Im Docker-Container ist kein .git vorhanden — lokale Dateiänderungen und ungesendete Commits bitte auf dem Host per git status prüfen.",
          )}
        </p>
      ) : files.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t("settings.backup.local_clean", "Arbeitskopie ist sauber.")}
        </p>
      ) : (
        <ul className="max-h-40 space-y-0.5 overflow-y-auto font-mono text-[10px] leading-relaxed">
          {files.map((file) => (
            <li
              key={`${file.status ?? ""}-${file.path ?? file.file ?? ""}`}
              className="flex items-baseline gap-1.5"
            >
              <span className="shrink-0 text-[var(--status-warning)]">{file.status ?? "?"}</span>
              <span className="select-text truncate text-[var(--text-secondary)]" title={file.path ?? file.file}>
                {file.path ?? file.file ?? "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="flex items-start gap-1.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
        <ShieldCheck className="mt-0.5 w-3 h-3 shrink-0" />
        {t(
          "settings.backup.local_note",
          "config-Dateien sind per skip-worktree geschützt und werden vom Stash ausgenommen.",
        )}
      </p>
    </Panel>
  );
}

function SnapshotCard({
  state,
  t,
  onRequestRollback,
}: {
  state: UseSystemUpdate;
  t: TFn;
  onRequestRollback: (snapshotId: string) => void;
}) {
  const [tag, setTag] = useState(MANUAL_SNAPSHOT_TAG);

  return (
    <Panel
      title={t("settings.backup.snapshots_title", "Snapshots")}
      description={t(
        "settings.backup.snapshots_desc",
        "Vollständige Sicherung aller SQLite-Datenbanken und Konfigurationsdateien. Ein Rollback spielt den Snapshot zurück.",
      )}
      actions={
        <Badge tone="neutral">
          {t("settings.backup.snapshot_count", "{n} vorhanden", {
            n: String(state.snapshots.length),
          })}
        </Badge>
      }
    >
      <div className="flex flex-wrap items-end gap-1.5">
        <Input
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          placeholder={MANUAL_SNAPSHOT_TAG}
          aria-label={t("settings.backup.snapshot_tag", "Snapshot-Tag")}
          className="w-40"
        />
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void state.createSnapshot(tag)}
          disabled={state.isSnapshotting}
        >
          <Save className="w-3 h-3" />
          <Busy pending={state.isSnapshotting}>{t("settings.backup.snapshot_create", "Snapshot erstellen")}</Busy>
        </Button>
      </div>

      {state.snapshots.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t("settings.backup.snapshots_empty", "Noch keine Snapshots vorhanden.")}
        </p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {state.snapshots.map((snapshot: SnapshotEntry) => (
            <li
              key={snapshot.snapshot_id}
              className="flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-1.5"
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-[10.5px] text-[var(--text-primary)]" title={snapshot.snapshot_id}>
                  {snapshot.snapshot_id}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {snapshot.tag ?? "—"} · {snapshot.created_at ?? "—"}
                </p>
              </div>
              <Button
                variant="danger"
                size="xs"
                onClick={() => onRequestRollback(snapshot.snapshot_id)}
                disabled={state.isRollingBack}
              >
                <RotateCcw className="w-3 h-3" />
                {t("settings.backup.rollback", "Rollback")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function SystemUpdatePanel({
  state,
  t,
  onRequestApply,
  onRequestRollback,
}: {
  state: UseSystemUpdate;
  t: TFn;
  onRequestApply: () => void;
  onRequestRollback: (snapshotId: string) => void;
}) {
  return (
    <div className="space-y-3">
      <UpdateStatusCard state={state} t={t} onRequestApply={onRequestApply} />
      <LocalChangesCard state={state} t={t} />
      <SnapshotCard state={state} t={t} onRequestRollback={onRequestRollback} />
      <UpdateResultBlock state={state} t={t} />
    </div>
  );
}

/**
 * The two destructive gates of tab 6, part 1.
 *
 * `pending` is owned by the tab so there is exactly one place that can open a
 * destructive dialog — the cards and this component share the same setter.
 */
export type UpdatePending =
  | { kind: "apply" }
  | { kind: "rollback"; snapshotId: string }
  | null;

export function SystemUpdateDialogs({
  state,
  pending,
  setPending,
  t,
}: {
  state: UseSystemUpdate;
  pending: UpdatePending;
  setPending: (next: UpdatePending) => void;
  t: TFn;
}) {
  if (pending?.kind === "apply") {
    return (
      <ConfirmDialog
        open
        tone="default"
        title={t("settings.backup.confirm_apply_title", "System-Update anwenden?")}
        description={t(
          "settings.backup.confirm_apply_body",
          "Es wird ein Pre-Update-Snapshot erstellt, danach läuft git pull --rebase origin main. Lokale Änderungen werden gestasht und wieder eingespielt; bei Konflikten bleibt der Upstream-Stand. Anschließend ist ein Container-Neustart nötig.",
        )}
        confirmLabel={t("settings.backup.apply", "Update anwenden")}
        loading={state.isApplying}
        onClose={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          void state.applyUpdate();
        }}
      />
    );
  }

  if (pending?.kind === "rollback") {
    return (
      <ConfirmDialog
        open
        tone="danger"
        title={t("settings.backup.confirm_rollback_title", "Rollback aus Snapshot?")}
        description={t(
          "settings.backup.confirm_rollback_body",
          "Alle Datenbanken und Konfigurationsdateien werden durch den Stand aus {id} ersetzt. Vorher wird je Datenbank eine pre_restore-Kopie angelegt; schlägt die Verifikation fehl, wird automatisch zurückgerollt. Laufende Schreibzugriffe können den Rollback blockieren.",
          { id: pending.snapshotId },
        )}
        confirmLabel={t("settings.backup.rollback", "Rollback")}
        loading={state.isRollingBack}
        onClose={() => setPending(null)}
        onConfirm={() => {
          const id = pending.snapshotId;
          setPending(null);
          void state.rollback(id);
        }}
      />
    );
  }

  return null;
}
