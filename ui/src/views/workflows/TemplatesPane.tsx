/** Vorlagen als Karten, rechts die gewählte mit Bildfolge, Startangaben und Kosten. */

import { useState, type ReactNode } from "react";
import { BookOpen, CalendarClock, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { ActionMenu, Button, Chip, EmptyState, Hint, IconTile, Input, Pane, PillFilter } from "@/components/ui";
import { cn } from "@/lib/cn";
import { iconOf } from "./blocks";
import type { TemplateRunPayload, WorkflowRunSummary, WorkflowTemplate } from "./contracts";
import type { WfError } from "./errors";
import { PlaybookPane, usePlaybooks, type Playbook } from "./PlaybookPane";
import { StartButton, startDraft, StartFields, toRunPayload } from "./StartForm";
import { StepIcons } from "./StepIcons";
import { cleanTitle, groupOfTemplate, shortTitle, stepsText, TEMPLATE_GROUPS, templateChips } from "./templateText";

export interface TemplatesPaneProps {
  head: ReactNode;
  templates: ReadonlyArray<WorkflowTemplate>;
  runs: ReadonlyArray<WorkflowRunSummary>;
  loading: boolean;
  error: WfError | null;
  busy: boolean;
  onStart: (template: WorkflowTemplate, payload: TemplateRunPayload) => void;
  onEdit: (template: WorkflowTemplate) => void;
  onNew: () => void;
  onPlan: (template: WorkflowTemplate, inputs: Record<string, string>) => void;
  onDelete: (template: WorkflowTemplate) => void;
  onImport: () => void;
}

function Card({ title, text, chips, icon, selected, onClick }: { title: string; text: string; chips: string[]; icon: ReactNode; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "flex min-h-[132px] cursor-pointer flex-col rounded-[12px] border bg-[var(--ds-bg-surface)] p-4 text-left transition-colors hover:border-[var(--ds-border-strong)]",
        selected ? "border-[var(--ds-text-primary)]!" : "border-[var(--ds-border)]",
      )}
    >
      <span className="flex items-center gap-3">
        <IconTile>{icon}</IconTile>
        <span className="line-clamp-2 min-w-0 text-[14px] leading-snug font-semibold text-[var(--ds-text-primary)]">{title}</span>
      </span>
      <span className="mt-2 line-clamp-2 text-[13px] leading-snug text-[var(--ds-text-muted)]">{text}</span>
      {chips.length ? (
        <span className="mt-auto flex flex-wrap gap-1.5 pt-3">
          {chips.map((chip) => (
            <Chip key={chip}>{chip}</Chip>
          ))}
        </span>
      ) : null}
    </button>
  );
}

function TemplatePane({ template, runs, busy, error, onStart, onEdit, onPlan, onDelete }: Omit<TemplatesPaneProps, "head" | "templates" | "loading" | "onNew" | "onImport"> & { template: WorkflowTemplate }) {
  const [draft, setDraft] = useState(() => startDraft(template));
  const own = template.builtin !== true;
  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <div className="flex items-start gap-2">
          <h2 className="min-w-0 flex-1 text-[17px] leading-snug font-semibold">{cleanTitle(template)}</h2>
          {own ? (
            <ActionMenu
              trigger={
                <Button size="sm" variant="ghost" aria-label="Mehr">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              }
              items={[
                {
                  label: template.overrides_builtin ? "Original wiederherstellen" : "Ablauf löschen",
                  icon: <Trash2 className="h-4 w-4" />,
                  danger: true,
                  onClick: () => onDelete(template),
                },
              ]}
            />
          ) : null}
        </div>
        {template.description ? <p className="text-[13.5px] leading-relaxed text-[var(--ds-text-secondary)]">{template.description}</p> : null}
        <StepIcons nodes={template.nodes ?? []} />
        <p className="text-xs text-[var(--ds-text-muted)]">{stepsText(template)}</p>
        {error ? <Hint tone="bad">{error.message}</Hint> : null}
        <StartFields template={template} runs={runs} draft={draft} onChange={setDraft} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" onClick={() => onEdit(template)}>
          <Pencil className="h-4 w-4" />
          Bearbeiten
        </Button>
        <Button variant="secondary" onClick={() => onPlan(template, draft.inputs)}>
          <CalendarClock className="h-4 w-4" />
          Planen
        </Button>
        <span className="ml-auto">
          <StartButton draft={draft} busy={busy} onClick={() => onStart(template, toRunPayload(draft))} />
        </span>
      </div>
    </Pane>
  );
}

const GROUPS = [{ id: "all", label: "Alle" }, ...TEMPLATE_GROUPS.map(({ id, label }) => ({ id: id as string, label: label as string }))];

export function TemplatesPane(props: TemplatesPaneProps) {
  const { head, templates, loading, error, onNew, onImport } = props;
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("all");
  const [chosen, setChosen] = useState("");
  const [book, setBook] = useState<Playbook | null>(null);
  const playbooks = usePlaybooks(group === "playbooks");

  const needle = query.trim().toLowerCase();
  const fits = (...texts: Array<string | undefined>) => !needle || texts.join(" ").toLowerCase().includes(needle);
  const hasOwn = templates.some((t) => groupOfTemplate(t) === "own");
  const shown = templates.filter((t) => (group === "all" || groupOfTemplate(t) === group) && fits(t.title, t.description, t.category, t.id));
  const shownBooks = playbooks.items.filter((p) => fits(p.title, p.description, p.category));
  const selected = shown.find((t) => t.id === chosen) ?? shown[0];
  const selectedBook = shownBooks.find((p) => p.id === book?.id) ?? shownBooks[0];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex items-center gap-2">
          <Button variant="secondary" onClick={onImport}>
            <Upload className="h-4 w-4" />
            Importieren
          </Button>
          <Button variant="primary" onClick={onNew}>
            <Plus className="h-4 w-4" />
            Eigener Ablauf
          </Button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[250px]">
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Vorlage suchen" aria-label="Vorlage suchen" leadingIcon={<Search className="h-4 w-4" />} />
        </span>
        <PillFilter
          aria-label="Gruppe"
          items={[...GROUPS, ...(hasOwn ? [{ id: "own", label: "Eigene" }] : []), { id: "playbooks", label: "Playbooks" }]}
          value={group}
          onChange={setGroup}
        />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 lg:overflow-y-auto lg:pr-1">
          {group === "playbooks" ? (
            <>
              {playbooks.error ? <Hint tone="bad">{playbooks.error}</Hint> : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {shownBooks.map((p) => (
                  <Card
                    key={p.id}
                    title={p.title || p.name || p.id}
                    text={p.description ?? ""}
                    chips={[p.category ?? "", p.steps?.length ? p.steps.length === 1 ? "1 Schritt" : `${p.steps.length} Schritte` : ""].filter(Boolean)}
                    icon={<BookOpen />}
                    selected={p.id === selectedBook?.id}
                    onClick={() => setBook(p)}
                  />
                ))}
              </div>
              {playbooks.loading ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Lade …</p> : null}
            </>
          ) : (
            <>
              {shown.length === 0 && error ? <Hint tone="bad">{error.message}</Hint> : null}
              {shown.length === 0 && !error ? (
                loading ? (
                  <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Lade …</p>
                ) : (
                  <EmptyState icon={<Search className="h-4 w-4" />} title="Keine Vorlage gefunden" description="Anderes Suchwort oder andere Gruppe versuchen." />
                )
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                {shown.map((tpl) => {
                  const lead = tpl.nodes?.find((n) => n.type && n.type !== "agent" && n.type !== "gate") ?? tpl.nodes?.[0] ?? {};
                  const Icon = iconOf(lead);
                  return (
                    <Card
                      key={tpl.id}
                      title={shortTitle(tpl)}
                      text={tpl.description ?? ""}
                      chips={templateChips(tpl, props.runs)}
                      icon={<Icon />}
                      selected={tpl.id === selected?.id}
                      onClick={() => setChosen(tpl.id)}
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
        {group === "playbooks" ? (
          selectedBook ? <PlaybookPane key={selectedBook.id} playbook={selectedBook} /> : null
        ) : selected ? (
          <TemplatePane key={selected.id} {...props} template={selected} />
        ) : null}
      </div>
    </div>
  );
}
