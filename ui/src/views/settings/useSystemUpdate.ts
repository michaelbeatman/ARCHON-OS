/* State for tab 6, part 1 — system update & snapshots.
 *
 * Endpoints and their RBAC (all under `archon/routers/system.py`, which routes
 * every write through `_require_admin` → `require_admin_or_503`, i.e. **503**):
 *   GET  /api/v1/system/update/check           → public, `?force`, `?local_only`
 *   GET  /api/v1/system/update/local-changes   → public, `?force`
 *   GET  /api/v1/system/update/snapshots       → public
 *   POST /api/v1/system/update/backup          → admin, `{tag}`
 *   POST /api/v1/system/update/apply           → admin, `{backup}`
 *   POST /api/v1/system/update/rollback        → admin, `{snapshot_id}`
 *
 * Three things the UI must not flatten:
 *   1. `?local_only=true` answers without `update_available`. That is "not
 *      checked", not "up to date" — `isChecked` below keeps the two apart.
 *   2. `apply` answers `status:"success"` **plus** `restart_required:true`; the
 *      production image runs without `--reload`, so the update is on disk but
 *      not live until the container restarts.
 *   3. `status:"unsupported_in_container"` is the honest "no `.git` here"
 *      answer. It is not retryable and must not look like a network error.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  SYS_UPDATE_APPLY_API,
  SYS_UPDATE_BACKUP_API,
  SYS_UPDATE_CHECK_API,
  SYS_UPDATE_LOCAL_CHANGES_API,
  SYS_UPDATE_ROLLBACK_API,
  SYS_UPDATE_SNAPSHOTS_API,
  type LocalChangesResponse,
  type SnapshotEntry,
  type SnapshotsResponse,
  type SystemUpdateStatus,
} from "./s2-backup-tab-contracts";
import {
  MANUAL_SNAPSHOT_TAG,
  type ApplyUpdateResult,
  type CreateSnapshotResult,
  type GitHubAuthInfo,
  type LocalUpdateStatus,
  type RollbackResult,
} from "./s2-backup-contracts";
import { toSettingsError, type SettingsError } from "./shared";
import { requirePasskeyProof } from "./webauthn";

/**
 * The merged view of `/check` and `/check?local_only=true`.
 *
 * `auth` is declared once, as the concrete `GitHubAuthInfo`. Writing the type
 * as an intersection of the two payloads fails because both declare `auth`
 * (one as `Record<string, unknown>`) and TypeScript refuses to widen a named
 * property into an index signature.
 */
export type UpdateCheck = Omit<SystemUpdateStatus, "auth"> &
  Omit<Partial<LocalUpdateStatus>, "auth"> & {
    auth?: GitHubAuthInfo;
  };

function withQuery(base: string, params: Record<string, boolean>): string {
  const qs = Object.entries(params)
    .filter(([, on]) => on)
    .map(([key]) => `${key}=true`)
    .join("&");
  return qs ? `${base}?${qs}` : base;
}

export function useSystemUpdate() {
  const { t } = useI18n();
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [local, setLocal] = useState<LocalChangesResponse | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotEntry[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [isChecking, setChecking] = useState(false);
  const [isSnapshotting, setSnapshotting] = useState(false);
  const [isApplying, setApplying] = useState(false);
  const [isRollingBack, setRollingBack] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyUpdateResult | null>(null);
  const [rollbackResult, setRollbackResult] = useState<RollbackResult | null>(null);
  const ticket = useRef(0);

  const load = useCallback(
    async (force: boolean) => {
      const mine = ++ticket.current;
      try {
        // Two calls on purpose: `local_only` is instant and carries version +
        // commit + auth, while the full check may wait on `git fetch` for 30s.
        // Loading the fast one first keeps the panel readable while the remote
        // comparison is still running.
        const fast = await apiFetch<LocalUpdateStatus>(
          withQuery(SYS_UPDATE_CHECK_API, { local_only: true }),
        );
        if (mine !== ticket.current) return;
        setCheck(fast);

        setChecking(true);
        const [remote, changes, snapshotList] = await Promise.all([
          apiFetch<UpdateCheck>(withQuery(SYS_UPDATE_CHECK_API, { force })).catch(() => null),
          apiFetch<LocalChangesResponse>(
            withQuery(SYS_UPDATE_LOCAL_CHANGES_API, { force }),
          ).catch(() => null),
          apiFetch<SnapshotsResponse>(SYS_UPDATE_SNAPSHOTS_API).catch(() => null),
        ]);
        if (mine !== ticket.current) return;
        if (remote) setCheck(remote);
        setLocal(changes);
        setSnapshots(snapshotList?.snapshots ?? []);
        setError(null);
      } catch (err) {
        if (mine !== ticket.current) return;
        setError(toSettingsError(err, t("settings.backup.err_update", "Update-Status nicht abrufbar.")));
      } finally {
        if (mine === ticket.current) {
          setLoading(false);
          setChecking(false);
        }
      }
    },
    [t],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const refresh = useCallback(() => load(true), [load]);

  const reloadSnapshots = useCallback(async () => {
    const res = await apiFetch<SnapshotsResponse>(SYS_UPDATE_SNAPSHOTS_API).catch(() => null);
    setSnapshots(res?.snapshots ?? []);
  }, []);

  const createSnapshot = useCallback(
    async (tag: string = MANUAL_SNAPSHOT_TAG) => {
      setSnapshotting(true);
      try {
        const res = await apiFetch<CreateSnapshotResult>(SYS_UPDATE_BACKUP_API, {
          method: "POST",
          body: { tag: tag.trim() || MANUAL_SNAPSHOT_TAG },
        });
        const files = (res.databases?.length ?? 0) + (res.configs?.length ?? 0);
        setNotice(
          t(
            "settings.backup.snapshot_created",
            "Snapshot {id} erstellt ({count} Dateien gesichert).",
            { id: res.snapshot_id ?? "?", count: String(files) },
          ),
        );
        await reloadSnapshots();
        return true;
      } catch (err) {
        setError(
          toSettingsError(err, t("settings.backup.err_snapshot", "Snapshot konnte nicht erstellt werden.")),
        );
        return false;
      } finally {
        setSnapshotting(false);
      }
    },
    [reloadSnapshots, t],
  );

  const applyUpdate = useCallback(async () => {
    setApplying(true);
    try {
      const proof = await requirePasskeyProof(
        "default",
        "system",
        "system_update_apply",
        "archon-os",
        true,
      );
      const res = await apiFetch<ApplyUpdateResult>(SYS_UPDATE_APPLY_API, {
        method: "POST",
        body: { backup: true, passkey_proof_token: proof.proofToken ?? undefined },
      });
      setApplyResult(res);
      // `unsupported_in_container` and `error` are real outcomes with a body —
      // the HTTP envelope is 200 for both, so the status field decides.
      if (res.status === "success") {
        setNotice(res.message ?? t("settings.backup.apply_ok", "Update angewendet."));
        await load(true);
      }
      return res;
    } catch (err) {
      setError(toSettingsError(err, t("settings.backup.err_apply", "Update fehlgeschlagen.")));
      return null;
    } finally {
      setApplying(false);
    }
  }, [load, t]);

  const rollback = useCallback(
    async (snapshotId: string) => {
      setRollingBack(true);
      try {
        const res = await apiFetch<RollbackResult>(SYS_UPDATE_ROLLBACK_API, {
          method: "POST",
          body: { snapshot_id: snapshotId },
        });
        setRollbackResult(res);
        // A single failed file already sets `status:"error"` — never report a
        // partial restore as success.
        if (res.status === "success") {
          setNotice(res.message ?? t("settings.backup.rollback_ok", "Rollback abgeschlossen."));
        } else {
          // `status:"error"` arrives with HTTP 200 and lists the failed files.
          // Report it as a backend rejection, not as a network problem.
          setError({
            kind: "bad_request",
            message: res.message ?? t("settings.backup.err_rollback", "Rollback fehlgeschlagen."),
            status: 200,
          });
        }
        await load(true);
        return res;
      } catch (err) {
        setError(toSettingsError(err, t("settings.backup.err_rollback", "Rollback fehlgeschlagen.")));
        return null;
      } finally {
        setRollingBack(false);
      }
    },
    [load, t],
  );

  const dismissError = useCallback(() => setError(null), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const dismissApplyResult = useCallback(() => setApplyResult(null), []);
  const dismissRollbackResult = useCallback(() => setRollbackResult(null), []);

  // `update_available` is only trustworthy when the remote comparison ran.
  const isChecked = check?.status === "success";
  const hasUpdate = isChecked && check?.update_available === true;

  return {
    check,
    local,
    snapshots,
    isLoading,
    isChecking,
    isSnapshotting,
    isApplying,
    isRollingBack,
    error,
    notice,
    applyResult,
    rollbackResult,
    isChecked,
    hasUpdate,
    refresh,
    createSnapshot,
    applyUpdate,
    rollback,
    dismissError,
    dismissNotice,
    dismissApplyResult,
    dismissRollbackResult,
    t,
  };
}

export type UseSystemUpdate = ReturnType<typeof useSystemUpdate>;
