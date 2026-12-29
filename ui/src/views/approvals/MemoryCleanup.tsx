import { useEffect, useState } from "react";
import { Button, Fold, Hint } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { longWhen, toMillis } from "@/lib/messageTime";
import { FIELD_CLASS, TaskSwitch } from "@/views/operations/NewTaskParts";
import { asRec, type Rec } from "./autonomyData";

/** Nächtliches Aufräumen des Gedächtnisses, auch sofort startbar. */
export function MemoryCleanup() {
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("03:00");
  const [retention, setRetention] = useState("14");
  const [similarity, setSimilarity] = useState("0.92");
  const [pruneLogs, setPruneLogs] = useState(true);
  const [lastRun, setLastRun] = useState<{ date: string; count: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [triggerBusy, setTriggerBusy] = useState(false);

  const load = async () => {
    try {
      const data = await apiFetch<Rec>("/api/settings/memory-consolidation");
      const cfg = asRec(data.config);
      setEnabled(cfg.enabled === true);
      if (typeof cfg.schedule_time === "string" && cfg.schedule_time) setTime(cfg.schedule_time);
      if (cfg.retention_days !== undefined && cfg.retention_days !== null) setRetention(String(cfg.retention_days));
      if (cfg.archive_threshold_similarity !== undefined && cfg.archive_threshold_similarity !== null) {
        setSimilarity(String(cfg.archive_threshold_similarity));
      }
      setPruneLogs(cfg.auto_prune_temporary_logs !== false);
      if (typeof cfg.last_run === "string" && cfg.last_run) {
        setLastRun({ date: cfg.last_run, count: Number(cfg.last_pruned_records_count || 0) });
      }
    } catch {
      /* Karte bleibt im Leerzustand — Speichern meldet Fehler ehrlich */
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/settings/memory-consolidation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          schedule_time: time || "03:00",
          retention_days: parseInt(retention, 10) || 14,
          archive_threshold_similarity: parseFloat(similarity) || 0.92,
          auto_prune_temporary_logs: pruneLogs,
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice("Konsolidierungs-Einstellungen gespeichert.");
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const trigger = async () => {
    setTriggerBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/system/consolidate-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      setNotice(typeof d.summary === "string" && d.summary ? d.summary : "Gedächtnis-Konsolidierung erfolgreich!");
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTriggerBusy(false);
    }
  };

  if (isLoading) return null;

  const field = (label: string, value: string, onChange: (v: string) => void, type = "text") => (
    <label className="block space-y-1">
      <span className="block text-xs font-semibold">{label}</span>
      <input type={type} step="0.01" value={value} disabled={saving} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS} />
    </label>
  );

  return (
    <div className="space-y-3 border-t border-[var(--ds-border)] pt-3">
      <TaskSwitch
        label="Nachts aufräumen"
        description={lastRun ? `Zuletzt ${longWhen(toMillis(lastRun.date)) || lastRun.date}, ${lastRun.count} bereinigt` : "Fasst Doppeltes zusammen und entfernt Abgelaufenes"}
        checked={enabled}
        onChange={setEnabled}
      />
      <Fold label="Zeit und Grenzen">
        <div className="space-y-2 pt-2">
          {field("Uhrzeit", time, setTime)}
          {field("Aufbewahren (Tage)", retention, setRetention, "number")}
          {field("Ab dieser Ähnlichkeit zusammenfassen (0 bis 1)", similarity, setSimilarity, "number")}
          <TaskSwitch label="Alte Protokolle freigeben" description="Unkritische Lebenszeichen und Aufzeichnungen" checked={pruneLogs} onChange={setPruneLogs} />
        </div>
      </Fold>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {notice ? <Hint tone="ok">{notice}</Hint> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => void trigger()} disabled={triggerBusy}>
          {triggerBusy ? "Läuft …" : "Jetzt aufräumen"}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void save()} disabled={saving}>
          Aufräumzeit speichern
        </Button>
      </div>
    </div>
  );
}
