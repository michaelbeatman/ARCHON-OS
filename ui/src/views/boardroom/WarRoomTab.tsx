import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, ShieldAlert } from "lucide-react";
import { Button, EmptyState, Input } from "@/components/ui";
import { Avatar, Chip, Hint, ListRow, Pane } from "@/components/ui/Flat";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { apiFetch } from "@/lib/api";

interface AdversaryEvaluation {
  adversary?: string;
  role?: string;
  persona?: string;
  risk_level?: string;
  severity?: string;
  critique?: string;
  findings?: string;
  analysis?: string;
  response?: string;
}

interface WarRoomResult {
  topic?: string;
  overall_risk_level?: string;
  blocked?: boolean;
  recommendation?: string;
  hitl_enforcement?: {
    decision_created?: boolean;
    task_blocked?: boolean;
  } | null;
  adversary_evaluations?: AdversaryEvaluation[];
  mitigation_plan?: Array<string | Record<string, unknown>>;
}

interface WarRoomHistoryRow {
  id: number;
  topic?: string;
  overall_risk_level?: string;
  risk_level?: string;
  mitigation_plan?: string;
  created_at?: string;
  simulation_json?: {
    adversary_evaluations?: AdversaryEvaluation[];
  };
}

const riskWord = (level?: string) => ({ CRITICAL: "kritisch", HIGH: "hoch", MEDIUM: "mittel", LOW: "niedrig" })[String(level ?? "").toUpperCase()] ?? "offen";

function riskTone(level?: string): "bad" | "warn" | "ok" | "neutral" {
  const up = String(level || "").toUpperCase();
  if (up === "CRITICAL" || up === "HIGH") return "bad";
  if (up === "MEDIUM") return "warn";
  if (up === "LOW") return "ok";
  return "neutral";
}

export function WarRoomTab() {
  const [topic, setTopic] = useState("");
  const [proposal, setProposal] = useState("");
  const [taskId, setTaskId] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WarRoomResult | null>(null);
  const [history, setHistory] = useState<WarRoomHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ history?: WarRoomHistoryRow[] }>(
        "/api/simulation/war-room/history?limit=15",
      );
      setHistory(Array.isArray(res.history) ? res.history : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Historie konnte nicht geladen werden.");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const onRun = async () => {
    const cleanTopic = topic.trim();
    const cleanProposal = proposal.trim();
    if (!cleanTopic || !cleanProposal) {
      setError("Bitte Thema und Entwurf ausfüllen.");
      return;
    }
    setError(null);
    setRunning(true);
    try {
      const payload: Record<string, string> = { topic: cleanTopic, proposal: cleanProposal };
      if (taskId.trim()) payload.task_id = taskId.trim();
      const data = await apiFetch<WarRoomResult>("/api/simulation/war-room", {
        method: "POST",
        body: payload,
      });
      setResult(data);
      void loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "War-Room-Simulation fehlgeschlagen.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <Pane className="flex min-h-[320px] flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <TaskField label="Thema" htmlFor="war-topic">
            <Input id="war-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="z. B. Rollout der neuen Version" />
          </TaskField>
          <TaskField label="Entwurf" htmlFor="war-proposal">
            <textarea id="war-proposal" rows={6} value={proposal} onChange={(e) => setProposal(e.target.value)} placeholder="Plan, Vertragsbedingungen oder Annahmen" className={FIELD_CLASS} />
          </TaskField>
          <TaskField label="Aufgaben-Nummer (optional)" htmlFor="war-task">
            <Input id="war-task" value={taskId} onChange={(e) => setTaskId(e.target.value)} placeholder="Bei hohem Risiko wird diese Aufgabe gesperrt" />
          </TaskField>
          <p className="text-xs text-[var(--ds-text-muted)]">Großkunde, Angreifer und Datenschutzprüfer greifen den Entwurf an. Bei hohem Risiko wartet er auf deine Freigabe.</p>
          {error ? <p role="alert" className="text-xs text-red-600">{error}</p> : null}
          <div className="border-t border-[var(--ds-border)] pt-3">
            <div className="mb-1 flex items-center justify-between">
              <p className="text-[13px] font-semibold">Frühere Prüfungen</p>
              <Button variant="ghost" size="icon" title="Neu laden" aria-label="Neu laden" onClick={() => void loadHistory()} disabled={loadingHistory}>
                <RefreshCw className="h-4 w-4 shrink-0" />
              </Button>
            </div>
            {history.length === 0 ? <p className="text-xs text-[var(--ds-text-muted)]">Noch keine.</p> : null}
            {history.map((row) => {
              const lvl = String(row.overall_risk_level || row.risk_level || "MEDIUM").toUpperCase();
              return (
                <ListRow
                  key={row.id}
                  title={row.topic || `Prüfung ${row.id}`}
                  sub={row.created_at}
                  trail={<Chip tone={riskTone(lvl)}>{riskWord(lvl)}</Chip>}
                  onClick={() =>
                    setResult({
                      topic: row.topic,
                      overall_risk_level: lvl,
                      blocked: lvl === "HIGH" || lvl === "CRITICAL",
                      recommendation: row.mitigation_plan || "",
                      adversary_evaluations: row.simulation_json?.adversary_evaluations || [],
                      mitigation_plan: row.mitigation_plan ? [row.mitigation_plan] : [],
                    })
                  }
                />
              );
            })}
          </div>
        </div>
        <div className="flex shrink-0 justify-end border-t border-[var(--ds-border)] px-4 py-3">
          <Button variant="primary" onClick={() => void onRun()} disabled={running}>
            <Play className="h-4 w-4" /> {running ? "Prüfung läuft …" : "Prüfung starten"}
          </Button>
        </div>
      </Pane>

      <Pane className="flex min-h-[360px] flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
          <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{result?.topic || "Einschätzung der Gegner"}</p>
          {result?.overall_risk_level ? (
            <Chip tone={riskTone(result.overall_risk_level)}>
              Risiko {riskWord(result.overall_risk_level)}
              {result.blocked ? ", gesperrt" : ""}
            </Chip>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {!result ? (
            <EmptyState icon={<ShieldAlert className="h-8 w-8" />} title="Noch keine Prüfung" description="Starte links eine Prüfung oder öffne eine frühere." />
          ) : (
            <>
              {result.recommendation ? <Hint tone={riskTone(result.overall_risk_level)}>{result.recommendation}</Hint> : null}
              {result.hitl_enforcement ? (
                <p className="text-xs text-[var(--ds-text-muted)]">
                  Freigabe angelegt: {result.hitl_enforcement.decision_created ? "ja" : "nein"}. Aufgabe gesperrt: {result.hitl_enforcement.task_blocked ? "ja" : "nein"}.
                </p>
              ) : null}
              {(result.adversary_evaluations ?? []).map((ev, idx) => {
                const name = ev.adversary || ev.role || ev.persona || "Gegner";
                const level = String(ev.risk_level || ev.severity || "MEDIUM").toUpperCase();
                return (
                  <article key={idx} className="flex items-start gap-3">
                    <Avatar name={name} size={34} />
                    <div className="min-w-0 flex-1">
                      <header className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold">{name}</span>
                        <Chip tone={riskTone(level)}>{riskWord(level)}</Chip>
                      </header>
                      <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed">{ev.critique || ev.findings || ev.analysis || ev.response || ""}</p>
                    </div>
                  </article>
                );
              })}
              {result.mitigation_plan?.length ? (
                <div className="rounded-[var(--ds-radius-lg)] bg-[var(--ds-bg-subtle)] p-4">
                  <p className="mb-1 text-[13px] font-semibold">Gegenmaßnahmen</p>
                  <ul className="list-disc space-y-1 pl-4 text-[13px]">
                    {result.mitigation_plan.map((item, idx) => (
                      <li key={idx}>{typeof item === "string" ? item : JSON.stringify(item)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </div>
      </Pane>
    </div>
  );
}
