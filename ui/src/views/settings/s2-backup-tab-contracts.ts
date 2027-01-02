/* Tab 6 contract surface — Backup & Update.
 *
 * Split out of `s2-contracts.ts` (which crossed the 450-line budget) because
 * tab 6 alone has ~25 wire shapes. Endpoint sources, all read from the routers:
 *   archon/routers/system.py           → /api/v1/system/update/*, /api/system/backup-db/*
 *   archon/routers/updater.py          → /api/v1/hermes/update/*
 *   archon/routers/operations_sysops.py → /api/operations/backup/restore-test
 *   backend/system_updater.py / hermes_updater.py / db_backup_manager.py
 *   scripts/automated_restore_test.py  → run_restore_test() report
 *
 * Shapes that only tab 6 needs *in addition* to these live in
 * `s2-backup-contracts.ts`: LocalUpdateStatus, SnapshotFileEntry,
 * CreateSnapshotResult, RollbackResult, ApplyUpdateResult, HermesApplyResult,
 * DbRestoreDryRun, DbRestoreBlockedDetail.
 *
 * No React, no fetching.
 */

/* -------------------------------------------------------------------------- *
 * Tab 6 — Backup & Update
 * -------------------------------------------------------------------------- */

export const SYS_UPDATE_CHECK_API = "/api/v1/system/update/check";
export const SYS_UPDATE_LOCAL_CHANGES_API = "/api/v1/system/update/local-changes";
export const SYS_UPDATE_BACKUP_API = "/api/v1/system/update/backup";
export const SYS_UPDATE_APPLY_API = "/api/v1/system/update/apply";
export const SYS_UPDATE_SNAPSHOTS_API = "/api/v1/system/update/snapshots";
export const SYS_UPDATE_ROLLBACK_API = "/api/v1/system/update/rollback";
export const HERMES_UPDATE_CHECK_API = "/api/v1/hermes/update/check";
export const HERMES_UPDATE_APPLY_API = "/api/v1/hermes/update/apply";
export const DB_BACKUP_LIST_API = "/api/system/backup-db/list";
export const DB_BACKUP_CREATE_API = "/api/system/backup-db";
export const DB_BACKUP_RESTORE_API = "/api/system/backup-db/restore";
export const RESTORE_TEST_API = "/api/operations/backup/restore-test";

/** One entry of `parse_porcelain_status()`. */
export interface ChangedFile {
  status?: string;
  path?: string;
  file?: string;
}

/** `get_update_status()` (`backend/system_updater.py`). */
export interface SystemUpdateStatus {
  /** `success` | `partial` | `offline_or_error` */
  status?: string;
  source?: string;
  deployment_mode?: "desktop_solo" | "docker_container" | "git_host";
  desktop_release_url?: string;
  git_available?: boolean;
  host_updater_available?: boolean;
  push_hint?: string;
  version?: string;
  remote_version?: string;
  version_newer?: boolean;
  version_codename?: string;
  next_version?: string;
  auth?: Record<string, unknown>;
  update_available?: boolean;
  current_commit?: string;
  remote_commit?: string;
  branch?: string;
  last_commit_info?: string;
  commits_behind?: number;
  /** `git log --oneline` lines. */
  incoming_commits?: string[];
  has_local_changes?: boolean;
  changed_files_count?: number;
  changed_files?: ChangedFile[];
  message?: string;
}

/** `get_local_changes()`. */
export interface LocalChangesResponse {
  status?: string;
  has_local_changes?: boolean;
  total?: number;
  files?: ChangedFile[];
  message?: string;
}

/** `snapshot_meta.json` from `list_snapshots()`. */
export interface SnapshotEntry {
  snapshot_id: string;
  tag?: string;
  created_at?: string;
  databases?: string[];
  configs?: string[];
}

export interface SnapshotsResponse {
  status?: string;
  snapshots?: SnapshotEntry[];
}

/** `create_snapshot()` / `apply_update()` / `rollback_snapshot()` results. */
export interface UpdateActionResult {
  status?: string;
  message?: string;
  step?: string;
  snapshot_id?: string;
  target_dir?: string;
  databases?: string[];
  configs?: string[];
  snapshot?: { snapshot_id?: string } | null;
  new_commit?: string;
  git_output?: string;
  restart_required?: boolean;
  restored?: string[];
  verified?: string[];
  errors?: string[];
}

/** `check_hermes_updates()`. */
export interface HermesUpdateStatus {
  status?: string;
  target?: string;
  repo?: string;
  repo_url?: string;
  installed_version?: string;
  installed_codename?: string;
  installed_sha?: string;
  installed_sha_short?: string;
  container_status?: string;
  update_available?: boolean;
  is_latest_release?: boolean;
  commits_behind?: number;
  latest_release?: string | null;
  latest_release_tag?: string | null;
  latest_release_name?: string | null;
  latest_release_date?: string | null;
  latest_release_url?: string | null;
  release_notes?: string;
  latest_commit_sha?: string | null;
  latest_commit_sha_short?: string | null;
  latest_commit_date?: string | null;
  latest_commit_msg?: string | null;
  incoming_commits?: string[];
  checked_at?: string;
  message?: string;
  logs?: string[];
}

/** `list_backups()` — `.db.gz` ring buffer entries. */
export interface DbBackupEntry {
  file_name: string;
  size_bytes: number;
  created_at: string;
}

export interface DbBackupListResponse {
  status?: string;
  backups?: DbBackupEntry[];
}

/** `checkpoint_and_backup()`. */
export interface DbBackupResult {
  /** `success` | `error` — `error` whenever *any* target failed. */
  status?: string;
  timestamp?: string;
  keep_days?: number;
  backup_dir?: string;
  backed_up_count?: number;
  db_backed_up_count?: number;
  expected_targets?: number;
  failed_targets?: string[];
  errors?: string[];
  error?: string | null;
  backups?: Array<Record<string, unknown>>;
  message?: string;
}

/**
 * `restore_backup()`. Called with `confirmed:false` it answers `status:"dry_run"`
 * after decompressing and running `integrity_check`/`quick_check`/
 * `foreign_key_check` — the pre-flight the UI must show before the real restore.
 * A real restore without a GoBD audit proof comes back as **503** with
 * `{detail, audit_status, failure_reason}`.
 */
export interface DbRestoreResult {
  status?: string;
  restored?: boolean;
  backup?: string;
  target?: string;
  integrity?: string;
  dry_run?: boolean;
  pre_restore?: string;
  audit_status?: string;
  failure_reason?: string;
  audit_event_id?: string;
  message?: string;
}

/** `run_restore_test()` report (`scripts/automated_restore_test.py`). */
export interface RestoreTestDetail {
  database?: string;
  source_path?: string;
  source_exists?: boolean;
  source_size_bytes?: number;
  integrity_check?: string;
  foreign_key_check?: string;
  smoke_test?: string;
  record_count?: number;
  /** `PASSED` | `FAILED` | `SKIPPED` */
  status?: string;
  skip_reason?: string;
  error?: string | null;
  source_kind?: string;
}

export interface RestoreTestReport {
  timestamp?: string;
  /** `PASSED` | `FAILED` — fail-closed until every artefact verified. */
  overall_status?: string;
  databases_checked?: number;
  databases_failed?: number;
  databases_skipped?: number;
  details?: RestoreTestDetail[];
  duration_seconds?: number;
  litestream_preflight?: Record<string, unknown>;
}

/**
 * `GET /api/operations/backup/restore-test`.
 * `status:"no_data"` + `data_sufficient:false` means the history file is
 * missing — that is a data gap, **not** a green result.
 */
export interface RestoreTestHistoryResponse {
  status?: string;
  checked?: boolean;
  data_sufficient?: boolean;
  reason?: string;
  history?: RestoreTestReport[];
  latest?: RestoreTestReport | null;
}

export interface RestoreTestRunResponse {
  status?: string;
  report?: RestoreTestReport;
  message?: string;
}
