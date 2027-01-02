import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveReload } from "@/lib/live";
import { fetchOpenApprovals } from "@/lib/api/openApprovals";
import { getChatProfiles } from "@/views/chatProfiles";
import type { AuditLike } from "@/lib/auditText";
import type { GuardianSessionUsage, GuardianTrendPoint, KanbanTask } from "@/lib/api";

/** Acht Abrufe auf einmal, deshalb mit mehr Abstand als die Listen. */
const GAP_MS = 15_000;
const TIMEOUT_MS = 2500;
/** Ohne Lebenszeichen länger als das gilt eine laufende Aufgabe als hängend. */
export const STUCK_MINUTES = 30;

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

export interface PolicyGate {
  id: string;
  title: string;
  reason: string;
  minutes: number | null;
  contentHash?: string;
}

export interface RunningTask {
  id: string;
  title: string;
  agentId: string;
  agent: string;
  avatar?: string;
  state: "working" | "waiting" | "stuck" | "blocked";
  minutes: number | null;
}

export interface DashboardData {
  loaded: boolean;
  services: { up: number; total: number; down: string[] } | null;
  agentsActive: number;
  agentsTotal: number;
  gates: PolicyGate[];
  running: RunningTask[];
  openTasks: number;
  doneTasks: number;
  costToday: number;
  costMonth: number;
  dailyBudget: number | null;
  slots: { used: number; max: number } | null;
  sessions: GuardianSessionUsage[];
  history: GuardianTrendPoint[];
  dataSince?: string;
  audit: AuditLike[];
}

const EMPTY: DashboardData = {
  loaded: false, services: null, agentsActive: 0, agentsTotal: 0, gates: [], running: [], openTasks: 0, doneTasks: 0,
  costToday: 0, costMonth: 0, dailyBudget: null, slots: null, sessions: [], history: [], audit: [],
};

function minutesSince(raw: unknown): number | null {
  if (!raw) return null;
  const n = Number(raw);
  const ms = Number.isFinite(n) && n > 1e9 ? (n < 1e12 ? n * 1000 : n) : new Date(String(raw)).getTime();
  return Number.isFinite(ms) ? Math.max(0, Math.round((Date.now() - ms) / 60_000)) : null;
}

/** Eine laufende Aufgabe aus dem Board mit ehrlichem Zustand. */
export function toRunning(task: KanbanTask, status: string, person?: { name?: string; avatar?: string }): RunningTask {
  const minutes = minutesSince(task.started_at ?? task.created_at);
  const quiet = minutesSince(task.last_event_at ?? task.started_at);
  const state =
    status === "blocked" ? "blocked" : status === "review" ? "waiting" : quiet !== null && quiet >= STUCK_MINUTES ? "stuck" : "working";
  return {
    id: task.id,
    title: String(task.title ?? "").trim() || "Aufgabe ohne Titel",
    agentId: String(task.assignee ?? ""),
    agent: person?.name || String(task.assignee_name ?? "").trim() || "Noch niemand",
    avatar: person?.avatar || task.assignee_avatar,
    state,
    minutes: state === "stuck" ? quiet : minutes,
  };
}

const RANK: Record<RunningTask["state"], number> = { stuck: 0, blocked: 1, waiting: 2, working: 3 };

export function useDashboard() {
  const [data, setData] = useState<DashboardData>(EMPTY);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    const get = async (url: string): Promise<unknown> => {
      const ctl = new AbortController();
      const timer = window.setTimeout(() => ctl.abort(), TIMEOUT_MS);
      try {
        const res = await fetch(url, { headers: { Accept: "application/json" }, credentials: "include", signal: ctl.signal });
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      } finally {
        window.clearTimeout(timer);
      }
    };
    // Profile nur einmal holen (vorher zusätzlich getChatProfiles() parallel = doppelter
    // Profilabruf). Offene Freigaben teilen sich einen laufenden Abruf mit dem Overlay.
    const [health, stats, config, profilesRaw, approvals, board, audit, conc] = await Promise.all([
      get("/api/system/health"),
      get("/api/guardian/stats"),
      get("/api/guardian/config"),
      get("/api/hermes/profiles"),
      fetchOpenApprovals(),
      get("/api/operations/kanban/tasks"),
      get("/api/operations/governance/audit-log?limit=40"),
      get("/api/operations/governance/concurrency"),
    ]);
    if (!alive.current) return;

    let profs = list<Rec>(Array.isArray(profilesRaw) ? profilesRaw : rec(profilesRaw).profiles);
    if (!profs.length) {
      // Schwerer Profil-Endpunkt nicht erreichbar: schlanker, gecachter Bestand als
      // Rückfall – nacheinander statt parallel, damit nichts doppelt geladen wird.
      const people = await Promise.race([
        getChatProfiles(),
        new Promise<[]>((r) => window.setTimeout(() => r([]), TIMEOUT_MS)),
      ]);
      if (!alive.current) return;
      profs = list<Rec>(people);
    }

    const services = rec(rec(health).services);
    const names = Object.keys(services);
    const active = profs.filter((p) => {
      const runtime = String(p.runtime_status ?? "").toLowerCase();
      const status = String(p.status ?? "").toLowerCase();
      // runtime_status ist maßgeblich; fehlt es (z. B. Lean-Rückfall), zählt der Profilstatus.
      return runtime ? ["active", "running"].includes(runtime) : ["active", "running"].includes(status);
    }).length;
    const byId = new Map(
      profs.map((r) => {
        return [String(r.id), { name: String(r.person_name || r.name || ""), avatar: String(r.avatar_url || r.avatar || "") }] as const;
      }),
    );
    const columns = rec(rec(board).columns);
    const col = (key: string) => list<KanbanTask>(columns[key]);
    const running = (["in_progress", "review", "blocked"] as const)
      .flatMap((s) => col(s).map((task) => toRunning(task, s, byId.get(String(task.assignee ?? "")))))
      .sort((a, b) => RANK[a.state] - RANK[b.state]);
    const history = list<GuardianTrendPoint>(rec(stats).history);
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const budget = rec(rec(config).budget).daily_budget;

    setData({
      loaded: true,
      services: health
        ? {
            up: names.filter((n) => rec(services[n]).status === "up").length,
            total: names.length,
            down: names.filter((n) => rec(services[n]).status !== "up"),
          }
        : null,
      agentsActive: active,
      agentsTotal: profs.length,
      gates: list<Rec>(rec(approvals).requests)
        .filter((r) => ["pending", "first_approved", "escalated", "escalated_blocked"].includes(String(r.status)))
        .map((r) => ({
          id: String(r.id),
          title: String(r.title || "Freigabe"),
          reason: String(r.reason || ""),
          minutes: r.age_minutes == null ? null : num(r.age_minutes),
          contentHash: r.content_hash ? String(r.content_hash) : undefined,
        })),
      running,
      openTasks: ["triage", "todo", "ready", "scheduled"].reduce((sum, key) => sum + col(key).length, 0),
      doneTasks: col("done").length,
      costToday: num(history.find((p) => p.date === day)?.cost),
      costMonth: history.filter((p) => String(p.date).startsWith(day.slice(0, 7))).reduce((sum, p) => sum + num(p.cost), 0),
      dailyBudget: budget == null ? null : num(budget),
      slots: conc ? { used: num(rec(conc).active_semaphore_slots), max: num(rec(conc).max_tasks) } : null,
      sessions: list<GuardianSessionUsage>(rec(stats).sessions),
      history,
      dataSince: (rec(stats).data_since as string | null) || history[0]?.date,
      audit: list<AuditLike>(rec(audit).entries),
    });
  }, []);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);
  useLiveReload(reload, ["approvals", "kanban"], { gapMs: GAP_MS });

  return { data, reload };
}
