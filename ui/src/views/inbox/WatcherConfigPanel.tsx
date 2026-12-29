import { useEffect, useState } from "react";
import { FolderSync } from "lucide-react";
import { Banner, Button, Hint, Input, Select, SettingRow, Skeleton, Switch } from "@/components/ui";
import type { ChatProfile } from "@/views/chatProfiles";
import { TaskField } from "@/views/operations/NewTaskParts";
import { INTERVAL_MAX, INTERVAL_MIN, WATCHER_DEFAULTS } from "./shared";
import { useInboxBackoffice } from "./useInboxBackoffice";

const NOTHING = async () => undefined;

/** Ordnerüberwachung: an oder aus, Ordner, Takt, zuständiger Agent und „Jetzt prüfen“. */
export function WatcherConfigPanel({ people }: { people: Record<string, ChatProfile> }) {
  const watcher = useInboxBackoffice(NOTHING);
  const { loadWatcherConfig, watcherConfig: config } = watcher;
  const [enabled, setEnabled] = useState<boolean>(WATCHER_DEFAULTS.enabled);
  const [folder, setFolder] = useState("");
  const [processed, setProcessed] = useState("");
  const [seconds, setSeconds] = useState(String(WATCHER_DEFAULTS.interval_seconds));
  const [assignee, setAssignee] = useState<string>(WATCHER_DEFAULTS.auto_assignee);

  useEffect(() => {
    void loadWatcherConfig();
  }, [loadWatcherConfig]);

  useEffect(() => {
    if (!config) return;
    setEnabled(typeof config.enabled === "boolean" ? config.enabled : WATCHER_DEFAULTS.enabled);
    setFolder(String(config.watch_folder ?? ""));
    setProcessed(String(config.processed_folder ?? ""));
    setSeconds(String(config.interval_seconds ?? WATCHER_DEFAULTS.interval_seconds));
    setAssignee(String(config.auto_assignee ?? WATCHER_DEFAULTS.auto_assignee));
  }, [config]);

  if (!config && watcher.watcherError) return <Hint tone="bad">Die Einstellungen konnten nicht geladen werden: {watcher.watcherError}</Hint>;
  if (!config) return <Skeleton className="h-48 w-full" />;

  const interval = Number(seconds);
  const valid = Number.isFinite(interval) && interval >= INTERVAL_MIN && interval <= INTERVAL_MAX;
  const save = () =>
    watcher.saveWatcherConfig({
      enabled,
      watch_folder: folder.trim(),
      processed_folder: processed.trim(),
      interval_seconds: Math.round(interval),
      auto_assignee: assignee.trim(),
    });
  const scan = watcher.scanResult;
  const known = Object.values(people);

  return (
    <div className="space-y-4">
      <SettingRow title="Automatisch prüfen" sub="Archon schaut regelmäßig in den Ordner und legt für jede neue Datei eine Aufgabe an.">
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Automatisch prüfen" />
      </SettingRow>
      <div className="grid gap-4 sm:grid-cols-2">
        <TaskField
          label="Ordner"
          htmlFor="watch-folder"
          hint={
            watcher.watcherFolderExists === null
              ? undefined
              : watcher.watcherFolderExists
                ? `Vorhanden, ${watcher.watcherFileCount ?? 0} Dateien`
                : "Gibt es noch nicht, wird beim Prüfen angelegt."
          }
        >
          <Input id="watch-folder" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="/pfad/zum/ordner" />
        </TaskField>
        <TaskField label="Erledigte Dateien nach" htmlFor="watch-processed">
          <Input id="watch-processed" value={processed} onChange={(e) => setProcessed(e.target.value)} placeholder="leer lassen: Unterordner „processed“" />
        </TaskField>
        <TaskField label="Takt in Sekunden" htmlFor="watch-interval" hint={valid ? undefined : `Erlaubt sind ${INTERVAL_MIN} bis ${INTERVAL_MAX}.`}>
          <Input id="watch-interval" inputMode="numeric" value={seconds} onChange={(e) => setSeconds(e.target.value)} aria-invalid={!valid} />
        </TaskField>
        <TaskField label="Zuständig" htmlFor="watch-assignee">
          <Select id="watch-assignee" className="w-full" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            {!people[assignee] ? <option value={assignee}>{assignee}</option> : null}
            {known.map((p) => (
              <option key={p.id} value={p.id}>
                {p.person_name || p.name || p.id}
              </option>
            ))}
          </Select>
        </TaskField>
      </div>
      {watcher.watcherSaveError ? <Banner tone="danger" title={`Nicht gespeichert: ${watcher.watcherSaveError}`} onDismiss={watcher.clearWatcherFeedback} /> : null}
      {watcher.watcherSaveNotice ? <Banner tone="success" title="Gespeichert." onDismiss={watcher.clearWatcherFeedback} /> : null}
      {watcher.scanError ? <Hint tone="bad">Die Prüfung ist gescheitert: {watcher.scanError}</Hint> : null}
      {scan && !watcher.scanError ? (
        <Hint tone="ok">
          {scan.scanned_files ?? 0} Dateien geprüft, {scan.processed_count ?? 0} übernommen.
          {scan.processed_items?.length ? ` ${scan.processed_items.map((entry) => entry.file ?? "").filter(Boolean).join(", ")}` : ""}
        </Hint>
      ) : null}
      {scan?.internet_watchdog_error ? <Hint tone="warn">Internet-Watchdog: {scan.internet_watchdog_error}</Hint> : null}
      <div className="flex justify-end gap-2 border-t border-[var(--ds-border)] pt-4">
        <Button disabled={watcher.scanning} onClick={() => void watcher.scanNow()}>
          <FolderSync className="h-4 w-4" />
          {watcher.scanning ? "Wird geprüft …" : "Jetzt prüfen"}
        </Button>
        <Button variant="primary" disabled={watcher.watcherSaving || !valid || !folder.trim()} onClick={() => void save()}>
          {watcher.watcherSaving ? "Wird gespeichert …" : "Speichern"}
        </Button>
      </div>
    </div>
  );
}
