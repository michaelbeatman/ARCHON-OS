/* State for tab 6, part 2 — Hermes core updater, DB backup & restore.
 *
 * Endpoints and their RBAC:
 *   GET  /api/v1/hermes/update/check    → router-level `forbid_viewer_writes`
 *   POST /api/v1/hermes/update/apply   → explicit `role != "admin"` → **403**
 *   GET  /api/system/backup-db/list    → public
 *   POST /api/system/backup-db         → `_require_admin` → **503**
 *   POST /api/system/backup-db/restore → `_require_admin` → **503**
 *   GET  /api/operations/backup/restore-test  → public, may answer `no_data`
 *   POST /api/operations/backup/restore-test  → `require_admin_or_503`, **503**
 *
 * The three behaviours the UI has to respect:
 *   1. Restore is a **two-step** operation. `confirmed:false` runs the full
 *      integrity triple (`integrity_check`, `quick_check`, `foreign_key_check`)
 *      on a decompressed temp copy and answers `status:"dry_run"`. Only a
 *      second call with `confirmed:true` touches the live file.
 *   2. A restore that cannot prove a GoBD audit event returns **503** with
 *      `{detail, audit_status, failure_reason}`. `restore_applied` may be true
 *      even then — so "Datei ausgetauscht" and "Restore bestätigt" are two
 *      different statements and are rendered as such.
 *   3. `restore-test` history is `no_data` when the history file is missing.
 *      That is a data gap (`checked:false`), never a green result.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  DB_BACKUP_CREATE_API,
  DB_BACKUP_LIST_API,
  DB_BACKUP_RESTORE_API,
  HERMES_UPDATE_APPLY_API,
  HERMES_UPDATE_CHECK_API,
  RESTORE_TEST_API,
  type DbBackupEntry,
  type DbBackupListResponse,
  type DbBackupResult,
  type HermesUpdateStatus,
  type RestoreTestHistoryResponse,
  type RestoreTestReport,
  type RestoreTestRunResponse,
} from "./s2-backup-tab-contracts";
import {
  type DbRestoreBlockedDetail,
  type DbRestoreDryRun,
  type HermesApplyResult,
} from "./s2-backup-contracts";
import { toSettingsError, type SettingsError } from "./shared";

/** `{\n  "detail": {…} }` from FastAPI's HTTPException(status_code=503). */
interface HttpDetailEnvelope {
  detail?: DbRestoreBlockedDetail | string;
}

function asBlocked(err: unknown): DbRestoreBlockedDetail | null {
  if (typeof err !== "object" || err === null) return null;
  const detail = (err as HttpDetailEnvelope).detail;
  if (typeof detail === "object" && detail !== null) return detail;
  if (typeof detail === "string") return { detail };
  return null;
}

export function useBackupRestore() {
  const { t } = useI18n();
  const [backups, setBackups] = useState<DbBackupEntry[]>([]);
  const [hermes, setHermes] = useState<HermesUpdateStatus | null>(null);
  const [history, setHistory] = useState<RestoreTestHistoryResponse | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [isBackingUp, setBackingUp] = useState(false);
  const [isDryRunning, setDryRunning] = useState(false);
  const [isRestoring, setRestoring] = useState(false);
  const [isTesting, setTesting] = useState(false);
  const [isHermesChecking, setHermesChecking] = useState(false);
  const [isHermesApplying, setHermesApplying] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backupResult, setBackupResult] = useState<DbBackupResult | null>(null);
  const [dryRun, setDryRun] = useState<DbRestoreDryRun | null>(null);
  const [blocked, setBlocked] = useState<DbRestoreBlockedDetail | null>(null);
  const [hermesResult, setHermesResult] = useState<HermesApplyResult | null>(null);
  const [testReport, setTestReport] = useState<RestoreTestReport | null>(null);
  const ticket = useRef(0);

  const loadHermes = useCallback(
    async (force: boolean) => {
      setHermesChecking(true);
      try {
        const url = force ? `${HERMES_UPDATE_CHECK_API}?force=true` : HERMES_UPDATE_CHECK_API;
        const res = await apiFetch<HermesUpdateStatus>(url).catch(() => null);
        setHermes(res);
      } finally {
        setHermesChecking(false);
      }
    },
    [],
  );

  const loadRestoreTest = useCallback(async () => {
    const res = await apiFetch<RestoreTestHistoryResponse>(RESTORE_TEST_API).catch(() => null);
    setHistory(res);
  }, []);

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    try {
      // Three independent public reads. Each gets its own `.catch` so a single
      // outage does not blank the whole tab.
      const [backupList, , testHistory] = await Promise.all([
        apiFetch<DbBackupListResponse>(DB_BACKUP_LIST_API).catch(() => null),
        loadHermes(false),
        apiFetch<RestoreTestHistoryResponse>(RESTORE_TEST_API).catch(() => null),
      ]);
      if (mine !== ticket.current) return;
      setBackups(backupList?.backups ?? []);
      setHistory(testHistory);
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [loadHermes]);

  useEffect(() => {
    void load();
  }, [load]);

  const createBackup = useCallback(async () => {
    setBackingUp(true);
    try {
      const res = await apiFetch<DbBackupResult>(DB_BACKUP_CREATE_API, { method: "POST" });
      setBackupResult(res);
      // `status:"error"` means at least one target failed while others
      // succeeded — the page must show the failure, not just the success count.
      if (res.status === "success") {
        setNotice(
          t(
            "settings.backup.db_backup_ok",
            "{count} Datenbank(en) gesichert (Aufbewahrung {days} Tage).",
            { count: String(res.backed_up_count ?? 0), days: String(res.keep_days ?? 7) },
          ),
        );
      } else {
        setError({
          kind: "bad_request",
          message:
            res.error ??
            t("settings.backup.err_db_backup", "Backup mit Fehlern beendet: {err}", {
              err: (res.errors ?? []).slice(0, 3).join("; ") || "unbekannt",
            }),
          status: 200,
        });
      }
      const list = await apiFetch<DbBackupListResponse>(DB_BACKUP_LIST_API).catch(() => null);
      setBackups(list?.backups ?? []);
      return res;
    } catch (err) {
      setError(toSettingsError(err, t("settings.backup.err_db_backup_generic", "DB-Backup fehlgeschlagen.")));
      return null;
    } finally {
      setBackingUp(false);
    }
  }, [t]);

  /** Step 1 of the restore: never touches the live file. */
  const dryRunRestore = useCallback(
    async (fileName: string) => {
      setDryRunning(true);
      setBlocked(null);
      try {
        const res = await apiFetch<DbRestoreDryRun>(DB_BACKUP_RESTORE_API, {
          method: "POST",
          body: { file_name: fileName, confirmed: false },
        });
        setDryRun({ ...res, backup: res.backup ?? fileName });
        return res;
      } catch (err) {
        // Even the dry-run can be refused with the GoBD 503 payload; surface
        // it in the dedicated blocked panel instead of a generic banner.
        const detail = asBlocked(err);
        if (detail) setBlocked(detail);
        else setError(toSettingsError(err, t("settings.backup.err_dryrun", "Vorprüfung fehlgeschlagen.")));
        return null;
      } finally {
        setDryRunning(false);
      }
    },
    [t],
  );

  /** Step 2 — only callable after a green dry-run and explicit confirmation. */
  const restoreBackup = useCallback(
    async (fileName: string) => {
      setRestoring(true);
      setBlocked(null);
      try {
        const res = await apiFetch<DbRestoreDryRun>(DB_BACKUP_RESTORE_API, {
          method: "POST",
          body: { file_name: fileName, confirmed: true },
        });
        setNotice(
          t("settings.backup.restore_ok", "Backup {file} wiederhergestellt ({target}).", {
            file: res.backup ?? fileName,
            target: res.target ?? "?",
          }),
        );
        setDryRun(null);
        const list = await apiFetch<DbBackupListResponse>(DB_BACKUP_LIST_API).catch(() => null);
        setBackups(list?.backups ?? []);
        return res;
      } catch (err) {
        const detail = asBlocked(err);
        if (detail) {
          setBlocked(detail);
        } else {
          setError(toSettingsError(err, t("settings.backup.err_restore", "Restore fehlgeschlagen.")));
        }
        return null;
      } finally {
        setRestoring(false);
      }
    },
    [t],
  );

  const runRestoreTest = useCallback(
    async (notify: boolean) => {
      setTesting(true);
      try {
        const res = await apiFetch<RestoreTestRunResponse>(
          `${RESTORE_TEST_API}?notify=${notify ? "true" : "false"}`,
          { method: "POST" },
        );
        setTestReport(res.report ?? null);
        if (res.report?.overall_status === "PASSED") {
          setNotice(t("settings.backup.restore_test_ok", "Restore-Test bestanden."));
        }
        await loadRestoreTest();
        return res;
      } catch (err) {
        setError(toSettingsError(err, t("settings.backup.err_restore_test", "Restore-Test fehlgeschlagen.")));
        return null;
      } finally {
        setTesting(false);
      }
    },
    [loadRestoreTest, t],
  );

  const applyHermes = useCallback(
    async (channel: string, restart: boolean) => {
      setHermesApplying(true);
      try {
        const res = await apiFetch<HermesApplyResult>(HERMES_UPDATE_APPLY_API, {
          method: "POST",
          body: { channel, restart },
        });
        setHermesResult(res);
        if (res.status === "success") {
          setNotice(res.message ?? t("settings.backup.hermes_apply_ok", "Hermes-Update angewendet."));
          await loadHermes(true);
        }
        return res;
      } catch (err) {
        setError(toSettingsError(err, t("settings.backup.err_hermes_apply", "Hermes-Update fehlgeschlagen.")));
        return null;
      } finally {
        setHermesApplying(false);
      }
    },
    [loadHermes, t],
  );

  const dismissError = useCallback(() => setError(null), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const dismissBlocked = useCallback(() => setBlocked(null), []);
  const dismissDryRun = useCallback(() => setDryRun(null), []);
  const dismissHermesResult = useCallback(() => setHermesResult(null), []);

  return {
    backups,
    hermes,
    history,
    isLoading,
    isBackingUp,
    isDryRunning,
    isRestoring,
    isTesting,
    isHermesChecking,
    isHermesApplying,
    error,
    notice,
    backupResult,
    dryRun,
    blocked,
    hermesResult,
    testReport,
    loadHermes,
    createBackup,
    dryRunRestore,
    restoreBackup,
    runRestoreTest,
    applyHermes,
    dismissError,
    dismissNotice,
    dismissBlocked,
    dismissDryRun,
    dismissHermesResult,
    t,
  };
}

export type UseBackupRestore = ReturnType<typeof useBackupRestore>;
