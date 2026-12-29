/** Karten-Ansicht des Organigramms: Führung oben, darunter jedes Team mit Leitung und Mitgliedern. */

import { Building2 } from "lucide-react";
import { Avatar, Chip, Dot, EmptyState, ListRow, Pane, PaneHead } from "@/components/ui";
import type { OrgChartAgent, OrgChartFullResponse, OrgHierarchyNode } from "@/lib/api";
import { avatarOf, nameOf, roleOf } from "./people";

export interface TeamCardsProps {
  chart: OrgChartFullResponse | null;
  /** Anzeigenamen und Bilder kommen aus der Hierarchie, damit beide Ansichten gleich aussehen. */
  nodes: OrgHierarchyNode[];
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function TeamCards({ chart, nodes, query, selectedId, onSelect }: TeamCardsProps) {
  if (!chart) {
    return (
      <EmptyState
        icon={<Building2 className="w-4 h-4" />}
        title="Keine Teams geladen"
        description="Oben rechts auf Sync klicken, um es noch einmal zu versuchen."
      />
    );
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const person = (agent: OrgChartAgent): OrgChartAgent => ({ ...agent, ...byId.get(agent.id) });
  const needle = query.trim().toLowerCase();
  const visible = (agents: OrgChartAgent[]) =>
    agents.map(person).filter((p) => !needle || `${nameOf(p)} ${roleOf(p)} ${p.id}`.toLowerCase().includes(needle));

  const row = (agent: OrgChartAgent, lead = false) => {
    const paused = agent.status === "paused" || agent.budget_status === "paused_budget";
    return (
      <ListRow
        key={agent.id}
        bordered={false}
        selected={selectedId === agent.id}
        onClick={() => onSelect(agent.id)}
        lead={<Avatar src={avatarOf(agent)} name={nameOf(agent)} size={32} />}
        title={nameOf(agent)}
        sub={roleOf(agent)}
        trail={
          <>
            {lead ? <Chip>Leitung</Chip> : null}
            {agent.active_tasks ? <Chip>{agent.active_tasks} offen</Chip> : null}
            <Dot tone={paused ? "bad" : "ok"} title={paused ? "Gestoppt" : "Bereit"} />
          </>
        }
      />
    );
  };

  const top = visible([chart.tier1_executive.chairman, chart.tier1_executive.orchestrator]);
  const teams = chart.teams.map((team) => {
    const lead = visible([team.lead]);
    return { ...team, lead, members: visible(team.members.filter((m) => m.id !== team.lead.id)) };
  });

  return (
    <div className="min-h-0 gap-3 overflow-y-auto md:columns-2 2xl:columns-3">
      {top.length ? (
        <Pane className="mb-3 break-inside-avoid p-3">
          <PaneHead title="Führung" className="mb-1 px-1.5" />
          {top.map((p) => row(p))}
        </Pane>
      ) : null}
      {teams
        .filter((team) => team.lead.length || team.members.length)
        .map((team) => (
          <Pane key={team.id} className="mb-3 break-inside-avoid p-3">
            <PaneHead title={<span className="block truncate">{team.name || team.id}</span>} hint={`${team.member_count} Personen`} className="mb-1 px-1.5" />
            {team.lead.map((p) => row(p, true))}
            {team.members.map((p) => row(p))}
          </Pane>
        ))}
    </div>
  );
}
