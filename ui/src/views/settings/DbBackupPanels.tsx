/* Database backup, restore verification and restore-test cards (tab 6, part 2b).
 *
 * `backend/db_backup_manager.py` keeps a ring buffer of `.db.gz` files. Restore
 * is deliberately two-phase: `confirmed:false` decompresses to a temp copy and
 * runs the integrity/quick/FK triple, `confirmed:true` replaces the live file.
 * Without a GoBD audit proof the route answers **503** with
 * `{detail, audit_status, failure_reason}` — and `restore_applied` can still be
 * true, so "file replaced" and "restore confirmed" are shown separately.
 */

import { Database, Download, FlaskConical, ShieldAlert } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { Busy, InfoRow, Panel } from "./SettingsKit";
import type { DbBackupEntry, RestoreTestReport } from "./s2-backup-tab-contracts";
import type { UseBackupRestore } from "./useBackupRestore";
import type { TFn } from "./shared";

function formatBytes(value?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

/* -------------------------------------------------------------------------- *
 * DB backup ring buffer
 * -------------------------------------------------------------------------- */

export function DbBackupPanel({
  state,
  t,
  onRequestRestore,
}: {
  state: UseBackupRestore;
  t: TFn;
  onRequestRestore: (fileName: string) => void;
}) {
  const result = state.backupResult;

  return (
    <Panel
      title={t("settings.backup.db_title", "Datenbank-Backups")}
      description={t(
        "settings.backup.db_desc",
        "Komprimierte Sicherung aller SQLite-Datenbanken (.db.gz) im Ringpuffer. Restore läuft über Vorprüfung → Bestätigung.",
      )}
      actions={
        <Badge tone="neutral">
          {t("settings.backup.db_count", "{n} Backups", { n: String(state.backups.length) })}
        </Badge>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void state.createBackup()}
          disabled={state.isBackingUp}
        >
          <Database className="w-3 h-3" />
          <Busy pending={state.isBackingUp}>
            {t("settings.backup.db_create", "Backup jetzt erstellen")}
          </Busy>
        </Button>
        {result && (
          <Badge tone={result.status === "success" ? "success" : "danger"}>
            {t("settings.backup.db_created", "{n} gesichert", {
              n: String(result.backed_up_count ?? 0),
            })}
          </Badge>
        )}
        {(result?.failed_targets?.length ?? 0) > 0 && (
          <Badge tone="danger">
            {t("settings.backup.db_failed", "{n} fehlgeschlagen", {
              n: String(result?.failed_targets?.length ?? 0),
            })}
          </Badge>
        )}
      </div>

      {/*
        `status:"error"` from checkpoint_and_backup() means at least one target
        failed while the rest succeeded — the failed names are the useful part.
      */}
      {(result?.failed_targets?.length ?? 0) > 0 && (
        <ul className="space-y-0.5 font-mono text-[10px] text-[var(--status-danger)]">
          {(result?.failed_targets ?? []).map((name) => (
            <li key={name} className="select-text break-words">
              {name}
            </li>
          ))}
        </ul>
      )}

      {state.backups.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t("settings.backup.db_empty", "Noch keine Backups im Ringpuffer.")}
        </p>
      ) : (
        <ul className="max-h-56 space-y-1 overflow-y-auto">
          {state.backups.map((entry: DbBackupEntry) => (
            <li
              key={entry.file_name}
              className="flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-1.5"
            >
              <div className="min-w-0">
                <p
                  className="truncate font-mono text-[10.5px] text-[var(--text-primary)]"
                  title={entry.file_name}
                >
                  {entry.file_name}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {formatBytes(entry.size_bytes)} · {entry.created_at}
                </p>
              </div>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => onRequestRestore(entry.file_name)}
                disabled={state.isDryRunning || state.isRestoring}
              >
                <Download className="w-3 h-3" />
                {t("settings.backup.db_restore", "Restore")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* -------------------------------------------------------------------------- *
 * Restore verification: dry-run result + GoBD block
 * -------------------------------------------------------------------------- */

export function RestoreVerificationPanel({ state, t }: { state: UseBackupRestore; t: TFn }) {
  const dry = state.dryRun;
  const blocked = state.blocked;

  if (!dry && !blocked) return null;

  return (
    <>
      {dry && (
        <Panel
          title={t("settings.backup.dryrun_title", "Vorprüfung")}
          description={t(
            "settings.backup.dryrun_desc",
            "Integritätsprüfung auf einer entpackten Kopie — die Live-Datei wurde noch nicht verändert.",
          )}
          actions={
            <Button variant="ghost" size="xs" onClick={state.dismissDryRun}>
              {t("common.close", "Schließen")}
            </Button>
          }
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={dry.integrity === "ok" ? "success" : "danger"}>
              {t("settings.backup.dryrun_integrity", "Integrität")} {dry.integrity ?? "?"}
            </Badge>
            <Badge tone="neutral">{dry.status ?? "?"}</Badge>
            {dry.restored === false && (
              <Badge tone="info">{t("settings.backup.dryrun_readonly", "Nur gelesen")}</Badge>
            )}
          </div>
          <div className="grid gap-1.5">
            <InfoRow
              label={t("settings.backup.dryrun_backup", "Backup")}
              value={dry.backup ?? "—"}
              mono
            />
            <InfoRow
              label={t("settings.backup.dryrun_target", "Ziel")}
              value={dry.target ?? "—"}
              mono
            />
          </div>
          <p className="flex items-start gap-1.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
            <FlaskConical className="mt-0.5 w-3 h-3 shrink-0" />
            {t(
              "settings.backup.dryrun_note",
              "Ein grüner Dry-Run ist die Voraussetzung für den Restore, keine Bestätigung.",
            )}
          </p>
        </Panel>
      )}

      {blocked && (
        <Panel
          title={t("settings.backup.blocked_title", "Restore blockiert (GoBD)")}
          description={t(
            "settings.backup.blocked_desc",
            "Ohne Audit-Nachweis gilt ein Restore nicht als Erfolg. Die Meldung kommt unverändert vom Server.",
          )}
          actions={
            <Button variant="ghost" size="xs" onClick={state.dismissBlocked}>
              {t("common.close", "Schließen")}
            </Button>
          }
        >
          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2">
            <ShieldAlert className="mt-0.5 w-3.5 h-3.5 shrink-0 text-[var(--status-danger)]" />
            <p className="min-w-0 flex-1 select-text break-words text-[11px] leading-snug text-[var(--status-danger)]">
              {blocked.detail ??
                t("settings.backup.blocked_default", "Restore ohne GoBD-Auditnachweis blockiert")}
            </p>
          </div>
          <div className="grid gap-1.5">
            <InfoRow
              label={t("settings.backup.blocked_reason", "Grund")}
              value={blocked.failure_reason ?? "—"}
              mono
            />
            <InfoRow
              label={t("settings.backup.blocked_audit", "Audit-Status")}
              value={blocked.audit_status ?? "—"}
              mono
            />
            {blocked.target && (
              <InfoRow
                label={t("settings.backup.dryrun_target", "Ziel")}
                value={blocked.target}
                mono
              />
            )}
          </div>
        </Panel>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- *
 * Automated restore test
 * -------------------------------------------------------------------------- */

export function RestoreTestPanel({ state, t }: { state: UseBackupRestore; t: TFn }) {
  const history = state.history;
  const report: RestoreTestReport | null = state.testReport ?? history?.latest ?? null;
  const noData = history?.status === "no_data" || history?.data_sufficient === false;

  return (
    <Panel
      title={t("settings.backup.test_title", "Restore-Test")}
      description={t(
        "settings.backup.test_desc",
        "Sandbox-Restore jeder Datenbank inklusive Integritäts-, Fremdschlüssel- und Smoke-Test.",
      )}
      actions={
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void state.runRestoreTest(false)}
          disabled={state.isTesting}
        >
          <FlaskConical className="w-3 h-3" />
          <Busy pending={state.isTesting}>{t("settings.backup.test_run", "Test starten")}</Busy>
        </Button>
      }
    >
      {/*
        A missing history file is a data gap, not a pass: `checked:false` and
        `data_sufficient:false` arrive with HTTP 200 and would otherwise render
        like an empty-but-healthy list.
      */}
      {noData && (
        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2">
          <ShieldAlert className="mt-0.5 w-3.5 h-3.5 shrink-0 text-[var(--status-warning)]" />
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--status-warning)]">
            {t(
              "settings.backup.test_nodata",
              "Keine Testhistorie vorhanden ({reason}) — das ist eine Datenlücke, kein bestandener Test.",
              { reason: history?.reason ?? "history_file_missing" },
            )}
          </p>
        </div>
      )}

      {report && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={report.overall_status === "PASSED" ? "success" : "danger"}>
              {report.overall_status ?? "?"}
            </Badge>
            <Badge tone="neutral">
              {t("settings.backup.test_checked", "{n} geprüft", {
                n: String(report.databases_checked ?? 0),
              })}
            </Badge>
            {(report.databases_failed ?? 0) > 0 && (
              <Badge tone="danger">
                {t("settings.backup.test_failed", "{n} fehlgeschlagen", {
                  n: String(report.databases_failed ?? 0),
                })}
              </Badge>
            )}
            <Badge tone="neutral">
              {t("settings.backup.test_duration", "{s}s", {
                s: String(report.duration_seconds ?? 0),
              })}
            </Badge>
          </div>
          {report.timestamp && (
            <InfoRow label={t("settings.backup.test_timestamp", "Zeitpunkt")} value={report.timestamp} mono />
          )}

          {(report.details?.length ?? 0) > 0 && (
            <ul className="max-h-48 space-y-1 overflow-y-auto">
              {(report.details ?? []).map((detail, index) => (
                <li
                  key={`${detail.database ?? index}`}
                  className="flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[10.5px] text-[var(--text-primary)]">
                      {detail.database ?? "—"}
                    </p>
                    <p className="truncate text-[10px] text-[var(--text-muted)]" title={detail.source_path}>
                      {detail.integrity_check ?? "—"} · {detail.smoke_test ?? "—"}
                    </p>
                    {detail.error && (
                      <p className="select-text break-words text-[10px] text-[var(--status-danger)]">
                        {detail.error}
                      </p>
                    )}
                  </div>
                  <Badge tone={detail.status === "PASSED" ? "success" : detail.status === "SKIPPED" ? "neutral" : "danger"}>
                    {detail.status ?? "?"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {!report && !noData && (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t("settings.backup.test_none", "Noch kein Testlauf protokolliert.")}
        </p>
      )}
    </Panel>
  );
}
