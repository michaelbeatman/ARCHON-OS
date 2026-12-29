/**
 * ProfileScorecardStrip — schmale Scorecards in der Leiste am unteren
 * Rand des Agentenkaders. Gleiche Quelle wie die Personalakte.
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { describeError, isAbort } from "@/views/profiles/errors";
import { parseScorecard, scorecardKpis, type KpiId, type ScorecardData } from "@/views/profiles/scorecard";
import { scorecardApi, type TFn } from "@/views/profiles/shared";

const LIGHT_KPIS: ReadonlySet<KpiId> = new Set<KpiId>(["tasks", "success", "autonomy", "duration", "tokens", "cost"]);
const POLL_MS = 60_000;

export function ProfileScorecardStrip({ profileId, t }: { profileId: string | null; t: TFn }) {
  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setScorecard(null);
    setError(null);
    if (!profileId) return;
    const abort = new AbortController();
    const load = async () => {
      try {
        const res = await apiFetch<{ scorecard?: Record<string, unknown> }>(scorecardApi(profileId), {
          timeoutMs: 30_000,
          signal: abort.signal,
        });
        if (abort.signal.aborted) return;
        setScorecard(parseScorecard(res?.scorecard));
        setError(null);
      } catch (e) {
        if (abort.signal.aborted || isAbort(e)) return;
        setScorecard(null);
        setError(describeError(e).message);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => {
      abort.abort();
      window.clearInterval(timer);
    };
  }, [profileId]);

  if (!profileId) return null;

  if (error) {
    return (
      <p id="agent-scorecard-light" role="alert" className="truncate text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
        {t("view.agent_profiles.sc_error", "Scorecard nicht erreichbar")}: {error}
      </p>
    );
  }

  return (
    <section
      id="agent-scorecard-light"
      aria-label={t("view.agent_profiles.sc_title", "Scorecard")}
      className="grid grid-cols-6 gap-1.5"
    >
      {scorecardKpis(scorecard, t)
        .filter((kpi) => LIGHT_KPIS.has(kpi.id))
        .map((kpi) => (
          <div
            key={kpi.id}
            title={kpi.hint}
            className="min-w-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-1.5 py-0.5 shadow-[var(--ds-shadow-raised)]"
          >
            <p className="truncate text-xs text-[var(--text-muted)]">{kpi.label}</p>
            <p
              className={cn(
                "truncate text-xs",
                kpi.value === undefined ? "text-[var(--text-muted)]" : " font-bold text-[var(--text-primary)]",
              )}
            >
              {kpi.value ?? (scorecard ? t("view.agent_profiles.sc_no_data", "keine Daten") : "…")}
            </p>
          </div>
        ))}
    </section>
  );
}
