/* Mission Control: zuerst was auf dich wartet, dann was läuft, was es kostet und was zuletzt passiert ist.
 * Alle Werte kommen live aus der API (useDashboard), nichts ist fest eingetragen. */

import { goTo, openDialog } from "@/lib/navigate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Settings } from "lucide-react";
import { TokenActivityChart } from "@/components/charts/TokenActivityChart";
import { TokenResolutionTabs } from "@/components/charts/TokenResolutionTabs";
import { Avatar, Button, Chip, Dot, Fold, Meter, PageHeader, PageShell, Pane, PaneHead, TextLink, type Tone } from "@/components/ui";
import { ApiError, apiFetch } from "@/lib/api";
import { groupAudit } from "@/lib/auditText";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { buildTokenBuckets, formatDataSince, type TokenResolution } from "@/lib/tokenBuckets";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { approveRequest } from "@/views/approvals/approveRequest";
import { duration, euro, waited } from "./format";
import { useDashboard, type PolicyGate, type RunningTask } from "./useDashboard";
import { WaitingPane } from "./WaitingPane";

const MAX_RUNNING = 5;
const MAX_AUDIT = 7;

const STATE: Record<RunningTask["state"], { tone: Tone; text: (minutes: number | null) => string }> = {
  working: { tone: "ok", text: () => "arbeitet" },
  waiting: { tone: "neutral", text: () => "wartet auf Prüfung" },
  blocked: { tone: "neutral", text: () => "wartet auf eine Entscheidung" },
  stuck: { tone: "bad", text: (m) => `hängt ${waited(m)}` },
};

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : String(err));

export function DashboardView() {
  const { t } = useI18n();
  const { data, reload } = useDashboard();
  const [resolution, setResolution] = useState<TokenResolution | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState("");
  const timer = useRef(0);

  const notify = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(""), 3200);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const act = async (id: string, work: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusyId(id);
    try {
      await work();
      notify(done);
      await reload();
      return true;
    } catch (err) {
      notify(`Das hat nicht geklappt: ${message(err)}`);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const approve = (gate: PolicyGate) => void act(gate.id, () => approveRequest(gate.id, gate.contentHash), "Freigegeben");
  const reject = (gate: PolicyGate, reason: string) =>
    act(
      gate.id,
      () => apiFetch(`/api/operations/approvals/requests/${encodeURIComponent(gate.id)}/reject`, { method: "POST", body: { reason } }),
      "Abgelehnt",
    );
  const resetTask = (task: RunningTask) =>
    void act(
      task.id,
      () => apiFetch("/api/operations/kanban/reset-zombies", { method: "POST", body: { task_id: task.id, target_status: "todo" } }),
      "Aufgabe zurückgesetzt. Sie liegt wieder unter To-Do.",
    );

  const autoResolution = useMemo<TokenResolution>(() => {
    const now = Date.now() / 1000;
    if (data.sessions.some((s) => s.last_seen_ts >= now - 7200)) return 0;
    return data.sessions.some((s) => s.last_seen_ts >= now - 86_400) || !data.history.length ? 1 : 2;
  }, [data.sessions, data.history]);
  const shown = resolution ?? autoResolution;
  const buckets = useMemo(
    () =>
      buildTokenBuckets({
        resolution: shown,
        sessions: data.sessions.filter((s) => s.last_seen_ts > 0).map((s) => ({ ts: s.last_seen_ts, tokens: s.total_tokens })),
        history: data.history,
        dataSince: data.dataSince,
      }),
    [data, shown],
  );
  const audit = useMemo(() => groupAudit(data.audit).slice(0, MAX_AUDIT), [data.audit]);
  const budgetPercent = data.dailyBudget ? (data.costToday / data.dailyBudget) * 100 : null;
  const month = new Date().toLocaleDateString("de-DE", { month: "long" });

  const health = !data.loaded
    ? "Lade den aktuellen Stand …"
    : !data.services
      ? "Der Zustand der Dienste ist gerade nicht erreichbar"
      : data.services.down.length === 0
        ? "Alle Dienste laufen"
        : `${data.services.up} von ${data.services.total} Diensten laufen, gestoppt: ${data.services.down.join(", ")}`;

  return (
    <PageShell
      id="view-mission-control"
      bodyClassName="flex flex-col gap-3.5"
      className="light:bg-white"
      header={
        <PageHeader
          title="Mission Control"
          subtitle={health}
          statusDot={data.loaded ? (data.services && !data.services.down.length ? "success" : "warning") : undefined}
          onHelp={() => openContextHelp("dashboard")}
          helpTitle={t("dashboard.help_title", "Hilfe")}
          actions={
            <>
              <Button
                title={t("dashboard.sync_title", "Inhalte aktualisieren (Sync)")}
                disabled={syncing}
                onClick={() => {
                  setSyncing(true);
                  void reload().finally(() => setSyncing(false));
                }}
              >
                <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
                Aktualisieren
              </Button>
              <Button variant="primary" onClick={() => openDialog("opsnewtask")}>
                <Plus className="h-4 w-4" />
                Neue Aufgabe
              </Button>
              <Button
                variant="ghost"
                size="icon"
                id="btn-settings"
                title={t("dashboard.settings_title", "Einstellungen")}
                aria-label={t("dashboard.settings_label", "Einstellungen")}
                onClick={() => openDialog("openSystemSettingsModal")}
              >
                <Settings className="h-4 w-4" />
              </Button>
            </>
          }
        />
      }
    >
      <WaitingPane gates={data.gates} busyId={busyId} onNavigate={goTo} onApprove={approve} onReject={reject} />

      <div className="grid gap-3.5 lg:grid-cols-[1.35fr_1fr]">
        <Pane className="px-4 pb-1.5 pt-3" aria-label="Läuft gerade">
          <PaneHead
            title="Läuft gerade"
            hint={data.loaded ? `${data.agentsActive} von ${data.agentsTotal} Agenten im Einsatz` : undefined}
            action={<TextLink onClick={() => goTo("/app/agenten-kader")}>Zum Kader</TextLink>}
            className="mb-2"
          />
          {data.running.slice(0, MAX_RUNNING).map((task) => {
            const state = STATE[task.state];
            return (
              <div key={task.id} className="flex items-center gap-3 border-t border-[var(--ds-border)] py-2">
                <button
                  type="button"
                  title={`${task.agent} im Kader öffnen`}
                  disabled={!task.agentId}
                  onClick={() => goTo(`/app/agenten-kader?agent=${encodeURIComponent(task.agentId)}`)}
                  className="cursor-pointer disabled:cursor-default"
                >
                  <Avatar src={task.avatar} name={task.agent} size={32} />
                </button>
                <button
                  type="button"
                  onClick={() => goTo(`/app/operations?tab=kanban&task=${encodeURIComponent(task.id)}`)}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <span className="flex items-center gap-1.5 text-[13px]">
                    <Dot tone={state.tone} />
                    <b className="truncate font-semibold">{task.agent}</b>
                    <span className="truncate text-[11.5px] text-[var(--ds-text-muted)]">{state.text(task.minutes)}</span>
                  </span>
                  <span className="block truncate text-xs">{task.title}</span>
                </button>
                {task.state === "stuck" ? (
                  <Button size="xs" disabled={busyId === task.id} onClick={() => resetTask(task)}>
                    Zurücksetzen
                  </Button>
                ) : (
                  <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{duration(task.minutes)}</span>
                )}
              </div>
            );
          })}
          {data.loaded && data.running.length === 0 ? (
            <p className="border-t border-[var(--ds-border)] py-3 text-[13px] text-[var(--ds-text-muted)]">Gerade arbeitet niemand an einer Aufgabe.</p>
          ) : null}
          <button
            type="button"
            onClick={() => goTo("/app/operations?tab=kanban")}
            className="flex w-full cursor-pointer items-center gap-2 border-t border-[var(--ds-border)] py-2.5 text-left text-xs text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
          >
            {data.openTasks} noch nicht begonnen, {data.doneTasks} fertig
            {data.running.length > MAX_RUNNING ? `, ${data.running.length - MAX_RUNNING} weitere laufen` : ""}
            <span className="ml-auto font-semibold text-[var(--ds-text-primary)]">Zum Kanban</span>
          </button>
        </Pane>

        <Pane className="flex flex-col px-4 py-3" aria-label="Kosten">
          <PaneHead title="Kosten" action={<TextLink onClick={() => goTo("/app/token-guard")}>Token Guard</TextLink>} />
          <div className="my-3 grid grid-cols-2">
            {([["Heute", data.costToday], [month, data.costMonth]] as const).map(([label, value]) => (
              <div key={label}>
                <div className="text-xs text-[var(--ds-text-muted)]">{label}</div>
                <div className="text-[22px] font-semibold tracking-tight">{data.loaded ? euro(value) : "…"}</div>
              </div>
            ))}
          </div>
          <Meter percent={budgetPercent} tone={budgetPercent !== null && budgetPercent >= 90 ? "bad" : undefined} />
          <p className="mt-1.5 text-xs text-[var(--ds-text-muted)]">
            {data.dailyBudget ? `${Math.round(budgetPercent ?? 0)} % des Tagesbudgets von ${euro(data.dailyBudget)}` : "Kein Tagesbudget gesetzt"}
          </p>
          <div className="mt-auto flex items-center border-t border-[var(--ds-border)] pt-2.5 text-[13px]">
            Gleichzeitige Aufgaben
            <b className="ml-auto font-semibold">{data.slots ? `${data.slots.used} von ${data.slots.max} erlaubt` : "nicht gemeldet"}</b>
          </div>
        </Pane>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[1.35fr_1fr]">
        <Pane className="px-4 py-3" aria-label={t("dashboard.token_label", "Token-Aktivität")}>
          <PaneHead title="Token-Verbrauch" action={<TokenResolutionTabs value={shown} onChange={setResolution} />} className="mb-2 flex-wrap" />
          <TokenActivityChart
            buckets={buckets}
            sinceLabel={
              data.dataSince
                ? t("dashboard.token_data_since", "Schraffiert: keine Daten, Aufzeichnung ab {date}", { date: formatDataSince(data.dataSince) })
                : t("dashboard.token_no_records", "Schraffiert: noch keine Daten aufgezeichnet")
            }
          />
        </Pane>
        <Pane className="px-4 py-3" aria-label="Zuletzt passiert">
          <PaneHead title="Zuletzt passiert" action={<TextLink onClick={() => goTo("/app/telemetrie?tab=audit")}>Protokoll</TextLink>} className="mb-1.5" />
          {audit.map((row) => (
            <div key={row.key} className="flex items-center gap-2.5 py-1 text-xs" title={row.entry.action}>
              <span className="w-9 shrink-0 text-[var(--ds-text-muted)]">{row.time}</span>
              {row.level !== "ok" ? <Dot tone={row.level} /> : null}
              <span className="min-w-0 flex-1 truncate">{row.text}</span>
              {row.count > 1 ? <Chip>{row.count} Einträge</Chip> : null}
            </div>
          ))}
          {data.loaded && !audit.length ? <p className="py-2 text-xs text-[var(--ds-text-muted)]">Noch keine Einträge.</p> : null}
          {data.services?.down.length ? (
            <Fold label="Zustand der Dienste" className="mt-1.5 border-t border-[var(--ds-border)] pt-1.5">
              <p className="text-xs">Nicht erreichbar: {data.services.down.join(", ")}</p>
            </Fold>
          ) : null}
        </Pane>
      </div>

      <div
        role="status"
        aria-live="polite"
        className={cn(
          "pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-[10px] bg-[var(--ds-text-primary)] px-5 py-2.5 text-[13px] font-semibold text-[var(--ds-bg-page)] transition-opacity",
          toast ? "opacity-100" : "opacity-0",
        )}
      >
        {toast}
      </div>
    </PageShell>
  );
}

export default DashboardView;
