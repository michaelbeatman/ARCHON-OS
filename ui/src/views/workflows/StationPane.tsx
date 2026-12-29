/** Rechte Spalte des Editors: Einstellungen der gewählten Station, der Verbindung oder des ganzen Ablaufs. */

import { useState } from "react";
import { CalendarClock, Plus, Trash2, X } from "lucide-react";
import { Avatar, Button, Fold, IconTile, Input, Pane, ProviderModelPicker } from "@/components/ui";
import type { ChatProfile } from "@/views/chatProfiles";
import { FIELD_CLASS, TaskField, TaskSelect, TaskSwitch } from "@/views/operations/NewTaskParts";
import { blockName, iconOf, type Block, type PluginField } from "./blocks";
import type { TemplateInput, TemplateNode, WorkflowTemplate } from "./contracts";
import type { Flow, FlowEdge, FlowNode } from "./flowModel";
import type { Selection } from "./FlowCanvas";

const TOOL_PRESETS = [
  { id: "minimal", label: "Nur lesen und denken" },
  { id: "research", label: "Netz und Wissensbasis" },
  { id: "coding", label: "Dateien und Terminal" },
  { id: "media", label: "Bild, Ton und Video" },
  { id: "full", label: "Alles, mit deiner Freigabe" },
];

const CONDITIONS = [
  { id: "on_success", label: "Nur wenn es geklappt hat" },
  { id: "always", label: "Immer, auch nach einem Fehler" },
  { id: "on_failure", label: "Nur nach einem Fehler" },
];

const TEXTAREA = `${FIELD_CLASS} h-auto! resize-y py-2.5! leading-snug`;

const nameOf = (person: ChatProfile) => person.person_name || person.name || person.id;
const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

function PersonSelect({ id, value, people, empty, onChange }: { id: string; value: string; people: ReadonlyArray<ChatProfile>; empty?: string; onChange: (id: string) => void }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD_CLASS} cursor-pointer`}>
      {empty ? <option value="">{empty}</option> : null}
      {value && !people.some((p) => p.id === value) ? <option value={value}>{value}</option> : null}
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {nameOf(p)}
        </option>
      ))}
    </select>
  );
}

/** Mehrere Personen, die gleichzeitig an derselben Aufgabe arbeiten. */
function BranchPicker({ data, people, onPatch }: { data: TemplateNode; people: ReadonlyArray<ChatProfile>; onPatch: (patch: Partial<TemplateNode>) => void }) {
  const branches = listOf(data.branches);
  const set = (next: string[]) => onPatch({ branches: next, quorum_min: undefined });
  return (
    <>
      <TaskField label="Wer arbeitet gleichzeitig?" htmlFor="wf-branch-add" hint="Alle bekommen dieselbe Aufgabe. Die nächste Station sieht jede Antwort.">
        <div className="space-y-1.5">
          {branches.map((id) => {
            const person = people.find((p) => p.id === id);
            return (
              <span key={id} className="flex items-center gap-2 rounded-[9px] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 text-[13px]">
                <Avatar src={person?.avatar_url || person?.avatar} name={person ? nameOf(person) : id} size={22} />
                <span className="min-w-0 flex-1 truncate">{person ? nameOf(person) : id}</span>
                <button type="button" aria-label={`${person ? nameOf(person) : id} entfernen`} onClick={() => set(branches.filter((b) => b !== id))} className="cursor-pointer text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
          <PersonSelect id="wf-branch-add" value="" people={people.filter((p) => !branches.includes(p.id))} empty="Person hinzufügen" onChange={(id) => id && set([...branches, id])} />
        </div>
      </TaskField>
      {branches.length > 1 ? (
        <TaskSelect
          id="wf-quorum"
          label="Wann geht es weiter?"
          value={String(data.quorum_min ?? branches.length)}
          options={branches.map((_, index) => ({ id: String(index + 1), label: index + 1 === branches.length ? "Wenn alle fertig sind" : `Sobald ${index + 1} geantwortet ${index ? "haben" : "hat"}` }))}
          onChange={(value) => onPatch({ quorum_min: Number(value) })}
        />
      ) : null}
    </>
  );
}

function ParamField({ field, value, onChange }: { field: PluginField; value: unknown; onChange: (next: unknown) => void }) {
  const key = String(field.key ?? field.name);
  const id = `wf-param-${key}`;
  const text = value === undefined || value === null ? "" : String(value);
  const hint = field.description || undefined;
  if (field.type === "checkbox") {
    return <TaskSwitch label={field.label || key} description={hint ?? ""} checked={value === true || value === "true"} onChange={onChange} />;
  }
  if (field.type === "select" && field.options?.length) {
    const options = field.options.map((o) => (typeof o === "string" ? { id: o, label: o } : { id: String(o.value), label: String(o.label ?? o.value) }));
    return <TaskSelect id={id} label={field.label || key} value={text} options={options} hint={hint} onChange={onChange} />;
  }
  return (
    <TaskField label={`${field.label || key}${field.required ? " *" : ""}`} htmlFor={id} hint={hint}>
      {field.type === "textarea" ? (
        <textarea id={id} rows={3} value={text} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} className={TEXTAREA} />
      ) : (
        <Input id={id} type={field.type === "number" ? "number" : "text"} value={text} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </TaskField>
  );
}

/** Angaben eines Bausteins, danach frei benannte eigene. */
function BlockParams({ data, fields, onPatch }: { data: TemplateNode; fields: ReadonlyArray<PluginField>; onPatch: (patch: Partial<TemplateNode>) => void }) {
  const [name, setName] = useState("");
  const params = (data.plugin_params ?? {}) as Record<string, unknown>;
  const known = new Set(fields.map((f) => String(f.key ?? f.name)));
  const set = (key: string, value: unknown) => onPatch({ plugin_params: { ...params, [key]: value } });
  const own = Object.keys(params).filter((key) => !known.has(key));
  return (
    <>
      {fields.map((field) => {
        const key = String(field.key ?? field.name);
        return <ParamField key={key} field={field} value={params[key] ?? field.default} onChange={(next) => set(key, next)} />;
      })}
      <Fold label="Eigene Angaben" hint={own.length || undefined}>
        <div className="space-y-2">
          {own.map((key) => (
            <div key={key} className="flex items-center gap-2">
              <span className="w-28 shrink-0 truncate text-[13px]" title={key}>{key}</span>
              <Input aria-label={key} value={String(params[key] ?? "")} onChange={(e) => set(key, e.target.value)} />
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${key} entfernen`}
                onClick={() => onPatch({ plugin_params: Object.fromEntries(Object.entries(params).filter(([k]) => k !== key)) })}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, z. B. sprache" aria-label="Name der neuen Angabe" />
            <Button
              size="sm"
              variant="secondary"
              disabled={!name.trim() || name.trim() in params}
              onClick={() => {
                set(name.trim(), "");
                setName("");
              }}
            >
              Hinzufügen
            </Button>
          </div>
        </div>
      </Fold>
    </>
  );
}

function ModelField({ data, person, onPatch }: { data: TemplateNode; person?: ChatProfile; onPatch: (patch: Partial<TemplateNode>) => void }) {
  const model = String(data.model ?? "");
  const [pick, setPick] = useState(Boolean(model));
  return (
    <div className="space-y-2">
      <TaskSelect
        id="wf-model"
        label="Modell"
        value={pick ? "own" : ""}
        options={[
          { id: "", label: person ? `Wie bei ${nameOf(person).split(" ").at(-1)} eingestellt` : "Wie im Profil eingestellt" },
          { id: "own", label: "Anderes Modell" },
        ]}
        onChange={(value) => {
          setPick(value === "own");
          if (!value) onPatch({ model: undefined });
        }}
      />
      {pick ? (
        <ProviderModelPicker
          className="[&_*]:font-sans!"
          showProvider={false}
          provider="openrouter"
          model={model.replace(/^openrouter\//, "")}
          onChange={(next) => onPatch({ model: next.model ? `openrouter/${next.model}` : undefined })}
        />
      ) : null}
    </div>
  );
}

function StationForm({
  node,
  position,
  count,
  people,
  aliases,
  blocks,
  edges,
  onPatch,
  onEdges,
}: {
  node: FlowNode;
  position: number;
  count: number;
  people: ReadonlyArray<ChatProfile>;
  aliases: Readonly<Record<string, string>>;
  blocks: ReadonlyArray<Block>;
  edges: ReadonlyArray<FlowEdge>;
  onPatch: (patch: Partial<TemplateNode>) => void;
  onEdges: (edges: FlowEdge[]) => void;
}) {
  const { data } = node;
  const type = data.type ?? "agent";
  const agentId = aliases[String(data.agent_id ?? "")] ?? String(data.agent_id ?? "default");
  const person = people.find((p) => p.id === agentId);
  const thinks = type === "agent" || type === "research";
  const Icon = iconOf(data);
  const outgoing = edges.filter((e) => e.from === node.id);
  const goesOn = outgoing.length > 0 && outgoing.every((e) => e.condition === "always");
  const forbidden = listOf(data.forbidden_actions);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        {thinks && person ? (
          <Avatar src={person.avatar_url || person.avatar} name={nameOf(person)} size={40} />
        ) : (
          <IconTile className="h-10 w-10">
            <Icon />
          </IconTile>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{data.title || node.id}</h2>
          <p className="truncate text-xs text-[var(--ds-text-muted)]">
            Station {position} von {count}, {blockName(type, blocks)}
          </p>
        </div>
      </div>

      <TaskField label="Name" htmlFor="wf-title">
        <Input id="wf-title" value={String(data.title ?? "")} onChange={(e) => onPatch({ title: e.target.value })} />
      </TaskField>

      {thinks ? (
        <TaskField label="Wer erledigt es?" htmlFor="wf-agent">
          <PersonSelect id="wf-agent" value={agentId} people={people} onChange={(id) => onPatch({ agent_id: id })} />
        </TaskField>
      ) : null}
      {type === "fanout" ? <BranchPicker data={data} people={people} onPatch={onPatch} /> : null}

      <TaskField
        label={type === "gate" ? "Was sollst du entscheiden?" : "Was soll passieren?"}
        htmlFor="wf-prompt"
        hint={thinks || type === "fanout" ? "Die Ergebnisse der Stationen davor kommen automatisch mit. Angaben vom Start setzt du mit {{topic}} ein." : undefined}
      >
        <textarea id="wf-prompt" rows={6} value={String(data.prompt ?? "")} onChange={(e) => onPatch({ prompt: e.target.value })} className={TEXTAREA} />
      </TaskField>

      {!thinks && type !== "gate" && type !== "fanout" ? (
        <BlockParams data={data} fields={blocks.find((b) => b.plugin_id === type)?.params_schema ?? []} onPatch={onPatch} />
      ) : null}
      {thinks ? <ModelField key={node.id} data={data} person={person} onPatch={onPatch} /> : null}

      <div className="space-y-1 border-t border-[var(--ds-border)] pt-3">
        {type !== "gate" ? (
          <Fold label="Verboten" hint={forbidden.length || undefined}>
            <textarea
              rows={4}
              aria-label="Was diese Station nicht darf"
              defaultValue={forbidden.join("\n")}
              key={node.id}
              onBlur={(e) => onPatch({ forbidden_actions: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })}
              placeholder={"Je Zeile ein Verbot, zum Beispiel:\nKeine E-Mails ohne Freigabe senden"}
              className={TEXTAREA}
            />
          </Fold>
        ) : null}
        <Fold label="Weitere Einstellungen">
          <div className="space-y-4">
            {type !== "gate" ? (
              <TaskSwitch
                label="Vorher freigeben"
                description="Der Ablauf hält vor dieser Station an und fragt dich"
                checked={data.require_hitl === true}
                onChange={(checked) => onPatch({ require_hitl: checked })}
              />
            ) : null}
            {thinks ? (
              <TaskSelect
                id="wf-tools"
                label="Werkzeuge"
                value={String(data.tool_preset ?? "research")}
                options={
                  data.tool_preset && !TOOL_PRESETS.some((p) => p.id === data.tool_preset)
                    ? [...TOOL_PRESETS, { id: String(data.tool_preset), label: String(data.tool_preset) }]
                    : TOOL_PRESETS
                }
                onChange={(value) => onPatch({ tool_preset: value })}
              />
            ) : null}
            {outgoing.length > 0 ? (
              <TaskSwitch
                label="Nach einem Fehler weitermachen"
                description="Die nächsten Stationen laufen trotzdem"
                checked={goesOn}
                onChange={(checked) => onEdges(edges.map((e) => (e.from === node.id ? { ...e, condition: checked ? "always" : "on_success" } : e)))}
              />
            ) : null}
            {type !== "gate" ? (
              <div className="grid grid-cols-2 gap-3">
                <TaskField label="Höchstens (Sekunden)" htmlFor="wf-timeout">
                  <Input
                    id="wf-timeout"
                    type="number"
                    min={10}
                    max={3600}
                    value={String(data.timeout_sec ?? 300)}
                    onChange={(e) => onPatch({ timeout_sec: Number(e.target.value) || 300 })}
                    onBlur={(e) => onPatch({ timeout_sec: Math.min(3600, Math.max(10, Number(e.target.value) || 300)) })}
                  />
                </TaskField>
                <TaskSelect
                  id="wf-retries"
                  label="Neue Versuche"
                  value={String(Math.min(2, Number(data.max_retries ?? 1)))}
                  options={["0", "1", "2"].map((n) => ({ id: n, label: n === "0" ? "keine" : n }))}
                  onChange={(value) => onPatch({ max_retries: Number(value) })}
                />
              </div>
            ) : null}
            <p className="text-xs text-[var(--ds-text-muted)]">
              Bausteine können das Ergebnis dieser Station mit <span className="select-all">{`{{upstream.${node.id}.content}}`}</span> übernehmen.
            </p>
          </div>
        </Fold>
      </div>
    </div>
  );
}

function FlowForm({ flow, scheduleCount, onChange, onOpenSchedules }: { flow: Flow; scheduleCount: number; onChange: (patch: Partial<Flow>) => void; onOpenSchedules: () => void }) {
  const base: Partial<WorkflowTemplate> = flow.base ?? {};
  const inputs = base.inputs ?? [];
  const patchBase = (patch: Partial<WorkflowTemplate>) => onChange({ base: { ...(flow.base ?? { id: flow.id, title: flow.title }), ...patch } });
  const patchInput = (index: number, patch: Partial<TemplateInput>) => patchBase({ inputs: inputs.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[15px] font-semibold">Ganzer Ablauf</h2>
        <p className="text-xs text-[var(--ds-text-muted)]">{flow.nodes.length === 1 ? "1 Station" : `${flow.nodes.length} Stationen`}. Klick auf eine Station zeigt ihre Einstellungen.</p>
      </div>
      <TaskField label="Fragen vor dem Start" hint="Die Antworten setzt du in den Stationen mit dem Kürzel in doppelten Klammern ein.">
        <div className="space-y-2">
          {inputs.map((row, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <Input aria-label={`Frage ${index + 1}`} value={row.label ?? ""} onChange={(e) => patchInput(index, { label: e.target.value })} />
                <span className="text-xs text-[var(--ds-text-muted)] select-all">{`{{${row.key}}}`}</span>
              </div>
              <Button size="sm" variant="ghost" aria-label={`Frage ${index + 1} entfernen`} onClick={() => patchBase({ inputs: inputs.filter((_, i) => i !== index) })}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const free = inputs.some((i) => i.key === "topic") ? `angabe_${inputs.length + 1}` : "topic";
              patchBase({ inputs: [...inputs, { key: free, label: free === "topic" ? "Thema" : "Neue Frage", default: "" }] });
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Frage hinzufügen
          </Button>
        </div>
      </TaskField>
      <TaskField label="Kostet höchstens (Euro je Lauf)" htmlFor="wf-budget" hint="Leer heißt 1,00 €. Darüber hält der Lauf an.">
        <Input
          id="wf-budget"
          type="number"
          min={0.05}
          step={0.05}
          value={base.max_budget_eur === undefined || base.max_budget_eur === null ? "" : String(base.max_budget_eur)}
          placeholder="1,00"
          onChange={(e) => patchBase({ max_budget_eur: e.target.value ? Number(e.target.value) : undefined })}
        />
      </TaskField>
      <Button variant="secondary" size="sm" onClick={onOpenSchedules}>
        <CalendarClock className="h-3.5 w-3.5" />
        Zeitpläne{scheduleCount ? ` (${scheduleCount})` : ""}
      </Button>
    </div>
  );
}

export interface StationPaneProps {
  flow: Flow;
  selection: Selection;
  people: ReadonlyArray<ChatProfile>;
  aliases: Readonly<Record<string, string>>;
  blocks: ReadonlyArray<Block>;
  scheduleCount: number;
  onChange: (patch: Partial<Flow>) => void;
  onSelect: (next: Selection) => void;
  onOpenSchedules: () => void;
}

export function StationPane({ flow, selection, people, aliases, blocks, scheduleCount, onChange, onSelect, onOpenSchedules }: StationPaneProps) {
  const index = selection && "node" in selection ? flow.nodes.findIndex((n) => n.id === selection.node) : -1;
  const node = flow.nodes[index];
  const edge = selection && "from" in selection ? flow.edges.find((e) => e.from === selection.from && e.to === selection.to) : undefined;
  const titleOf = (id: string) => flow.nodes.find((n) => n.id === id)?.data.title || id;

  let body = <FlowForm flow={flow} scheduleCount={scheduleCount} onChange={onChange} onOpenSchedules={onOpenSchedules} />;
  let remove: { label: string; run: () => void } | null = null;
  if (node) {
    body = (
      <StationForm
        key={node.id}
        node={node}
        position={index + 1}
        count={flow.nodes.length}
        people={people}
        aliases={aliases}
        blocks={blocks}
        edges={flow.edges}
        onPatch={(patch) => onChange({ nodes: flow.nodes.map((n) => (n.id === node.id ? { ...n, data: { ...n.data, ...patch } } : n)) })}
        onEdges={(edges) => onChange({ edges })}
      />
    );
    remove = {
      label: "Station löschen",
      run: () => {
        onChange({ nodes: flow.nodes.filter((n) => n.id !== node.id), edges: flow.edges.filter((e) => e.from !== node.id && e.to !== node.id) });
        onSelect(null);
      },
    };
  } else if (edge) {
    body = (
      <div className="space-y-4">
        <div>
          <h2 className="text-[15px] font-semibold">Verbindung</h2>
          <p className="text-[13px] text-[var(--ds-text-muted)]">
            Von „{titleOf(edge.from)}“ zu „{titleOf(edge.to)}“
          </p>
        </div>
        <TaskSelect
          id="wf-condition"
          label="Wann geht es hier weiter?"
          value={edge.condition}
          options={CONDITIONS.some((c) => c.id === edge.condition) ? CONDITIONS : [...CONDITIONS, { id: edge.condition, label: edge.condition }]}
          onChange={(condition) => onChange({ edges: flow.edges.map((e) => (e === edge ? { ...e, condition } : e)) })}
        />
      </div>
    );
    remove = {
      label: "Verbindung löschen",
      run: () => {
        onChange({ edges: flow.edges.filter((e) => e !== edge) });
        onSelect(null);
      },
    };
  }

  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{body}</div>
      {remove ? (
        <div className="shrink-0 border-t border-[var(--ds-border)] px-4 py-3">
          <Button variant="ghost" onClick={remove.run}>
            {remove.label}
          </Button>
        </div>
      ) : null}
    </Pane>
  );
}
