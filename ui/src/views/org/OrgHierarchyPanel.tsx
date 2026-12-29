/**
 * Reiter „Organigramm“: Baum oder Karten links, die gewählte Person rechts.
 *
 * Änderungen bleiben ein Entwurf, bis „Speichern“ gedrückt wird. „Rückgängig“
 * nimmt sie Schritt für Schritt zurück.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FolderOpen, RotateCcw, Save, Search, Undo2 } from "lucide-react";
import { ActionMenu, Button, ConfirmDialog, Input, Skeleton, Tabs } from "@/components/ui";
import type {
  OrgChartFullResponse,
  OrgHierarchyData,
  OrgHierarchyLink,
  OrgHierarchyNode,
  OrgHierarchySavePayload,
  RoleBudgetEntry,
} from "@/lib/api";
import { Banner, ErrorBanner } from "./Feedback";
import { HierarchyTree, matchesPerson } from "./HierarchyTree";
import { addHierarchyLink, removeHierarchyLink, sanitizeLinks } from "./orgHierarchyLinks";
import {
  alignToGrid,
  ensurePositions,
  savedHierarchies,
  separateOverlaps,
  storeHierarchies,
  withPositions,
  type SavedHierarchy,
} from "./orgLayout";
import { PersonPane } from "./PersonPane";
import { SavedHierarchies } from "./SavedHierarchies";
import { TeamCards } from "./TeamCards";
import type { OrgError } from "./errors";
import type { TFn } from "./shared";

type Mode = "tree" | "teams";
type Draft = { nodes: OrgHierarchyNode[]; links: OrgHierarchyLink[] };

const UNDO_LIMIT = 50;
const EMPTY: Draft = { nodes: [], links: [] };

function draftFrom(data: OrgHierarchyData | null): Draft {
  if (!data) return EMPTY;
  const links = sanitizeLinks(data.links);
  return { nodes: separateOverlaps(ensurePositions(data.nodes), links), links };
}

export interface OrgHierarchyPanelProps {
  t: TFn;
  lang: string;
  /** Umschalter Organigramm/Budgets, sitzt in derselben Zeile wie die Knöpfe. */
  head: React.ReactNode;
  chart: OrgChartFullResponse | null;
  hierarchyData: OrgHierarchyData | null;
  hierarchyCustom: boolean;
  budgets: RoleBudgetEntry[];
  loading: boolean;
  chartError?: OrgError;
  hierarchyError?: OrgError;
  saving: boolean;
  onSave: (payload: Pick<OrgHierarchySavePayload, "nodes" | "links">) => Promise<boolean>;
  onReset: () => Promise<OrgHierarchyData | null>;
}

export function OrgHierarchyPanel(props: OrgHierarchyPanelProps) {
  const { t, lang, head, chart, hierarchyData, hierarchyCustom, budgets, loading, saving, onSave, onReset } = props;
  const [mode, setMode] = useState<Mode>("tree");
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [past, setPast] = useState<Draft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [reveal, setReveal] = useState(0);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedHierarchy[]>(savedHierarchies);
  const [managing, setManaging] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [loadedName, setLoadedName] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = past.length > 0;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Ein Sync im Hintergrund darf eine angefangene Änderung nicht verwerfen.
  useEffect(() => {
    if (!hierarchyData || dirtyRef.current) return;
    const next = draftFrom(hierarchyData);
    setDraft(next);
    setSelectedId((cur) => cur ?? next.nodes[0]?.id ?? null);
  }, [hierarchyData]);

  const { nodes, links } = draft;
  const remember = useCallback(() => setPast((list) => [...list.slice(1 - UNDO_LIMIT), draft]), [draft]);
  const change = (next: Partial<Draft>) => {
    remember();
    setDraft((cur) => ({ ...cur, ...next }));
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setDraft(last);
    setPast((list) => list.slice(0, -1));
  };
  const select = (id: string) => {
    setSelectedId(id);
    setReveal((n) => n + 1);
  };

  const save = async () => {
    const ok = await onSave({ nodes, links: sanitizeLinks(links) });
    if (ok) setPast([]);
    setNotice(
      ok
        ? { tone: "success", text: "Organigramm gespeichert." }
        : { tone: "danger", text: "Das Organigramm konnte nicht gespeichert werden." },
    );
  };

  const reset = async () => {
    const next = await onReset();
    setResetting(false);
    if (!next) {
      setNotice({ tone: "danger", text: "Zurücksetzen hat nicht geklappt." });
      return;
    }
    setDraft(draftFrom(next));
    setPast([]);
    setLoadedName("");
    setNotice({ tone: "success", text: "Die sechs Standard-Teams sind wieder da." });
  };

  const load = (entry: SavedHierarchy) => {
    const known = new Set(nodes.map((n) => n.id));
    const nextLinks = sanitizeLinks(entry.data.links ?? []).filter((l) => known.has(l.from) && known.has(l.to));
    change({ nodes: separateOverlaps(withPositions(nodes, entry.data.nodes), nextLinks), links: nextLinks });
    setLoadedName(entry.name);
    setManaging(false);
  };
  const keep = (list: SavedHierarchy[]) => {
    storeHierarchies(list);
    setSaved(list);
  };
  const store = (name: string) => {
    keep([{ name, saved_at: new Date().toISOString(), data: { nodes, links } }, ...saved.filter((s) => s.name !== name)]);
    setLoadedName(name);
  };

  const paused = useMemo(
    () => new Set(budgets.filter((b) => b.budget_status === "paused_budget").map((b) => b.agent_id)),
    [budgets],
  );
  const findFirst = () => {
    const hit = nodes.find((n) => matchesPerson(n, query));
    if (hit) select(hit.id);
  };

  const person = nodes.find((n) => n.id === selectedId) ?? null;
  const title = loadedName || (hierarchyCustom ? "Meine Hierarchie" : "Standard-Teams");

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <span className="w-[170px]">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && findFirst()}
              placeholder="Person finden"
              aria-label="Person finden"
              leadingIcon={<Search className="h-3.5 w-3.5" />}
            />
          </span>
          <Tabs
            aria-label="Darstellung"
            items={[
              { id: "tree" as const, label: "Baum" },
              { id: "teams" as const, label: "Karten" },
            ]}
            value={mode}
            onChange={setMode}
          />
          <ActionMenu
            trigger={
              <Button variant="secondary">
                <span className="max-w-[150px] truncate">{title}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Button>
            }
            items={[
              ...saved.map((entry) => ({ label: entry.name, onClick: () => load(entry) })),
              ...(saved.length ? [{ label: "", divider: true }] : []),
              { label: "Eigene Hierarchien …", icon: <FolderOpen className="h-3.5 w-3.5" />, onClick: () => setManaging(true) },
              { label: "Auf 6 Standard-Teams zurücksetzen", icon: <RotateCcw className="h-3.5 w-3.5" />, onClick: () => setResetting(true) },
            ]}
          />
          <Button variant="secondary" disabled={!dirty} onClick={undo}>
            <Undo2 className="h-4 w-4" />
            Rückgängig
          </Button>
          <Button variant="primary" disabled={!dirty || saving} onClick={() => void save()}>
            <Save className="h-4 w-4" />
            Speichern
          </Button>
        </span>
      </div>

      {notice ? <Banner tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} dismissLabel="Schließen" /> : null}
      <ErrorBanner error={props.chartError} t={t} />
      <ErrorBanner error={props.hierarchyError} t={t} />

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_264px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        {loading && !hierarchyData ? (
          <Skeleton className="h-full min-h-[420px] rounded-[12px]" />
        ) : mode === "teams" ? (
          <TeamCards chart={chart} nodes={nodes} query={query} selectedId={selectedId} onSelect={setSelectedId} />
        ) : (
          <HierarchyTree
            nodes={nodes}
            links={links}
            selectedId={selectedId}
            query={query}
            revealTick={reveal}
            pausedIds={paused}
            linkFrom={linkFrom}
            onLinkFromDone={() => setLinkFrom(null)}
            onSelect={setSelectedId}
            onBeforeChange={remember}
            onNodesChange={(next) => setDraft((cur) => ({ ...cur, nodes: next }))}
            onLinksChange={(next) => setDraft((cur) => ({ ...cur, links: next }))}
            onArrange={() => change({ nodes: alignToGrid(nodes, links) })}
          />
        )}
        <PersonPane
          key={selectedId ?? ""}
          person={person}
          nodes={nodes}
          links={links}
          budget={budgets.find((b) => b.agent_id === selectedId)}
          lang={lang}
          onSelect={select}
          onAddLink={(from, to) => change({ links: addHierarchyLink(links, from, to).links })}
          onRemoveLink={(from, to) => change({ links: removeHierarchyLink(links, from, to) })}
          onDrawLink={mode === "tree" ? setLinkFrom : undefined}
        />
      </div>

      {managing ? (
        <SavedHierarchies
          saved={saved}
          onClose={() => setManaging(false)}
          onStore={store}
          onLoad={load}
          onRemove={(name) => keep(saved.filter((s) => s.name !== name))}
        />
      ) : null}
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        onConfirm={reset}
        title="Auf die 6 Standard-Teams zurücksetzen?"
        description="Deine jetzige Anordnung und alle Verbindungen gehen verloren. Sichere sie vorher unter „Eigene Hierarchien“, wenn du sie behalten willst."
        confirmLabel="Zurücksetzen"
        tone="danger"
      />
    </div>
  );
}
