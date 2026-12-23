/**
 * ProfileActivityPanel — Aktivitäts-Log in der Übersicht (Paket 5a).
 *
 * Rendert `GET /api/v1/agent/{id}/activity` ehrlich: `placeholder:true` /
 * `live:false` wird als Standby-Fake des Backends sichtbar etikettiert
 * (Spec §3.7), niemals als „Live-Log" verkauft.
 */
import { Activity } from "lucide-react";
import { Badge } from "@/components/ui";
import { useAgentActivity } from "@/views/profiles/useAgentActivity";
import type { TFn } from "@/views/profiles/shared";

export function ProfileActivityPanel({ profileId, t }: { profileId: string | null; t: TFn }) {
  const { data, loading, error } = useAgentActivity(profileId);

  return (
    <section id="agent-activity-log" className="flex min-h-0 flex-1 flex-col lg:max-h-[28rem] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)]" aria-label={t("view.agent_profiles.activity_title", "Aktivität")}>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <Activity className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden />
        <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          {t("view.agent_profiles.activity_title", "Aktivität")}
        </span>
        {data?.live && !data.placeholder && <Badge tone="success">Live</Badge>}
        {data?.placeholder && (
          <Badge tone="warning">{t("view.agent_profiles.activity_placeholder", "Standby (Platzhalter)")}</Badge>
        )}
        {data?.logSource && <span className="truncate font-mono text-[9.5px] text-[var(--text-muted)]">{data.logSource}</span>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {error ? (
          <p className="font-mono text-[10.5px] text-rose-600 dark:text-rose-400" role="alert">
            {error.message}
          </p>
        ) : loading && !data ? (
          <p className="font-mono text-[10.5px] text-[var(--text-muted)]">…</p>
        ) : data && !data.placeholder && data.logs.length > 0 ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-[var(--text-secondary)] select-text">
            {data.logs.join("\n")}
          </pre>
        ) : data && data.recentTurns.length > 0 ? (
          <ul className="space-y-1">
            {data.recentTurns.slice(0, 8).map((turn, i) => (
              <li key={i} className="truncate font-mono text-[10px] text-[var(--text-secondary)]" title={turn}>
                {turn}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[10.5px] text-[var(--text-muted)]">
            {data?.placeholder
              ? t("view.agent_profiles.activity_placeholder_hint", "Backend liefert aktuell nur einen Standby-Platzhalter — kein Live-Log.")
              : t("view.agent_profiles.activity_empty", "Keine Aktivitätszeilen für dieses Profil.")}
          </p>
        )}
      </div>
    </section>
  );
}
