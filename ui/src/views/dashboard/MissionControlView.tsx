import { useCallback, useEffect, useState } from "react";
import { Activity, Cpu, DollarSign, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import { Badge, Button, Card, KpiTile } from "@/components/ui";
import { apiFetch } from "@/lib/api";

interface MissionControlTask {
  id: string;
  title?: string;
  status?: string;
  agent_name?: string;
  agent_id?: string;
  priority?: string;
}

interface MissionControlResponse {
  tasks?: MissionControlTask[];
  metrics?: {
    active_agents?: number;
    tpm?: number;
    daily_cost_usd?: number;
    pending_approvals?: number;
    health_score?: number;
  };
}

interface DiagnosticsResponse {
  health_score?: number;
  status?: string;
}

export function MissionControlView() {
  const [tasks, setTasks] = useState<MissionControlTask[]>([]);
  const [metrics, setMetrics] = useState<MissionControlResponse["metrics"]>({});
  const [diagScore, setDiagScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mc, diag] = await Promise.allSettled([
        apiFetch<MissionControlResponse>("/api/mission-control"),
        apiFetch<DiagnosticsResponse>("/api/system/diagnostics"),
      ]);
      if (mc.status === "fulfilled") {
        setTasks(Array.isArray(mc.value.tasks) ? mc.value.tasks : []);
        setMetrics(mc.value.metrics || {});
      }
      if (diag.status === "fulfilled" && typeof diag.value.health_score === "number") {
        setDiagScore(diag.value.health_score);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mission Control Daten nicht ladbar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byStatus = {
    todo: tasks.filter((t) => t.status === "todo" || t.status === "pending"),
    in_progress: tasks.filter((t) => t.status === "in_progress" || t.status === "running"),
    approval: tasks.filter((t) => t.status === "approval" || t.status === "review"),
    blocked: tasks.filter((t) => t.status === "blocked"),
    done: tasks.filter((t) => t.status === "done" || t.status === "completed"),
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <Activity className="h-4 w-4 text-[var(--accent-primary)]" />
            Mission Control · Leitstand
          </h1>
          <p className="text-[11px] text-[var(--text-muted)]">
            Flotten-KPIs, aktive Tasks & Governance-Gates im Echtzeit-Überblick
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Aktualisieren
        </Button>
      </header>

      {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        <KpiTile label="Aktive Agenten" value={String(metrics?.active_agents ?? byStatus.in_progress.length)} icon={<Cpu className="h-4 w-4" />} />
        <KpiTile label="Durchsatz (TPM)" value={String(metrics?.tpm ?? 0)} icon={<Zap className="h-4 w-4" />} />
        <KpiTile label="Kosten heute" value={`$${Number(metrics?.daily_cost_usd ?? 0).toFixed(2)}`} icon={<DollarSign className="h-4 w-4" />} />
        <KpiTile label="Approval Gates" value={String(metrics?.pending_approvals ?? byStatus.approval.length)} icon={<ShieldCheck className="h-4 w-4" />} />
        <KpiTile label="System-Health" value={diagScore !== null ? `${diagScore}%` : `${metrics?.health_score ?? 100}%`} icon={<Activity className="h-4 w-4" />} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-5">
        {(
          [
            ["To-Do", byStatus.todo, "neutral"],
            ["In Arbeit", byStatus.in_progress, "info"],
            ["Review / Gate", byStatus.approval, "warning"],
            ["Blockiert", byStatus.blocked, "danger"],
            ["Abgeschlossen", byStatus.done, "success"],
          ] as const
        ).map(([title, list, tone]) => (
          <Card key={title} className="flex min-h-0 flex-col gap-2 overflow-hidden p-3">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
              <span className="text-xs font-bold text-[var(--text-primary)]">{title}</span>
              <Badge tone={tone}>{list.length}</Badge>
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {list.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)]">Keine Einträge</p>
              ) : (
                list.slice(0, 25).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-xs"
                  >
                    <div className="truncate font-semibold text-[var(--text-primary)]">{item.title || item.id}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {item.agent_name || item.agent_id || "unassigned"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default MissionControlView;
