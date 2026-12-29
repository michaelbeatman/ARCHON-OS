import { useMemo, useState } from "react";
import { Copy, RotateCw, Search, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, Dot, Hint, Input, Modal, Select, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";
import { EVENT_TEXT } from "@/views/operations/TaskHistory";
import { describeError } from "@/views/profiles/errors";
import { useAgentActivity } from "@/views/profiles/useAgentActivity";
import { useAgentLog, type AgentLogEntry } from "@/views/profiles/useAgentLog";

type LogTab = "errors" | "all" | "task" | "run" | "usage";

const RUN_TEXT: Record<string, string> = {
  completed: "Lauf beendet",
  success: "Lauf beendet",
  done: "Lauf beendet",
  running: "Lauf gestartet",
  blocked: "Lauf wartet auf dich",
  timed_out: "Lauf abgebrochen: Zeit überschritten",
  crashed: "Lauf abgestürzt",
  spawn_failed: "Lauf konnte nicht starten",
  gave_up: "Lauf nach mehreren Versuchen aufgegeben",
  reclaimed: "Lauf zurückgeholt",
};

const RANGES = [
  { hours: 24, label: "Letzte 24 Stunden" },
  { hours: 24 * 7, label: "Letzte 7 Tage" },
  { hours: 24 * 30, label: "Letzte 30 Tage" },
  { hours: 24 * 90, label: "Letzte 90 Tage" },
];

function headline(entry: AgentLogEntry): string {
  if (entry.group === "usage") return "Verbrauch des Tages";
  const known = entry.group === "run" ? RUN_TEXT[entry.kind] : EVENT_TEXT[entry.kind];
  return known ?? entry.kind.replace(/_/g, " ");
}

function detail(entry: AgentLogEntry): string {
  if (entry.group === "usage") {
    return `${entry.calls ?? 0} Aufrufe · ${(entry.tokens ?? 0).toLocaleString("de-DE")} Tokens · ${(entry.cost ?? 0).toLocaleString("de-DE", { maximumFractionDigits: 4 })} €`;
  }
  const time = entry.seconds ? (entry.seconds < 90 ? `${entry.seconds} Sek.` : `${Math.round(entry.seconds / 60)} Min.`) : "";
  return [entry.title, entry.level === "error" ? "" : entry.cause, time].filter(Boolean).join(" · ");
}

function stamp(entry: AgentLogEntry): string {
  const date = new Date(entry.ts * 1000);
  const day = date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
  if (entry.group === "usage") return day;
  const clock = date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString() ? clock : `${day} ${clock}`;
}

function LogRow({ entry }: { entry: AgentLogEntry }) {
  return (
    <button
      type="button"
      disabled={!entry.task_id}
      onClick={() => openDialog("openTaskDetailModal", { args: [entry.task_id] })}
      className="grid w-full grid-cols-[92px_minmax(120px,220px)_1fr] gap-3 rounded-[8px] px-1 py-1.5 text-left text-[13px] enabled:cursor-pointer enabled:hover:bg-[var(--ds-bg-subtle)]"
    >
      <span className="text-[var(--ds-text-muted)]">{stamp(entry)}</span>
      <span className={cn("font-semibold", entry.level === "error" && "text-[var(--ds-danger)]")}>{headline(entry)}</span>
      <span className="min-w-0 truncate text-[var(--ds-text-muted)]" title={detail(entry)}>
        {detail(entry)}
      </span>
    </button>
  );
}

function ErrorCard({ entry, onChanged }: { entry: AgentLogEntry; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const cause = entry.cause || "Der Server hat keine Ursache gespeichert.";
  const restartable = Boolean(entry.task_id) && ["failed", "blocked"].includes(entry.status ?? "");

  const restart = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/operations/kanban/tasks/${encodeURIComponent(entry.task_id ?? "")}/hitl`, {
        method: "POST",
        body: { action: "retry" },
      });
      setAnswer("Die Aufgabe ist wieder eingereiht.");
      onChanged();
    } catch (e) {
      setAnswer(`Neu starten ging nicht: ${describeError(e).message}`);
    } finally {
      setBusy(false);
    }
  };

  const explain = async () => {
    setBusy(true);
    try {
      const data = await apiFetch<{ answer?: string; error?: string }>("/api/help/ask", {
        method: "POST",
        body: {
          view_id: "agent_profiles",
          question: `Erkläre in zwei einfachen Sätzen, was dieser Fehler bedeutet und was ich tun kann. Aufgabe: ${entry.title ?? ""}. Fehler: ${headline(entry)}. ${cause}`,
        },
        timeoutMs: 60_000,
      });
      setAnswer(data.answer || data.error || "Dazu kam keine Antwort.");
    } catch (e) {
      setAnswer(`Die Erklärung ging nicht: ${describeError(e).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-x-3 gap-y-2 rounded-[12px] border border-red-200 bg-red-50 p-3.5 dark:border-red-900 dark:bg-red-950/40">
      <span className="w-[80px] shrink-0 text-[13px] text-[var(--ds-text-muted)]">{stamp(entry)}</span>
      <div className="min-w-[220px] flex-1 space-y-0.5">
        <p className="text-[13.5px] font-semibold text-[var(--ds-danger)]">{headline(entry)}</p>
        {entry.title ? <p className="text-[13.5px]">Aufgabe „{entry.title}“</p> : null}
        <p className="text-[13px] break-words text-[var(--ds-text-secondary)] select-text">{cause}</p>
        {answer ? <p className="pt-1 text-[13px] whitespace-pre-wrap select-text">{answer}</p> : null}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        {restartable ? (
          <Button onClick={() => void restart()} disabled={busy}>
            <RotateCw className="h-4 w-4" />
            Neu starten
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => void explain()} disabled={busy}>
          <Sparkles className="h-4 w-4" />
          {busy ? "Moment …" : "Erklären lassen"}
        </Button>
      </div>
    </div>
  );
}

/** Protokoll eines Agenten: zuerst Fehler mit Ursache, dann alles andere; Rohdaten auf Wunsch. */
export function AgentLogDialog({ profileId, name, onClose }: { profileId: string; name: string; onClose: () => void }) {
  const [hours, setHours] = useState(24);
  const [chosen, setChosen] = useState<LogTab | null>(null);
  const [raw, setRaw] = useState(false);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const log = useAgentLog(profileId, hours);
  const activity = useAgentActivity(profileId);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = log.data?.entries ?? [];
    return q ? all.filter((entry) => `${headline(entry)} ${entry.title ?? ""} ${entry.cause ?? ""}`.toLowerCase().includes(q)) : all;
  }, [log.data, query]);
  const errors = entries.filter((entry) => entry.level === "error");
  const tab: LogTab = chosen ?? (log.data && !errors.length ? "all" : "errors");
  const shown = tab === "errors" ? errors : tab === "all" ? entries : entries.filter((entry) => entry.group === tab);

  const near = useMemo(() => {
    if (tab !== "errors") return [];
    return entries.filter((entry) => entry.level !== "error" && errors.some((err) => Math.abs(err.ts - entry.ts) < 1800)).slice(0, 12);
  }, [entries, errors, tab]);

  const rawLines = [...(activity.data?.logs ?? []), ...(activity.data?.recentTurns ?? [])].filter((line) =>
    line.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const copy = async () => {
    const text = raw
      ? rawLines.join("\n")
      : shown.map((entry) => [stamp(entry), headline(entry), detail(entry), entry.level === "error" ? entry.cause : ""].filter(Boolean).join(" · ")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={`Protokoll von ${name}`}
      subtitle={
        <span className="flex items-center gap-1.5">
          <Dot tone={log.error ? "bad" : "ok"} />
          {log.error ? "Gerade nicht erreichbar" : "Aktualisiert sich selbst"}
        </span>
      }
    >
      <div className="flex min-h-[420px] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs<LogTab>
            aria-label="Art der Einträge"
            items={[
              { id: "errors", label: `Fehler ${errors.length}` },
              { id: "all", label: `Alles ${entries.length}` },
              { id: "task", label: "Aufgaben" },
              { id: "run", label: "Läufe" },
              { id: "usage", label: "Modell & Kosten" },
            ]}
            value={tab}
            onChange={(next) => {
              setChosen(next);
              setRaw(false);
            }}
          />
          <span className="w-44">
            <Select className="w-full" value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Zeitraum">
              {RANGES.map((range) => (
                <option key={range.hours} value={range.hours}>
                  {range.label}
                </option>
              ))}
            </Select>
          </span>
          <span className="w-44">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen" leadingIcon={<Search className="h-4 w-4" />} />
          </span>
          <Tabs
            aria-label="Darstellung"
            items={[
              { id: "plain", label: "Klartext" },
              { id: "raw", label: "Rohdaten" },
            ]}
            value={raw ? "raw" : "plain"}
            onChange={(next) => setRaw(next === "raw")}
          />
          <span className="ml-auto">
            <Button onClick={() => void copy()}>
              <Copy className="h-4 w-4" />
              {copied ? "Kopiert" : "Kopieren"}
            </Button>
          </span>
        </div>

        {log.error ? <Hint tone="bad">Das Protokoll ist nicht erreichbar: {log.error}</Hint> : null}
        {log.data?.missing.length ? <Hint tone="warn">Nicht lesbar: {log.data.missing.join(", ")}. Die Liste ist unvollständig.</Hint> : null}

        {raw ? (
          <pre className="min-h-0 flex-1 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text">
            {activity.data?.placeholder ? "Noch keine echten Einträge. " : null}
            {rawLines.join("\n") || activity.error?.message || "Keine Rohdaten vorhanden."}
          </pre>
        ) : (
          <div className="space-y-2">
            {tab === "errors" ? errors.map((entry) => <ErrorCard key={entry.id} entry={entry} onChanged={() => void log.reload()} />) : null}
            {tab !== "errors" ? shown.map((entry) => <LogRow key={entry.id} entry={entry} />) : null}
            {near.length ? (
              <div className="pt-2">
                <p className="pb-1 text-[13px] font-semibold">Kurz davor und danach</p>
                {near.map((entry) => (
                  <LogRow key={entry.id} entry={entry} />
                ))}
              </div>
            ) : null}
            {log.data && !shown.length ? (
              <p className="py-10 text-center text-[13px] text-[var(--ds-text-muted)]">
                {tab === "errors" ? "Keine Fehler in diesem Zeitraum." : "Keine Einträge in diesem Zeitraum."}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
