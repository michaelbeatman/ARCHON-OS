/* Tab 1 — template list.
 *
 * Read-only rendering plus the four per-row actions. Everything destructive or
 * long-running is delegated upwards: the shell owns the confirmation dialog and
 * the run dialog so a cancelled dialog cannot leak into another row.
 */

import { useMemo, useState } from "react";
import { Layers, Play, Search, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { Banner, ErrorBanner, IdChip, Panel } from "./WorkflowsKit";
import type { WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";

export interface TemplateListPanelProps {
  templates: WorkflowTemplate[];
  categories: string[];
  isLoading: boolean;
  error: WfError | null;
  onReload: () => void;
  onRun: (tpl: WorkflowTemplate) => void;
  onDelete: (tpl: WorkflowTemplate) => void;
  onImport: () => void;
  onEdit: (tpl: WorkflowTemplate) => void;
}

/** Node types the backend accepts, for the compact summary badge. */
function nodeSummary(tpl: WorkflowTemplate): string {
  const nodes = tpl.nodes ?? [];
  if (nodes.length === 0) return "keine Knoten";
  const kinds = new Set<string>();
  for (const node of nodes) {
    const kind = (node.type ?? "agent").toString();
    kinds.add(kind);
  }
  return `${nodes.length} Knoten · ${[...kinds].sort().join(", ")}`;
}

export function TemplateListPanel({
  templates,
  categories,
  isLoading,
  error,
  onReload,
  onRun,
  onDelete,
  onImport,
  onEdit,
}: TemplateListPanelProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (category !== "all" && (tpl.category ?? "") !== category) return false;
      if (!needle) return true;
      const haystack = `${tpl.title ?? ""} ${tpl.id} ${tpl.description ?? ""} ${tpl.category ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [category, search, templates]);

  return (
    <Panel
      title="Vorlagen"
      description="Eingebaute und eigene Ablaufpläne. Ein Start legt Kanban-Tasks an und übergibt den DAG an die Engine — die Antwort enthält nur die Einplanung, nicht das Ergebnis."
      actions={
        <>
          <Button variant="secondary" size="sm" onClick={onImport}>
            <Sparkles className="w-3.5 h-3.5" />
            n8n importieren
          </Button>
          <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
            Neu laden
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Vorlage suchen (Titel, ID, Beschreibung)…"
          leadingIcon={<Search className="w-3.5 h-3.5" />}
          className="max-w-xs"
          aria-label="Vorlage suchen"
        />
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Kategorie filtern"
        >
          <option value="all">Alle Kategorien</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </Select>
        <span className="ml-auto text-xs font-mono font-sans! text-[var(--text-muted)]">
          {filtered.length} / {templates.length}
        </span>
      </div>

      {isLoading && templates.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {!isLoading && templates.length === 0 && !error && (
        <EmptyState
          icon={<Layers className="w-5 h-5" />}
          title="Keine Vorlagen vorhanden"
          description="Der Store ist leer. Importiere einen n8n-Export oder lege eine eigene Vorlage an."
          action={
            <Button variant="primary" size="sm" onClick={onImport}>
              <Sparkles className="w-3.5 h-3.5" />
              n8n importieren
            </Button>
          }
        />
      )}

      {!isLoading && templates.length > 0 && filtered.length === 0 && (
        <Banner
          tone="info"
          title="Kein Treffer"
          message="Der aktuelle Filter blendet alle Vorlagen aus."
        />
      )}

      <ul className="space-y-2">
        {filtered.map((tpl) => {
          const builtin = tpl.builtin === true;
          const inputs = tpl.inputs ?? [];
          return (
            <li
              key={tpl.id}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[12.5px] font-semibold leading-tight text-[var(--text-primary)]">
                      {tpl.title || tpl.id}
                    </h3>
                    {builtin ? (
                      <Badge tone="neutral">eingebaut</Badge>
                    ) : (
                      <Badge tone="accent">eigene</Badge>
                    )}
                    {tpl.category && <Badge tone="info">{tpl.category}</Badge>}
                  </div>
                  {tpl.description && (
                    <p className="mt-1 line-clamp-2 text-xs leading-snug text-[var(--text-secondary)]">
                      {tpl.description}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <IdChip value={tpl.id} />
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                      {nodeSummary(tpl)}
                    </span>
                    {inputs.length > 0 && (
                      <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                        {inputs.length} {inputs.length === 1 ? "Eingabe" : "Eingaben"}
                      </span>
                    )}
                  </div>
                  {tpl.schedule_hint && (
                    <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
                      Zeitplan-Hinweis: {tpl.schedule_hint}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => onEdit(tpl)}>
                    Details
                  </Button>
                  <Button variant="primary" size="sm" onClick={() => onRun(tpl)}>
                    <Play className="w-3.5 h-3.5" />
                    Starten
                  </Button>
                  <Button
                    variant="danger"
                    size="icon"
                    onClick={() => onDelete(tpl)}
                    disabled={builtin}
                    title={
                      builtin
                        ? "Eingebaute Vorlagen lassen sich nicht löschen"
                        : `Vorlage „${tpl.title || tpl.id}“ löschen`
                    }
                    aria-label={`Vorlage ${tpl.title || tpl.id} löschen`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
