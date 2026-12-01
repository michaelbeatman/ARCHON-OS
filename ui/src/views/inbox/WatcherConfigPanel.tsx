import React, { useEffect, useState } from "react";
import { FolderOpen, Play, RefreshCw, Save } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { NoticeBanner } from "./Feedback";
import {
  INTERVAL_MAX,
  INTERVAL_MIN,
  WATCHER_DEFAULTS,
  type TFn,
} from "./shared";
import type { InboxController } from "./useInbox";

export function WatcherConfigPanel({ controller, t }: { controller: InboxController; t: TFn }) {
  const [enabled, setEnabled] = useState<boolean>(WATCHER_DEFAULTS.enabled);
  const [watchFolder, setWatchFolder] = useState("");
  const [processedFolder, setProcessedFolder] = useState("");
  const [interval, setInterval] = useState<string>(String(WATCHER_DEFAULTS.interval_seconds));
  const [assignee, setAssignee] = useState<string>(WATCHER_DEFAULTS.auto_assignee);
  const [intervalError, setIntervalError] = useState<string | null>(null);

  useEffect(() => {
    const config = controller.watcherConfig;
    if (!config) return;
    setEnabled(typeof config.enabled === "boolean" ? config.enabled : WATCHER_DEFAULTS.enabled);
    setWatchFolder(String(config.watch_folder ?? ""));
    setProcessedFolder(String(config.processed_folder ?? ""));
    setInterval(String(config.interval_seconds ?? WATCHER_DEFAULTS.interval_seconds));
    setAssignee(String(config.auto_assignee ?? WATCHER_DEFAULTS.auto_assignee));
    setIntervalError(null);
  }, [controller.watcherConfig]);

  const save = async () => {
    setIntervalError(null);
    const seconds = Number(interval);
    if (!Number.isFinite(seconds) || seconds < INTERVAL_MIN || seconds > INTERVAL_MAX) {
      setIntervalError(`Intervall muss zwischen ${INTERVAL_MIN} und ${INTERVAL_MAX} Sekunden liegen.`);
      return;
    }
    // Partial merge server-side: only changed keys are transmitted.
    await controller.saveWatcherConfig({
      enabled,
      watch_folder: watchFolder.trim(),
      processed_folder: processedFolder.trim(),
      interval_seconds: Math.round(seconds),
      auto_assignee: assignee.trim(),
    });
  };

  const scan = controller.scanResult;
  const scanFailed = Boolean(controller.scanError) || (scan?.status ?? "").toLowerCase() === "error";
  const watchdogError = scan?.internet_watchdog_error;

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{t("view.inbox.watcher_title", "Inbox-Watcher")}</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "aktiv" : "inaktiv"}</Badge>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void controller.loadWatcherConfig()}
              title="Neu laden"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", controller.watcherLoading && "animate-spin")}
              />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {controller.watcherError && (
            <NoticeBanner tone="danger" title="Konfiguration nicht lesbar">
              {controller.watcherError}
            </NoticeBanner>
          )}

          <label className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2">
            <span className="space-y-0.5">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                {t("view.inbox.watcher_enabled", "Automatischer Scan")}
              </span>
              <span className="block text-[10px] text-[var(--text-muted)]">
                Startet den Hintergrund-Loop, der den Watch-Ordner zyklisch prüft.
              </span>
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-primary)]"
            />
          </label>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Field label={t("view.inbox.watcher_watch_folder", "Watch-Ordner")}>
              <Input
                value={watchFolder}
                onChange={(event) => setWatchFolder(event.target.value)}
                placeholder="/pfad/zum/inbox"
                className="h-8 font-mono text-[11px]"
              />
              {controller.watcherFolderExists !== null && (
                <span className="mt-1 flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                  <FolderOpen className="h-3 w-3" />
                  {controller.watcherFolderExists
                    ? `Ordner vorhanden — ${controller.watcherFileCount ?? 0} Datei(en)`
                    : "Ordner existiert nicht (wird beim Scan angelegt)"}
                </span>
              )}
            </Field>

            <Field label={t("view.inbox.watcher_processed_folder", "Verarbeitet-Ordner")}>
              <Input
                value={processedFolder}
                onChange={(event) => setProcessedFolder(event.target.value)}
                placeholder="leer = <watch>/processed"
                className="h-8 font-mono text-[11px]"
              />
            </Field>

            <Field
              label={t("view.inbox.watcher_interval", "Intervall (Sekunden)")}
              hint={`${INTERVAL_MIN}–${INTERVAL_MAX}, Minimum wird serverseitig erzwungen.`}
            >
              <Input
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
                inputMode="numeric"
                className="h-8 font-mono text-[11px]"
              />
            </Field>

            <Field label={t("view.inbox.watcher_assignee", "Auto-Assignee")}>
              <Input
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                placeholder={WATCHER_DEFAULTS.auto_assignee}
                className="h-8 font-mono text-[11px]"
              />
            </Field>
          </div>

          {intervalError && <NoticeBanner tone="warning">{intervalError}</NoticeBanner>}
          {controller.watcherSaveError && (
            <NoticeBanner tone="danger" title="Speichern fehlgeschlagen">
              {controller.watcherSaveError}
            </NoticeBanner>
          )}
          {controller.watcherSaveNotice && (
            <NoticeBanner tone="success" onDismiss={controller.clearWatcherFeedback}>
              {controller.watcherSaveNotice}
            </NoticeBanner>
          )}

          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void save()}
              disabled={controller.watcherSaving || controller.watcherLoading}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {controller.watcherSaving ? "Speichere…" : t("view.inbox.watcher_save", "Speichern")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void controller.scanNow()}
              disabled={controller.scanning}
            >
              <Play className={cn("mr-1.5 h-3.5 w-3.5", controller.scanning && "animate-pulse")} />
              {controller.scanning ? "Scan läuft…" : t("view.inbox.watcher_scan", "Scan jetzt")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void controller.syncEmails()}
              disabled={controller.syncing}
            >
              {t("view.inbox.sync", "E-Mails synchronisieren")}
            </Button>
          </div>
          <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">
            Hinweis: Speichern erfordert Admin-Rechte (503 ohne Admin-Session). Der Scan selbst ist
            für Viewer-Sessions lesbar.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("view.inbox.watcher_result", "Letzter Scan")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {controller.syncNotice && (
            <NoticeBanner tone="success" onDismiss={controller.clearSyncNotice}>
              {controller.syncNotice}
            </NoticeBanner>
          )}
          {controller.syncError && (
            <NoticeBanner tone="danger" title="E-Mail-Sync" onDismiss={controller.clearSyncNotice}>
              {controller.syncError}
            </NoticeBanner>
          )}
          {controller.scanError && (
            <NoticeBanner tone="danger" title="Scan fehlgeschlagen" onDismiss={controller.clearWatcherFeedback}>
              {controller.scanError}
            </NoticeBanner>
          )}
          {!scan && !controller.scanError && !controller.scanning && (
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              Noch kein Scan in dieser Sitzung. „Scan jetzt“ verarbeitet neue Dateien im Watch-Ordner
              und verschiebt sie nach <code>processed</code>.
            </p>
          )}
          {scan && (
            <div className="space-y-1.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={scanFailed ? "danger" : "success"}>{scan.status ?? "—"}</Badge>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                  dedup: {scan.dedup_strategy ?? "—"}
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-1.5">
                <Metric label="Geprüft" value={scan.scanned_files ?? 0} />
                <Metric label="Verarbeitet" value={scan.processed_count ?? 0} />
              </dl>
              {scan.watch_folder && (
                <p className="break-all font-mono text-[10px] text-[var(--text-muted)]">
                  {scan.watch_folder}
                </p>
              )}
              {Array.isArray(scan.processed_items) && scan.processed_items.length > 0 && (
                <ul className="space-y-0.5">
                  {scan.processed_items.map((entry, index) => (
                    <li
                      key={`${entry.file ?? "file"}-${index}`}
                      className="truncate rounded-[var(--radius-xs)] bg-[var(--surface-muted)] px-1.5 py-1 font-mono text-[10px] text-[var(--text-secondary)]"
                    >
                      {entry.file ?? "—"}
                    </li>
                  ))}
                </ul>
              )}
              {watchdogError && (
                <NoticeBanner tone="warning" title="Internet-Watchdog">
                  {watchdogError}
                </NoticeBanner>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </span>
      {children}
      {hint && <span className="block text-[10px] text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
      <dt className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">{label}</dt>
      <dd className="font-mono text-sm font-semibold text-[var(--text-primary)]">{value}</dd>
    </div>
  );
}
