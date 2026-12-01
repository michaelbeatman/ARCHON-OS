/**
 * Team-Karten-Ansicht auf Basis von `GET /api/operations/org-chart`.
 *
 * Zeigt Tier 1 (Chairman + Orchestrator) als eigene Karte und darunter jedes
 * Team mit Lead und Mitgliedern. Status, Modell und Person stammen 1:1 aus
 * `_enrich()` im Router; fehlende Werte werden nicht erfunden.
 */

import { Building2 } from "lucide-react";
import { Badge, Card, CardContent, EmptyState } from "@/components/ui";
import type { OrgChartFullResponse } from "@/lib/api";
import { AgentCard, TeamCardHeader, toAgentCard } from "./AgentCard";
import type { TFn } from "./shared";

export interface TeamCardsProps {
  t: TFn;
  lang: string;
  chart: OrgChartFullResponse | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function TeamCards({ t, lang, chart, selectedId, onSelect }: TeamCardsProps) {
  const teams = chart?.teams ?? [];
  const tier1 = chart?.tier1_executive;

  if (!chart) {
    return (
      <EmptyState
        icon={<Building2 className="w-4 h-4" />}
        title={t("ui.org.teams_empty", "Keine Teams geliefert")}
        description={t(
          "ui.org.teams_empty_hint",
          "Der Endpunkt /api/operations/org-chart hat keine Team-Struktur zurückgegeben.",
        )}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {tier1 && (
        <Card>
          <CardContent className="p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {t(
                  "ui.operations_kanban.tier1_board",
                  "Tier 1: Executive Board & Architektur-Apex",
                )}
              </p>
              <Badge tone="accent">
                {t("ui.org.total_agents", "{count} Agenten", { count: chart.total_agents })}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{tier1.title}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <AgentCard
                agent={toAgentCard(tier1.chairman, { tier: 1, teamColor: "indigo" })}
                t={t}
                lang={lang}
                selected={selectedId === tier1.chairman.id}
                onSelect={onSelect}
              />
              <AgentCard
                agent={toAgentCard(tier1.orchestrator, { tier: 2, teamColor: "blue" })}
                t={t}
                lang={lang}
                selected={selectedId === tier1.orchestrator.id}
                onSelect={onSelect}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {teams.length === 0 ? (
        <EmptyState
          icon={<Building2 className="w-4 h-4" />}
          title={t("ui.org.teams_none", "Keine Fachteams vorhanden")}
          description={t(
            "ui.org.teams_none_hint",
            "Die Team-Definition (TEAMS_DEFINITION) hat keine Teams geliefert, die Mitglieder im Profil-File haben.",
          )}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {teams.map((team) => (
            <Card key={team.id}>
              <CardContent className="p-3 flex flex-col gap-2">
                <TeamCardHeader
                  name={team.name || team.id}
                  color={team.color}
                  memberCount={team.member_count}
                  t={t}
                  leadName={team.lead?.person_name || team.lead?.name || team.lead?.id}
                />
                <AgentCard
                  agent={toAgentCard(team.lead, {
                    tier: 2,
                    is_lead: true,
                    teamColor: team.color,
                    teamName: team.name,
                  })}
                  t={t}
                  lang={lang}
                  compact
                  selected={selectedId === team.lead.id}
                  onSelect={onSelect}
                />
                {team.members.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                    {team.members.map((member) => (
                      <AgentCard
                        key={member.id}
                        agent={toAgentCard(member, {
                          tier: 3,
                          teamColor: team.color,
                          teamName: team.name,
                        })}
                        t={t}
                        lang={lang}
                        compact
                        selected={selectedId === member.id}
                        onSelect={onSelect}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
