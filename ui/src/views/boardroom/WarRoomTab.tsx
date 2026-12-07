import { useCallback, useEffect, useState } from "react";
import { Flame, RefreshCw, Scale, ShieldAlert } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui";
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

function riskTone(level?: string): "danger" | "warning" | "success" | "neutral" {
  const up = String(level || "").toUpperCase();
  if (up === "CRITICAL" || up === "HIGH") return "danger";
  if (up === "MEDIUM") return "warning";
  if (up === "LOW") return "success";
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
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[400px_1fr]">
      <div className="flex min-h-0 flex-col gap-3">
        <Card className="flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              <ShieldAlert className="h-4 w-4 text-[var(--status-danger)]" />
              Pre-Mortem Stresstest
            </span>
            <Badge tone="danger">3 Gegner-Rollen</Badge>
          </div>
          <p className="text-[11px] leading-snug text-[var(--text-muted)]">
            Prüft Entwürfe durch Großkunde, Pentester & Compliance-Auditor. Hohes Risiko löst fail-closed ein HITL-Gate aus.
          </p>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            <span>Thema / Vorhaben</span>
            <Input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="z. B. Rollout Zero-Egress-Gateway v1.0"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            <span>Entwurf / Entscheidungs-Vorschlag</span>
            <textarea
              rows={5}
              value={proposal}
              onChange={(e) => setProposal(e.target.value)}
              placeholder="Architektur, Rollout-Plan, Vertragsbedingungen oder Sicherheitsannahmen..."
              className="w-full resize-none rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--text-secondary)]">
            <span>Optionale Kanban Task-ID</span>
            <Input
              value={taskId}
              onChange={(e) => setTaskId(e.target.value)}
              placeholder="Optional, z. B. task-42"
            />
          </label>
          {error && <p className="text-[11px] font-medium text-[var(--status-danger)]">{error}</p>}
          <Button variant="primary" onClick={() => void onRun()} disabled={running}>
            <Flame className="h-3.5 w-3.5" />
            {running ? "Simulation läuft..." : "War-Room Simulation starten"}
          </Button>
        </Card>

        <Card className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
            <span className="text-[11px] font-bold uppercase text-[var(--text-primary)]">
              Vergangene Stresstests
            </span>
            <Button size="xs" variant="ghost" onClick={() => void loadHistory()} disabled={loadingHistory}>
              <RefreshCw className="h-3 w-3" />
            </Button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {history.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">Noch keine War-Room-Läufe gespeichert.</p>
            ) : (
              history.map((row) => {
                const lvl = String(row.overall_risk_level || row.risk_level || "MEDIUM").toUpperCase();
                return (
                  <button
                    key={row.id}
                    type="button"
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
                    className="flex w-full items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left transition hover:border-[var(--accent-primary)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {row.topic || `Simulation #${row.id}`}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">{row.created_at || ""}</div>
                    </div>
                    <Badge tone={riskTone(lvl)}>{lvl}</Badge>
                  </button>
                );
              })
            )}
          </div>
        </Card>
      </div>

      <Card className="flex min-h-0 flex-col gap-3 overflow-hidden p-3.5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            <Scale className="h-4 w-4 text-[var(--status-warn)]" />
            War-Room Auswertung & Gegner-Gutachten
          </span>
          {result?.overall_risk_level && (
            <Badge tone={riskTone(result.overall_risk_level)}>
              RISIKO: {String(result.overall_risk_level).toUpperCase()}
              {result.blocked ? " · BLOCKIERT" : ""}
            </Badge>
          )}
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          {!result ? (
            <EmptyState
              icon={<ShieldAlert className="h-6 w-6" />}
              title="Noch keine War-Room-Simulation gestartet"
              description="Starte links einen Stresstest oder wähle einen vergangenen Lauf aus der Historie."
            />
          ) : (
            <>
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-1">
                <div className="text-xs font-bold text-[var(--text-primary)]">{result.topic}</div>
                <p className="font-mono text-[11px] text-[var(--text-secondary)]">{result.recommendation}</p>
                {result.hitl_enforcement && (
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    HITL-Gate: Decision={String(Boolean(result.hitl_enforcement.decision_created))}, Task-Block=
                    {String(Boolean(result.hitl_enforcement.task_blocked))}
                  </p>
                )}
              </div>
              {Array.isArray(result.adversary_evaluations) && result.adversary_evaluations.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  {result.adversary_evaluations.map((ev, idx) => {
                    const evLvl = String(ev.risk_level || ev.severity || "MEDIUM").toUpperCase();
                    return (
                      <div
                        key={idx}
                        className="flex flex-col gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-mono text-[11px] font-bold text-[var(--text-primary)]">
                            {ev.adversary || ev.role || ev.persona || "Gegner"}
                          </span>
                          <Badge tone={riskTone(evLvl)}>{evLvl}</Badge>
                        </div>
                        <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {ev.critique || ev.findings || ev.analysis || ev.response || ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
              {Array.isArray(result.mitigation_plan) && result.mitigation_plan.length > 0 && (
                <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-1">
                  <div className="font-mono text-[11px] font-bold uppercase text-[var(--status-warn)]">
                    Empfohlene Gegenmaßnahmen
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-[11px] text-[var(--text-primary)]">
                    {result.mitigation_plan.map((item, idx) => (
                      <li key={idx}>{typeof item === "string" ? item : JSON.stringify(item)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
