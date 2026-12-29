/**
 * Miniprofil-Detail-Modal für einen Knoten im Organigramm.
 *
 * Zeigt Stammdaten, aktive Tasks und erlaubt direktes Setzen/Entfernen
 * von Vorgesetzten („Berichtet an“) sowie Entfernen von Direktberichten.
 */

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Plus, UserCheck, X } from "lucide-react";
import type { OrgHierarchyNode } from "@/lib/api";
import { availableSuperiors, type OrgHierarchyLink } from "./orgHierarchyLinks";

export interface NodeDetailModalProps {
  detailNode: OrgHierarchyNode;
  nodes: ReadonlyArray<OrgHierarchyNode>;
  links: ReadonlyArray<OrgHierarchyLink>;
  nodeById: ReadonlyMap<string, OrgHierarchyNode>;
  superiors: ReadonlyArray<string>;
  subordinates: ReadonlyArray<string>;
  avatarBroken: boolean;
  initials: string;
  onClose: () => void;
  onOpenNode: (id: string) => void;
  onOpenNewTask: (id: string) => void;
  onAddSuperior?: (superiorId: string, subordinateId: string) => void;
  onRemoveLink?: (from: string, to: string) => void;
}

export function NodeDetailModal({
  detailNode,
  nodes,
  links,
  nodeById,
  superiors,
  subordinates,
  avatarBroken,
  initials,
  onClose,
  onOpenNode,
  onOpenNewTask,
  onAddSuperior,
  onRemoveLink,
}: NodeDetailModalProps) {
  const [selectedSuperiorId, setSelectedSuperiorId] = useState("");

  const superiorCandidates = useMemo(() => {
    return [...availableSuperiors(detailNode.id, nodes, links)].sort((a, b) =>
      (a.person_name || a.name || a.id).localeCompare(b.person_name || b.name || b.id),
    );
  }, [detailNode.id, nodes, links]);

  const handleAssignSuperior = () => {
    if (!selectedSuperiorId || !onAddSuperior) return;
    onAddSuperior(selectedSuperiorId, detailNode.id);
    setSelectedSuperiorId("");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {!avatarBroken ? (
              <img
                src={detailNode.avatar || `/static/avatars/${encodeURIComponent(detailNode.id)}.png`}
                alt={detailNode.person_name || detailNode.name || detailNode.id}
                className="w-14 h-14 rounded-full object-cover border-2 border-[var(--border-subtle)] shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] flex items-center justify-center text-sm font-bold shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                {detailNode.person_name || detailNode.name || detailNode.id}
              </h3>
              <p className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                {detailNode.name || detailNode.role || detailNode.id}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs font-mono font-sans!">
                  ID: {detailNode.id}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs font-mono font-sans!">
                  Tier {detailNode.tier ?? 3}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] text-xs font-mono font-sans!">
                  {detailNode.active_tasks ?? 0} aktive Tasks
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--text-muted)] cursor-pointer"
            title="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs bg-[var(--surface-base)] rounded-xl p-3 border border-[var(--border-subtle)]">
          <div>
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] block">
              Domäne / Kategorie
            </span>
            <span className="font-medium text-[var(--text-primary)]">{detailNode.category || "—"}</span>
          </div>
          <div>
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] block">
              Modell / Provider
            </span>
            <span className="font-mono font-sans! text-xs text-[var(--text-primary)]">
              {detailNode.model || "Standard"} {detailNode.provider ? `(${detailNode.provider})` : ""}
            </span>
          </div>
        </div>

        {/* Berichtslinien */}
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3" /> Berichtet an (Vorgesetzte)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {superiors.length === 0 ? (
                <span className="text-xs text-[var(--text-muted)]">Oberste Führungsebene (Apex)</span>
              ) : (
                superiors.map((pid) => {
                  const pn = nodeById.get(pid);
                  const label = pn?.person_name || pn?.name || pid;
                  return (
                    <span
                      key={pid}
                      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenNode(pid)}
                        className="px-2 py-1 hover:bg-[var(--surface-muted)] text-xs font-medium cursor-pointer"
                        title={`${label} öffnen`}
                      >
                        {label}
                      </button>
                      {onRemoveLink && (
                        <button
                          type="button"
                          onClick={() => onRemoveLink(pid, detailNode.id)}
                          className="px-1.5 py-1 border-l border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[#d42a2b] hover:bg-[var(--surface-muted)] cursor-pointer"
                          title={`Vorgesetzten ${label} entfernen`}
                          aria-label={`Vorgesetzten ${label} entfernen`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  );
                })
              )}
            </div>

            {onAddSuperior && (
              <div className="flex items-center gap-1.5 pt-1">
                <select
                  aria-label="Vorgesetzten auswählen"
                  value={selectedSuperiorId}
                  onChange={(e) => setSelectedSuperiorId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--ds-accent)]"
                >
                  <option value="">Vorgesetzten hinzufügen...</option>
                  {superiorCandidates.map((cand) => {
                    const label = cand.person_name || cand.name || cand.id;
                    const role = cand.name && cand.name !== label ? ` (${cand.name})` : "";
                    return (
                      <option key={cand.id} value={cand.id}>
                        {label}
                        {role}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={handleAssignSuperior}
                  disabled={!selectedSuperiorId}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#d42a2b] hover:bg-[#b82223] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  Setzen
                </button>
              </div>
            )}
          </div>

          <div>
            <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] flex items-center gap-1 mb-1">
              <ArrowDownRight className="w-3 h-3" /> Direktberichte (Unterstellte)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {subordinates.length === 0 ? (
                <span className="text-xs text-[var(--text-muted)]">Keine direkt unterstellten Agenten</span>
              ) : (
                subordinates.map((cid) => {
                  const cn = nodeById.get(cid);
                  const label = cn?.person_name || cn?.name || cid;
                  return (
                    <span
                      key={cid}
                      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenNode(cid)}
                        className="px-2 py-1 hover:bg-[var(--surface-muted)] text-xs font-medium cursor-pointer"
                        title={`${label} öffnen`}
                      >
                        {label}
                      </button>
                      {onRemoveLink && (
                        <button
                          type="button"
                          onClick={() => onRemoveLink(detailNode.id, cid)}
                          className="px-1.5 py-1 border-l border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[#d42a2b] hover:bg-[var(--surface-muted)] cursor-pointer"
                          title={`Direktbericht ${label} entfernen`}
                          aria-label={`Direktbericht ${label} entfernen`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <a
            href="/app/agenten-kader"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-primary)]"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Im Agenten-Kader öffnen
          </a>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] text-xs font-medium cursor-pointer"
            >
              Schließen
            </button>
            <button
              type="button"
              onClick={() => {
                const id = detailNode.id;
                onClose();
                onOpenNewTask(id);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#d42a2b] hover:bg-[#b82223] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Neue Aufgabe
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
