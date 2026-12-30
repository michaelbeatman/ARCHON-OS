import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Copy, Download, Eraser, Pause, Play, Plus, Search, Sparkles } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Hint, Input, Pane, PillFilter, Select, Switch } from "@/components/ui";
import { apiFetch, type AuditLogResponse, type CommFeedResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { shortWhen, toMillis } from "@/lib/messageTime";
import { goTo, openDialog } from "@/lib/navigate";
import { AVAILABLE_CONTAINERS, type LogLevel } from "./shared";
import { parseLine, type ParsedLine } from "./telemetry";
import type { LogStreamController } from "./useLogStream";

const SERVICES: Record<string, { name: string; hint: string }> = {
  all: { name: "Alle Dienste", hint: "alles in einer Liste" },
  "ARCHON-OS": { name: "Archon", hint: "Oberfläche und Steuerung" },
  hermes: { name: "Hermes", hint: "führt die Agenten aus" },
  n8n: { name: "n8n", hint: "feste Abläufe" },
  omniroute: { name: "OmniRoute", hint: "verteilt an die Modelle" },
  "Pocketbase-Media": { name: "Dateiablage", hint: "Bilder und Anhänge" },
  "docker-socket-proxy": { name: "Docker-Brücke", hint: "abgesicherter Zugriff auf Docker" },
  openmontage: { name: "OpenMontage", hint: "Videos und Medien" },
};

const SHOWN_AGENTS = 6;

interface Props {
  stream: LogStreamController;
  source: "containers" | "profiles";
  onSource: (source: "containers" | "profiles") => void;
}

/** Wann jeder Agent zuletzt etwas getan hat, aus Protokoll und Nachrichten. */
function useLastActive(): Record<string, number> {
  const [last, setLast] = useState<Record<string, number>>({});
  useEffect(() => {
    void Promise.allSettled([
      apiFetch<AuditLogResponse>("/api/operations/governance/audit-log?limit=200"),
      apiFetch<CommFeedResponse>("/api/operations/comm-feed?limit=100"),
    ]).then(([audit, comm]) => {
      const next: Record<string, number> = {};
      const note = (id: unknown, at: unknown) => {
        const ms = toMillis(at as string);
        if (id && ms > (next[String(id)] ?? 0)) next[String(id)] = ms;
      };
      if (audit.status === "fulfilled") for (const e of audit.value.entries ?? []) note(e.agent_id, e.timestamp);
      if (comm.status === "fulfilled") for (const e of comm.value.feed ?? []) note(e.author_id, e.timestamp);
      setLast(next);
    });
  }, []);
  return last;
}

export function ProtocolsTab({ stream, source, onSource }: Props) {
  const [query, setQuery] = useState("");
  const [allAgents, setAllAgents] = useState(false);
  const lastActive = useLastActive();
  const needle = query.trim().toLowerCase();

  const services = AVAILABLE_CONTAINERS.filter((c) => `${c.name} ${SERVICES[c.id]?.name ?? ""} ${SERVICES[c.id]?.hint ?? ""}`.toLowerCase().includes(needle));
  const agents = useMemo(
    () =>
      stream.profiles
        .filter((p) => `${p.id} ${p.name ?? ""} ${p.person_name ?? ""}`.toLowerCase().includes(needle))
        .sort((a, b) => (lastActive[b.id] ?? 0) - (lastActive[a.id] ?? 0)),
    [stream.profiles, needle, lastActive],
  );
  const visibleAgents = allAgents || needle ? agents : agents.slice(0, SHOWN_AGENTS);
  const selectedProfile = stream.activeProfile;
  const title =
    source === "containers"
      ? (SERVICES[stream.selectedContainer]?.name ?? stream.selectedContainer)
      : selectedProfile?.person_name || selectedProfile?.name || stream.selectedProfileId || "Agent";
  const row = (selected: boolean) =>
    cn(
      "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-3 py-2 text-left",
      selected ? "border-[var(--ds-text-primary)]" : "border-transparent hover:bg-[var(--ds-bg-subtle)]",
    );

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="flex min-h-0 flex-col gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Dienst oder Agent suchen" aria-label="Dienst oder Agent suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          <h2 className="pt-1 text-[13px] font-semibold text-[var(--ds-text-muted)]">Dienste</h2>
          {services.map((c) => (
            <button
              key={c.id}
              type="button"
              title={c.port === "Multi" ? undefined : `${c.id}, Port ${c.port}`}
              onClick={() => {
                onSource("containers");
                stream.selectContainer(c.id);
              }}
              className={row(source === "containers" && stream.selectedContainer === c.id)}
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ds-text-muted)]" aria-hidden />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold">{SERVICES[c.id]?.name ?? c.name}</span>
                <span className="block truncate text-xs text-[var(--ds-text-muted)]">{SERVICES[c.id]?.hint ?? c.desc}</span>
              </span>
            </button>
          ))}
          <h2 className="pt-2 text-[13px] font-semibold text-[var(--ds-text-muted)]">Agenten</h2>
          {stream.profilesError ? <Hint tone="bad">{stream.profilesError}</Hint> : null}
          {visibleAgents.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.id}
              onClick={() => {
                onSource("profiles");
                stream.selectProfile(p.id);
              }}
              className={row(source === "profiles" && stream.selectedProfileId === p.id)}
            >
              <Avatar src={p.avatar} name={p.person_name || p.name || p.id} size={30} />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold">{p.person_name || p.name || p.id}</span>
                <span className="block truncate text-xs text-[var(--ds-text-muted)]">{lastActive[p.id] ? `zuletzt ${shortWhen(lastActive[p.id]!)}` : p.name || p.role || p.id}</span>
              </span>
            </button>
          ))}
          {!needle && agents.length > SHOWN_AGENTS ? (
            <button type="button" onClick={() => setAllAgents((v) => !v)} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-[13px] text-[var(--ds-text-muted)]">
              <ChevronRight className={cn("h-4 w-4", allAgents && "rotate-90")} />
              {allAgents ? "Weniger Agenten" : `Weitere Agenten (${agents.length - SHOWN_AGENTS})`}
            </button>
          ) : null}
        </div>
      </div>
      <Console title={title} stream={stream} />
    </div>
  );
}

function Console({ title, stream }: { title: string; stream: LogStreamController }) {
  const [openLine, setOpenLine] = useState(-1);
  const counts = useMemo(() => {
    let error = 0;
    let warn = 0;
    for (const line of stream.rawLogs.split("\n")) {
      if (!line.trim()) continue;
      const { level } = parseLine(line);
      if (level === "error") error += 1;
      else if (level === "warn") warn += 1;
    }
    return { error, warn };
  }, [stream.rawLogs]);
  useEffect(() => setOpenLine(-1), [title, stream.logLevel, stream.logSearch]);

  const metrics = stream.metrics ? `CPU ${(stream.metrics.cpu ?? 0).toFixed(1)} %, Speicher ${(stream.metrics.memory_mb ?? 0).toFixed(0)} MB` : "";

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[16px] font-semibold">{title}</h2>
          <p className="text-xs text-[var(--ds-text-muted)]">{metrics || `${stream.filteredLines.length} Zeilen`}</p>
        </div>
        <span className="w-[220px]">
          <Input value={stream.logSearch} onChange={(e) => stream.setLogSearch(e.target.value)} placeholder="Im Text suchen" aria-label="Im Text suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
        </span>
        <PillFilter<LogLevel>
          items={[
            { id: "ALL", label: "Alles" },
            { id: "ERROR", label: "Fehler", count: counts.error },
            { id: "WARN", label: "Warnungen", count: counts.warn },
          ]}
          value={stream.logLevel}
          onChange={stream.setLogLevel}
          aria-label="Stufe"
        />
      </div>

      <div ref={stream.terminalRef} onScroll={stream.handleTerminalScroll} className="min-h-0 flex-1 overflow-y-auto py-1 select-text">
        {stream.logsError && !stream.rawLogs ? (
          <EmptyState
            icon={<Search className="h-4 w-4" />}
            title="Protokoll nicht erreichbar"
            description={stream.logsError}
            action={<Button onClick={() => void stream.fetchLogsOnce()}>Erneut versuchen</Button>}
          />
        ) : stream.filteredLines.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-[var(--ds-text-muted)]">
            {stream.rawLogs ? "Keine Zeile passt zum Filter." : stream.logsLoading ? "Lädt …" : "Noch keine Einträge."}
          </p>
        ) : (
          stream.filteredLines.map((line, index) => {
            const parsed = parseLine(line);
            return (
              <div key={`${index}-${line}`}>
                <button
                  type="button"
                  onClick={() => {
                    if (window.getSelection()?.toString()) return;
                    setOpenLine((open) => (open === index ? -1 : index));
                  }}
                  aria-expanded={openLine === index}
                  className={cn(
                    "grid w-full cursor-pointer grid-cols-[72px_84px_minmax(0,1fr)] items-start gap-3 px-4 py-1.5 text-left text-[13px] select-text",
                    parsed.level === "error" ? "bg-red-50 dark:bg-red-950/30" : parsed.level === "warn" ? "bg-amber-50 dark:bg-amber-950/30" : "hover:bg-[var(--ds-bg-subtle)]",
                  )}
                >
                  <span className="text-[var(--ds-text-muted)] tabular-nums">{parsed.time}</span>
                  <span>
                    {parsed.level === "info" ? "Info" : <Chip tone={parsed.level === "error" ? "bad" : "warn"}>{parsed.level === "error" ? "Fehler" : "Warnung"}</Chip>}
                  </span>
                  <span className="break-words whitespace-pre-wrap">
                    {parsed.source ? <span className="mr-2 text-[var(--ds-text-muted)]">{parsed.source}</span> : null}
                    {parsed.text}
                  </span>
                </button>
                {openLine === index ? <LineDetail title={title} raw={line} parsed={parsed} /> : null}
              </div>
            );
          })
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[var(--ds-border)] px-4 py-3">
        <span title={stream.liveReason || undefined}>
          <Chip tone={stream.isPaused ? "warn" : stream.liveMode === "live" ? "ok" : "neutral"}>
            {stream.isPaused ? "Angehalten" : stream.liveMode === "live" ? "Live" : "Alle 2,5 Sekunden"}
          </Chip>
        </span>
        <Button variant="secondary" onClick={() => stream.setIsPaused((p) => !p)}>
          {stream.isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          {stream.isPaused ? "Fortsetzen" : "Anhalten"}
        </Button>
        <label className="flex items-center gap-2 text-[13px]">
          Springt ans Ende
          <Switch checked={stream.autoScroll} onCheckedChange={stream.setAutoScroll} aria-label="Springt automatisch ans Ende" className="[&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]" />
        </label>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Select aria-label="Zeilen" value={String(stream.tailCount)} onChange={(e) => stream.setTailCount(Number(e.target.value) || 250)}>
            <option value="100">100 Zeilen</option>
            <option value="250">250 Zeilen</option>
            <option value="500">500 Zeilen</option>
          </Select>
          <Button variant="secondary" onClick={() => stream.setRawLogs("")}>
            <Eraser className="h-4 w-4" />
            Anzeige leeren
          </Button>
          <Button variant="secondary" disabled={!stream.rawLogs} onClick={stream.handleDownloadLogs}>
            <Download className="h-4 w-4" />
            Speichern
          </Button>
        </span>
      </div>
    </Pane>
  );
}

/** Eine angeklickte Zeile: erklären lassen, als Aufgabe anlegen, kopieren. */
function LineDetail({ title, raw, parsed }: { title: string; raw: string; parsed: ParsedLine }) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const explain = async () => {
    setBusy(true);
    try {
      const data = await apiFetch<{ answer?: string; error?: string }>("/api/help/ask", {
        method: "POST",
        body: {
          view_id: "log_stream",
          question: `Erkläre in zwei einfachen Sätzen, was diese Protokollzeile von „${title}“ bedeutet und ob ich etwas tun muss: ${raw.slice(0, 1500)}`,
        },
        timeoutMs: 60_000,
      });
      setAnswer(data.answer || data.error || "Dazu kam keine Antwort.");
    } catch (err) {
      setAnswer(`Die Erklärung ging nicht: ${err instanceof Error ? err.message : String(err)}`);
    }
    setBusy(false);
  };

  return (
    <div className="mx-4 my-2 space-y-2 rounded-[12px] border border-[var(--ds-border)] p-3.5 text-[13px]">
      {answer ? <p className="whitespace-pre-wrap">{answer}</p> : null}
      <p className="text-xs break-all text-[var(--ds-text-muted)]">{raw}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => void explain()}>
          <Sparkles className="h-4 w-4" />
          {busy ? "Moment …" : "Was heißt das?"}
        </Button>
        {/plugin/i.test(raw) ? (
          <Button variant="secondary" onClick={() => goTo("/app/plugins")}>
            <ArrowRight className="h-4 w-4" />
            Zu den Plugins
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => openDialog("openNewTaskModal", { args: [`${title}: ${parsed.text.slice(0, 80)}`, `Protokollzeile:\n${raw}`] })}>
          <Plus className="h-4 w-4" />
          Als Aufgabe anlegen
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            void navigator.clipboard?.writeText(raw).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          <Copy className="h-4 w-4" />
          {copied ? "Kopiert" : "Zeile kopieren"}
        </Button>
      </div>
    </div>
  );
}
