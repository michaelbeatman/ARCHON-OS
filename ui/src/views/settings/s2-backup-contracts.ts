/* Extra wire types for tab 6 — Backup & Update.
 *
 * Kept apart from `s2-contracts.ts` so neither file approaches the 450-line
 * budget. Everything here is a *shape* that the backend really returns; the
 * verification trail per field is in the comment above each interface:
 *
 *   backend/system_updater.py       → get_local_update_status(),
 *                                     get_update_status(), create_snapshot(),
 *                                     list_snapshots(), apply_update(),
 *                                     rollback_snapshot()
 *   backend/hermes_updater.py       → check_hermes_updates(), apply_hermes_update()
 *   backend/db_backup_manager.py    → checkpoint_and_backup(), list_backups(),
 *                                     restore_backup()
 *   scripts/automated_restore_test.py → run_restore_test()
 */

/**
 * `GET /api/v1/system/update/check?local_only=true` → `get_local_update_status()`.
 *
 * This is the fast path: no `git status`, no `git fetch`, so it answers with
 * `status:"local_only"` and withholds `update_available` entirely. A missing
 * `update_available` therefore means "not checked yet", **not** "up to date" —
 * the UI must not render it as a green verdict.
 */
export interface LocalUpdateStatus {
  status?: string;
  local_only?: boolean;
  deployment_mode?: "desktop_solo" | "docker_container" | "git_host";
  desktop_release_url?: string;
  git_available?: boolean;
  version?: string;
  version_codename?: string;
  next_version?: string;
  version_steps?: Record<string, string>;
  auth?: GitHubAuthInfo;
  current_commit?: string;
  branch?: string;
  last_commit_info?: string;
  message?: string;
}

/** `get_github_auth_info()` — whether this instance may push to the origin. */
export interface GitHubAuthInfo {
  has_token?: boolean;
  is_master?: boolean;
  allow_push?: boolean;
  owner?: string;
  can_push?: boolean;
  reason?: string;
}

/**
 * `create_snapshot()` — the manual pre-update snapshot.
 * `databases` / `configs` are made of `{name, size_bytes}` objects and **not** of
 * plain strings; `rollback_snapshot()` reports plain file names instead.
 */
export interface SnapshotFileEntry {
  name?: string;
  size_bytes?: number;
}

export interface CreateSnapshotResult {
  status?: string;
  snapshot_id?: string;
  target_dir?: string;
  databases?: SnapshotFileEntry[];
  configs?: SnapshotFileEntry[];
  message?: string;
}

/**
 * `rollback_snapshot()`. `status:"error"` whenever a *single* file failed
 * (C07-Pfad) — `errors[]` then lists the affected files.
 */
export interface RollbackResult {
  status?: string;
  snapshot_id?: string;
  restored_files?: string[];
  verified_databases?: string[];
  pre_restore_copies?: string[];
  rollbacks?: string[];
  errors?: string[];
  message?: string;
}

/**
 * `apply_update()`.
 *   - `status:"unsupported_in_container"` → no `.git`, so `git pull` is
 *     impossible. Not an error the user can retry.
 *   - `status:"success"` + `restart_required:true` → the Docker image runs
 *     without `--reload`; the process must be restarted by the operator.
 */
export interface ApplyUpdateResult {
  status?: string;
  step?: string;
  message?: string;
  new_commit?: string;
  git_output?: string;
  restart_required?: boolean;
  reload_mode?: string;
  snapshot?: CreateSnapshotResult | null;
}

/** `apply_hermes_update()` — Docker pull + atomic container recreate. */
export interface HermesApplyResult {
  status?: string;
  message?: string;
  channel?: string;
  logs?: string[];
  container_recreated?: boolean;
  restart_required?: boolean;
}

/**
 * `POST /api/system/backup-db/restore` dry-run answer (`confirmed:false`):
 * `{status:"dry_run", restored:false, integrity:"ok", backup, target, ...}`.
 * The integrity triple (`integrity_check` + `quick_check` + `foreign_key_check`)
 * already ran at this point, so a green dry-run is a real precondition.
 */
export interface DbRestoreDryRun {
  status?: string;
  restored?: boolean;
  dry_run?: boolean;
  backup?: string;
  target?: string;
  integrity?: string;
  rollback_ok?: boolean | null;
  audit_status?: string;
  audit_event_id?: string;
  message?: string;
}

/**
 * Body of the 503 that a restore without a GoBD proof returns:
 * `{detail, audit_status, failure_reason, backup, target}`.
 * Rendered as-is — the wording comes from the backend on purpose.
 */
export interface DbRestoreBlockedDetail {
  detail?: string;
  audit_status?: string;
  failure_reason?: string;
  backup?: string;
  target?: string;
}

/** `restore_test_history.json` entry statuses. */
export const RESTORE_TEST_STATUS = ["PASSED", "FAILED", "SKIPPED"] as const;

/** Hermes update channels accepted by `apply_hermes_update(channel=…)`. */
export const HERMES_CHANNELS: ReadonlyArray<{ value: string; labelKey: string; fallback: string }> = [
  { value: "latest", labelKey: "settings.backup.hermes_channel_latest", fallback: "latest (Release)" },
  { value: "main", labelKey: "settings.backup.hermes_channel_main", fallback: "main (Nightly)" },
];

/** Tag written into `snapshot_meta.json` by the manual snapshot button. */
export const MANUAL_SNAPSHOT_TAG = "manual";
