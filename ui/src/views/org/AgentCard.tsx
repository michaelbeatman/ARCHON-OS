/**
 * Ein Agenten-Knoten als Karte.
 *
 * Wird von zwei Datenquellen gespeist:
 *  - `GET /org-chart` → `OrgChartAgent` (Team-/Karten-Ansicht)
 *  - `GET /org-hierarchy` → `OrgHierarchyNode` (Baum-/Tier-Ansicht)
 *
 * Beide tragen `id`, `name`, `role`, `model`, `status`, `active_tasks` sowie die
 * Budget-Kurzinfo. Fehlende Felder werden mit „—“ belegt; es gibt keine
 * geratenen Defaults für Modell oder Person.
 */

import { Activity, Crown, Layers, UserRound, Wallet } from "lucide-react";
import { Badge, Card, CardContent } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatInt, formatPct, initials } from "./format";
import {
  agentStatusTone,
  budgetStatusTone,
  teamColorClass,
  utilizationTone,
  type TFn,
} from "./shared";

export interface AgentCardData {
  id: string;
  name?: string;
  person_name?: string;
  role?: string;
  category?: string;
  model?: string;
  provider?: string;
  status?: string;
  active_tasks?: number;
  is_lead?: boolean;
  tier?: number;
  budget_status?: string;
  token_utilization_pct?: number;
  daily_token_budget?: number;
  tokens_used_today?: number;
  teamColor?: string;
  teamName?: string;
}

export interface AgentCardProps {
  agent: AgentCardData;
  t: TFn;
  lang?: string;
  selected?: boolean;
  onSelect?: (id: string) => void;
  className?: string;
  compact?: boolean;
}

/** Überträgt die Felder eines `OrgChartAgent` in die Karten-Form. */
export function toAgentCard(
  agent: AgentCardData,
  extra?: Partial<AgentCardData>,
): AgentCardData {
  return { ...agent, ...extra };
}

export function AgentCard({
  agent,
  t,
  lang,
  selected = false,
  onSelect,
  className,
  compact = false,
}: AgentCardProps) {
  const label = agent.person_name?.trim() || agent.name?.trim() || agent.id;
  const isPaused = agent.status === "paused" || agent.budget_status === "paused_budget";
  const statusLabel = isPaused
    ? t("ui.org.status_paused", "Pausiert")
    : t("ui.org.status_active", "Aktiv");
  const tierLabel =
    agent.tier !== undefined && agent.tier !== null
      ? t("ui.org.field_tier", "Tier {tier}", { tier: agent.tier })
      : undefined;
  const interactive = typeof onSelect === "function";

  const body = (
    <CardContent className={cn("flex flex-col gap-1.5", compact ? "p-2.5" : "p-3")}>
      <div className="flex items-start gap-2 min-w-0">
        <span
          className={cn(
            "shrink-0 inline-flex items-center justify-center rounded-[var(--radius-md)] border font-mono font-bold",
            compact ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-[11px]",
            teamColorClass(agent.teamColor),
          )}
          aria-hidden="true"
        >
          {initials(label)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0">
            {agent.is_lead && (
              <Crown
                className="w-3 h-3 shrink-0 text-[var(--status-warning)]"
                aria-label={t("ui.org.lead_badge", "Team-Lead")}
              />
            )}
            <p
              className={cn(
                "truncate font-semibold text-[var(--text-primary)]",
                compact ? "text-[11px]" : "text-xs",
              )}
              title={agent.name || agent.id}
            >
              {label}
            </p>
          </div>
          <p
            className="truncate text-[10.5px] text-[var(--text-muted)]"
            title={agent.role || agent.category || agent.id}
          >
            {agent.role || agent.category || agent.id}
          </p>
        </div>
        <Badge tone={agentStatusTone(isPaused ? "paused" : "active")}>{statusLabel}</Badge>
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
          {agent.model && (
            <span className="inline-flex items-center gap-1 font-mono" title={agent.provider}>
              <Layers className="w-3 h-3" />
              {agent.model}
            </span>
          )}
          {agent.person_name && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="w-3 h-3" />
              {agent.person_name}
            </span>
          )}
          {agent.teamName && <span className="truncate">{agent.teamName}</span>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral" title={t("ui.org.field_active_tasks", "Offene Aufgaben")}>
          <Activity className="w-2.5 h-2.5" />
          {t("ui.org.field_active_tasks", "Offene Aufgaben")}: {formatInt(agent.active_tasks, lang)}
        </Badge>
        {tierLabel && <Badge tone="info">{tierLabel}</Badge>}
        {agent.budget_status && (
          <Badge tone={budgetStatusTone(agent.budget_status)}>
            <Wallet className="w-2.5 h-2.5" />
            {formatPct(agent.token_utilization_pct, lang)}
          </Badge>
        )}
        {typeof agent.token_utilization_pct === "number" &&
          agent.budget_status !== "paused_budget" &&
          utilizationTone(agent.token_utilization_pct) !== "neutral" && (
            <Badge tone={utilizationTone(agent.token_utilization_pct)}>
              {t("ui.org.field_budget_usage", "Budget")}
            </Badge>
          )}
      </div>
    </CardContent>
  );

  const shellClass = cn(
    "bg-[var(--surface-card)] transition-colors",
    selected
      ? "border-[var(--accent-primary)] shadow-[var(--shadow-sm)]"
      : "hover:border-[var(--border-strong)]",
    className,
  );

  if (!interactive) {
    return <Card className={shellClass}>{body}</Card>;
  }

  return (
    <Card className={cn(shellClass, "cursor-pointer")}>
      <button
        type="button"
        onClick={() => onSelect?.(agent.id)}
        aria-pressed={selected}
        className="w-full text-left rounded-[var(--radius-lg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ring-offset)] cursor-pointer"
      >
        {body}
      </button>
    </Card>
  );
}

export interface TeamCardHeaderProps {
  name: string;
  color?: string;
  memberCount: number;
  t: TFn;
  leadName?: string;
}

/** Kopfzeile einer Team-Karte (Name, Farbe, Mitgliederzahl). */
export function TeamCardHeader({ name, color, memberCount, t, leadName }: TeamCardHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={cn(
            "shrink-0 w-2 h-2 rounded-[var(--radius-full)] border",
            teamColorClass(color),
          )}
          aria-hidden="true"
        />
        <p className="truncate text-xs font-semibold text-[var(--text-primary)]" title={name}>
          {name}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {leadName && (
          <Badge tone="neutral" title={t("ui.org.lead_badge", "Team-Lead")}>
            <Crown className="w-2.5 h-2.5" />
            {leadName}
          </Badge>
        )}
        <Badge tone="accent">
          {t("ui.org.member_count", "{count} Mitglieder", { count: memberCount })}
        </Badge>
      </div>
    </div>
  );
}
