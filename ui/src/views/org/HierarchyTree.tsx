/**
 * Baum-/Tier-Ansicht der gespeicherten Hierarchie.
 *
 * Reine Lesedarstellung von `OrgHierarchyNode[]` + `OrgHierarchyLink[]`:
 * Knoten werden nach `tier` gruppiert; die Vorgesetzten eines Knotens ergeben
 * sich aus den Links (`to` berichtet an `from`). Positionen (`x`/`y`) werden
 * bewusst nicht gerendert — die Karten-Ansicht ist listenbasiert, nicht
 * canvas-basiert, damit die View ohne Drag-Interaktion auskommt.
 */

import { Network } from "lucide-react";
import { Badge, Card, CardContent, EmptyState } from "@/components/ui";
import type { OrgHierarchyData, OrgHierarchyNode } from "@/lib/api";
import { AgentCard, toAgentCard } from "./AgentCard";
import type { TFn } from "./shared";

/** Entfernt doppelte Links und Selbstverweise — der Server filtert genauso. */
export function sanitizeLinks(
  links: ReadonlyArray<{ from: string; to: string }>,
): Array<{ from: string; to: string }> {
  const seen = new Set<string>();
  const out: Array<{ from: string; to: string }> = [];
  for (const link of links) {
    const from = String(link?.from ?? "").trim();
    const to = String(link?.to ?? "").trim();
    if (!from || !to || from === to) continue;
    const key = `${from}→${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to });
  }
  return out;
}

/** Gruppiert Knoten nach `tier` (1–3), aufsteigend; fehlendes Tier → 3. */
export function groupNodesByTier(
  nodes: ReadonlyArray<OrgHierarchyNode>,
): Array<{ tier: number; nodes: OrgHierarchyNode[] }> {
  const buckets = new Map<number, OrgHierarchyNode[]>();
  for (const node of nodes) {
    const raw = Number(node.tier);
    const tier = Number.isFinite(raw) ? Math.min(3, Math.max(1, Math.round(raw))) : 3;
    const list = buckets.get(tier) ?? [];
    list.push(node);
    buckets.set(tier, list);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tier, list]) => ({
      tier,
      nodes: [...list].sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id)),
    }));
}

/** Vorgesetzte je Knoten-ID aus den Links (`to` berichtet an `from`). */
export function superiorMap(
  links: ReadonlyArray<{ from: string; to: string }>,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    const list = map.get(link.to) ?? [];
    if (!list.includes(link.from)) list.push(link.from);
    map.set(link.to, list);
  }
  return map;
}

const TIER_LABEL_FALLBACKS: Record<number, string> = {
  1: "Tier 1 — Unternehmensführung",
  2: "Tier 2 — Team-Leads",
  3: "Tier 3 — Spezialisten",
};

export interface HierarchyTreeProps {
  t: TFn;
  lang: string;
  hierarchyData: OrgHierarchyData | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function HierarchyTree({
  t,
  lang,
  hierarchyData,
  selectedId,
  onSelect,
}: HierarchyTreeProps) {
  const nodes = hierarchyData?.nodes ?? [];
  const links = sanitizeLinks(hierarchyData?.links ?? []);
  const tiers = groupNodesByTier(nodes);
  const superiors = superiorMap(links);

  const nameById = new Map<string, string>();
  for (const node of nodes) nameById.set(node.id, node.person_name || node.name || node.id);

  if (tiers.length === 0) {
    return (
      <EmptyState
        icon={<Network className="w-4 h-4" />}
        title={t("ui.org.tree_empty", "Hierarchie ist leer")}
        description={t(
          "ui.org.tree_empty_hint",
          "Der Endpunkt /api/operations/org-hierarchy hat keine Knoten geliefert.",
        )}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {tiers.map((group) => (
        <Card key={group.tier}>
          <CardContent className="p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {t(
                  `ui.org.tier_${group.tier}`,
                  TIER_LABEL_FALLBACKS[group.tier] ?? `Tier ${group.tier}`,
                )}
              </p>
              <Badge tone="neutral">{group.nodes.length}</Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {group.nodes.map((node) => {
                const parents = superiors.get(node.id) ?? [];
                return (
                  <div key={node.id} className="flex flex-col gap-1">
                    <AgentCard
                      agent={toAgentCard(
                        {
                          id: node.id,
                          name: node.name,
                          person_name: node.person_name,
                          role: node.role,
                          category: node.category,
                          model: node.model,
                          provider: node.provider,
                          status: node.status,
                          active_tasks: node.active_tasks,
                          tier: node.tier,
                        },
                        { teamColor: node.team_id?.replace("team_", "") ?? undefined },
                      )}
                      t={t}
                      lang={lang}
                      compact
                      selected={selectedId === node.id}
                      onSelect={onSelect}
                    />
                    <p className="px-1 text-[10px] text-[var(--text-muted)] truncate">
                      {parents.length > 0
                        ? t("ui.org.reports_to", "berichtet an {names}", {
                            names: parents.map((id) => nameById.get(id) ?? id).join(", "),
                          })
                        : t(
                            "ui.operations_kanban.apex_level",
                            "Oberste Führungsebene (Kein Vorgesetzter)",
                          )}
                    </p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardContent className="p-3">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              "ui.org.tree_footnote",
              "{nodes} Knoten · {links} Berichtslinien · Canvas {w}×{h}. Der Baum ist eine Lese-Ansicht; gespeichert wird der gelieferte Stand unverändert.",
              {
                nodes: nodes.length,
                links: links.length,
                w: hierarchyData?.canvas_width ?? 0,
                h: hierarchyData?.canvas_height ?? 0,
              },
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
