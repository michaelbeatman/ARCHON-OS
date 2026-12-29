/** Ablauf-Editor: links Bausteine, in der Mitte die Zeichenfläche, rechts die Einstellungen. */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarClock, Copy, FolderOpen, LayoutGrid, MoreHorizontal, Play, Plus, Save, Trash2, Upload } from "lucide-react";
import { ActionMenu, Button, ConfirmDialog, Hint } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { getChatProfiles, type ChatProfile } from "@/views/chatProfiles";
import { BlockList } from "./BlockList";
import { BlockMarket } from "./BlockMarket";
import { COMMON_BLOCKS, type Block } from "./blocks";
import { WF_NODE_PLUGINS_API } from "./endpoints";
import type { WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";
import { FlowCanvas, type Selection } from "./FlowCanvas";
import { arrange, emptyFlow, flowFromTemplate, flowToMermaid, flowToPayload, freeSpot, loadDraft, nextId, saveDraft, type Flow } from "./flowModel";
import { OpenFlowModal } from "./OpenFlowModal";
import { StationPane } from "./StationPane";

const START_INPUT = { key: "topic", label: "Thema", default: "" };

export interface FlowEditorProps {
  head: ReactNode;
  templates: ReadonlyArray<WorkflowTemplate>;
  aliases: Readonly<Record<string, string>>;
  /** Von außen geöffnete Vorlage; `null` darin heißt: leerer Ablauf. */
  request: { template: WorkflowTemplate | null } | null;
  scheduleCount: number;
  saving: boolean;
  saveError: WfError | null;
  onSave: (payload: Record<string, unknown>) => Promise<WorkflowTemplate | null>;
  onStart: (template: WorkflowTemplate) => void;
  onPlan: (template: WorkflowTemplate) => void;
  onDelete: (template: WorkflowTemplate) => void;
  onImport: () => void;
  onOpenSchedules: () => void;
}

function usePeople(): ChatProfile[] {
  const [people, setPeople] = useState<ChatProfile[]>([]);
  useEffect(() => {
    let alive = true;
    void getChatProfiles().then((list) => alive && setPeople(list));
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => [...people].sort((a, b) => (a.person_name || a.name || a.id).localeCompare(b.person_name || b.name || b.id, "de")), [people]);
}

export function FlowEditor({ head, templates, aliases, request, scheduleCount, saving, saveError, onSave, onStart, onPlan, onDelete, onImport, onOpenSchedules }: FlowEditorProps) {
  const [flow, setFlow] = useState<Flow>(() => loadDraft() ?? emptyFlow());
  const [fitKey, setFitKey] = useState(flow.id);
  const [selection, setSelection] = useState<Selection>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [dialog, setDialog] = useState<"open" | "market" | null>(null);
  const [notice, setNotice] = useState("");
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const people = usePeople();

  const loadBlocks = useCallback(() => {
    apiFetch<{ plugins?: Block[] }>(WF_NODE_PLUGINS_API)
      .then((res) => setBlocks(res.plugins ?? []))
      .catch(() => setNotice("Weitere Bausteine konnten nicht geladen werden."));
  }, []);
  useEffect(loadBlocks, [loadBlocks]);
  useEffect(() => saveDraft(flow), [flow]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const byId = useMemo(() => {
    const map = new Map(people.map((p) => [p.id, p]));
    for (const [alias, id] of Object.entries(aliases)) {
      const person = map.get(id);
      if (person && !map.has(alias)) map.set(alias, person);
    }
    return map;
  }, [people, aliases]);

  const change = useCallback((patch: Partial<Flow>) => setFlow((prev) => ({ ...prev, ...patch, dirty: true })), []);
  const show = useCallback((next: Flow) => {
    setFlow(next);
    setFitKey(`${next.id}-${Date.now()}`);
    setSelection(null);
    setNotice("");
  }, []);
  const startNew = useCallback(() => show(emptyFlow()), [show]);

  // Nichts Ungespeichertes ohne Rückfrage ersetzen.
  const dirty = useRef(false);
  dirty.current = flow.dirty && flow.nodes.length > 0;
  const guarded = useCallback((run: () => void) => {
    if (dirty.current) setDiscard(() => run);
    else run();
  }, []);

  useEffect(() => {
    if (!request) return;
    const { template } = request;
    guarded(() => (template ? show(flowFromTemplate(template)) : startNew()));
  }, [request, guarded, show, startNew]);

  const addBlock = (label: string, x?: number, y?: number) => {
    const common = COMMON_BLOCKS.find((b) => b.label === label);
    const plugin = blocks.find((b) => (b.label ?? b.plugin_id) === label);
    const type = common?.type ?? plugin?.plugin_id;
    if (!type) return;
    const id = nextId(flow.nodes, type);
    const above = selection && "node" in selection ? flow.nodes.find((n) => n.id === selection.node) : null;
    const spot = x === undefined || y === undefined ? freeSpot(flow.nodes, above) : { x, y };
    const params = Object.fromEntries((plugin?.params_schema ?? []).flatMap((f) => (f.default === undefined || f.default === null ? [] : [[String(f.key ?? f.name), f.default]])));
    const data = {
      id,
      title: label,
      type,
      agent_id: "default",
      prompt: "",
      tool_preset: "minimal",
      ...(plugin ? { plugin_params: params } : {}),
      ...common?.preset,
    };
    // Angeklickte Bausteine hängen sich an die gewählte Station, gezogene bleiben frei.
    const link = x === undefined && above ? [{ from: above.id, to: id, condition: "on_success" }] : [];
    change({ nodes: [...flow.nodes, { id, ...spot, data }], edges: [...flow.edges, ...link] });
    setSelection({ node: id });
  };

  const save = async (): Promise<WorkflowTemplate | null> => {
    const payload = flowToPayload(flow);
    if (!flow.base?.inputs) payload.inputs = [START_INPUT];
    const saved = await onSave(payload);
    if (!saved) return null;
    // Während des Speicherns kann weitergearbeitet werden; nur die Herkunft wird erneuert.
    setFlow((prev) => ({ ...prev, id: saved.id, base: saved, dirty: prev !== flow }));
    setNotice(flow.base?.builtin ? "Als deine Fassung gespeichert. Das Original holst du unter „Vorlagen“ zurück." : "Gespeichert.");
    return saved;
  };

  const ready = async (): Promise<WorkflowTemplate | null> => (flow.dirty || !flow.base ? save() : flow.base);
  const copyMermaid = () => {
    navigator.clipboard.writeText(flowToMermaid(flow)).then(
      () => setNotice("Als Mermaid-Diagramm kopiert."),
      () => setNotice("Kopieren hat der Browser nicht erlaubt."),
    );
  };

  const empty = flow.nodes.length === 0;
  const own = flow.base && flow.base.builtin !== true ? flow.base : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => guarded(startNew)}>
            <Plus className="h-4 w-4" />
            Neu
          </Button>
          <Button variant="secondary" onClick={() => setDialog("open")}>
            <FolderOpen className="h-4 w-4" />
            Öffnen
          </Button>
          <Button
            variant="secondary"
            disabled={empty}
            title="Von oben nach unten anordnen"
            onClick={() => {
              change({ nodes: arrange(flow.nodes, flow.edges) });
              setFitKey(`${flow.id}-${Date.now()}`);
            }}
          >
            <LayoutGrid className="h-4 w-4" />
            Ordnen
          </Button>
          <ActionMenu
            trigger={
              <Button variant="secondary" aria-label="Mehr">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            }
            items={[
              { label: "Zeitplan anlegen", icon: <CalendarClock className="h-4 w-4" />, disabled: empty || saving, onClick: () => void ready().then((tpl) => tpl && onPlan(tpl)) },
              { label: "Als Mermaid kopieren", icon: <Copy className="h-4 w-4" />, disabled: empty, onClick: copyMermaid },
              { label: "Importieren", icon: <Upload className="h-4 w-4" />, onClick: onImport },
              { label: "", divider: true },
              {
                label: own?.overrides_builtin ? "Original wiederherstellen" : "Ablauf löschen",
                icon: <Trash2 className="h-4 w-4" />,
                danger: true,
                disabled: !own,
                onClick: () => own && onDelete(own),
              },
            ]}
          />
          <Button variant="secondary" disabled={empty || saving} onClick={() => void save()}>
            <Save className="h-4 w-4" />
            {saving ? "Speichere …" : "Speichern"}
          </Button>
          <Button variant="primary" disabled={empty || saving} onClick={() => void ready().then((tpl) => tpl && onStart(tpl))}>
            <Play className="h-4 w-4" />
            Starten
          </Button>
        </span>
      </div>
      {saveError ? <Hint tone="bad">{saveError.message}</Hint> : notice ? <Hint>{notice}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[230px_minmax(0,1fr)_330px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <BlockList blocks={blocks} onAdd={addBlock} onOpenMarket={() => setDialog("market")} />
        <FlowCanvas flow={flow} selection={selection} people={byId} blocks={blocks} fitKey={fitKey} onSelect={setSelection} onChange={change} onDropBlock={addBlock} />
        <StationPane
          flow={flow}
          selection={selection}
          people={people}
          aliases={aliases}
          blocks={blocks}
          scheduleCount={scheduleCount}
          onChange={change}
          onSelect={setSelection}
          onOpenSchedules={onOpenSchedules}
        />
      </div>

      {dialog === "open" ? (
        <OpenFlowModal
          templates={templates}
          activeId={flow.id}
          onClose={() => setDialog(null)}
          onOpen={(tpl) => {
            setDialog(null);
            guarded(() => show(flowFromTemplate(tpl)));
          }}
        />
      ) : null}
      {dialog === "market" ? <BlockMarket onClose={() => setDialog(null)} onChanged={loadBlocks} /> : null}
      <ConfirmDialog
        open={discard !== null}
        title="Änderungen verwerfen?"
        description={`„${flow.title}“ hat Änderungen, die noch nicht gespeichert sind.`}
        confirmLabel="Verwerfen"
        tone="danger"
        onClose={() => setDiscard(null)}
        onConfirm={() => {
          discard?.();
          setDiscard(null);
        }}
      />
    </div>
  );
}
