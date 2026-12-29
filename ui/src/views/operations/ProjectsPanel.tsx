import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, FolderSearch, Plus, Search } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Hint, Input, Meter, Modal, Pane, Select, Skeleton, Tabs, Textarea } from "@/components/ui";
import { apiFetch, type ProjectOverviewItem, type ProjectsOverviewResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { shortWhen, toMillis } from "@/lib/messageTime";
import { EconomicsKpiBar } from "@/views/org/EconomicsKpiBar";
import { PROJECTS_OVERVIEW_API, PROJECTS_READ_TIMEOUT_MS, type TFn } from "@/views/org/shared";
import { useOrgOperations } from "@/views/org/useOrgOperations";
import { FIELD_CLASS, TaskField } from "./NewTaskParts";
import { ProjectDetails } from "./ProjectDetails";
import { PROJECT_FILTERS, STATUS_LABEL, projectSummary, projectsIn, type ProjectFilter, type ProjectStatus } from "./projectModel";

const FACES = 3;

function projectFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get("tab") === "projects" ? (params.get("project") ?? "") : "";
}

function ProjectTile({ project, selected, onSelect }: { project: ProjectOverviewItem; selected: boolean; onSelect: () => void }) {
  const people = project.assignee_objects ?? [];
  const total = project.tasks_total ?? 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col gap-3 rounded-[12px] border-[1.5px] bg-[var(--ds-bg-surface)] p-4 text-left transition-colors hover:bg-[var(--ds-bg-subtle)]",
        selected ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
      )}
    >
      <span className="flex w-full items-start gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 text-[14px] font-semibold break-words" title={project.title}>
          {project.title}
        </span>
        <Chip className="self-start!">{STATUS_LABEL[project.status as ProjectStatus] ?? project.status}</Chip>
      </span>
      <span className="mt-auto flex w-full items-center gap-3 text-xs text-[var(--ds-text-muted)]">
        <Meter percent={project.progress ?? 0} className="flex-1" />
        {total ? `${project.tasks_completed ?? 0} von ${total}` : "keine Aufgaben"}
      </span>
      <span className="flex h-7 w-full items-center text-xs text-[var(--ds-text-muted)]">
        {people.slice(0, FACES).map((p, i) => (
          <span key={p.id} title={p.person_name || p.id} className={i ? "-ml-2" : undefined}>
            <Avatar src={p.avatar_url} name={p.person_name || p.id} size={26} />
          </span>
        ))}
        {people.length > FACES ? <span className="ml-2">+{people.length - FACES}</span> : null}
        <span className="ml-auto">{shortWhen(toMillis(project.created_at))}</span>
      </span>
    </button>
  );
}

function NewProjectModal({ cadre, onClose, onCreated }: { cadre: ProjectsOverviewResponse["cadre_options"]; onClose: () => void; onCreated: (id: string) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [lead, setLead] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const create = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { project } = await apiFetch<{ project: { id: string } }>("/api/operations/projects", { method: "POST", body: { title, goal, lead_agent: lead } });
      await onCreated(project.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Neues Projekt"
      subtitle="Archon legt den Ordner an. Aufgaben kannst du danach hinzufügen."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!title.trim() || busy} onClick={() => void create()}>
            Projekt anlegen
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <TaskField label="Name" htmlFor="project-title">
          <input id="project-title" autoFocus maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void create()} placeholder="Zum Beispiel: Newsletter Februar" className={FIELD_CLASS} />
        </TaskField>
        <TaskField label="Ziel" htmlFor="project-goal">
          <Textarea id="project-goal" rows={3} maxLength={2000} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Woran erkennst du, dass es fertig ist?" />
        </TaskField>
        <TaskField label="Leitung" htmlFor="project-lead">
          <Select id="project-lead" className="w-full" value={lead} onChange={(e) => setLead(e.target.value)}>
            <option value="">Geschäftsführung</option>
            {cadre?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.display || c.person_name || c.id}
              </option>
            ))}
          </Select>
        </TaskField>
        {error ? <Hint tone="bad">{error}</Hint> : null}
      </div>
    </Modal>
  );
}

/** Reiter „Projekte“ der Operations-Seite: Karten links, das gewählte Projekt rechts. */
export function ProjectsPanel({ onOpenChat, onSummary }: { onOpenChat?: () => void; onSummary?: (text: string) => void }) {
  const { t, lang } = useI18n();
  const controller = useOrgOperations();
  const [fresh, setFresh] = useState<ProjectsOverviewResponse | null>(null);
  const [filter, setFilter] = useState<ProjectFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(projectFromUrl);
  const [costs, setCosts] = useState(false);
  const [creating, setCreating] = useState(false);

  const loaded = controller.data.projects;
  // Eine Änderung von hier gilt, bis die regelmäßige Abfrage wieder neue Daten bringt.
  useEffect(() => setFresh(null), [loaded]);
  const data = fresh ?? loaded;
  useEffect(() => onSummary?.(projectSummary(data)), [data, onSummary]);

  useEffect(() => {
    const onPop = () => {
      const wanted = projectFromUrl();
      if (!wanted) return;
      setFilter("all");
      setSelected(wanted);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const refresh = useCallback(async () => {
    setFresh(await apiFetch<ProjectsOverviewResponse>(`${PROJECTS_OVERVIEW_API}?refresh=1`, { timeoutMs: PROJECTS_READ_TIMEOUT_MS }));
  }, []);

  useEffect(() => {
    const onTask = () => void refresh().catch(() => undefined);
    window.addEventListener("archon:ops-task-created", onTask);
    window.addEventListener("archon:sync", onTask);
    return () => {
      window.removeEventListener("archon:ops-task-created", onTask);
      window.removeEventListener("archon:sync", onTask);
    };
  }, [refresh]);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      projectsIn(data, filter).filter(
        (p) => !needle || [p.title, p.id, p.lead_agent_display, ...(p.assignee_objects ?? []).map((a) => a.person_name), ...(p.assignees ?? [])].some((text) => text?.toLowerCase().includes(needle)),
      ),
    [data, filter, needle],
  );
  const current = data?.all?.find((p) => p.id === selected && visible.includes(p)) ?? visible[0];

  const patch = async (id: string, body: Record<string, unknown>) => {
    await apiFetch(`/api/operations/projects/${encodeURIComponent(id)}/meta`, { method: "PUT", body });
    await refresh();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3 text-[var(--ds-text-primary)]">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Tabs aria-label="Projekte nach Stand" items={PROJECT_FILTERS.map((f) => ({ id: f.id, label: data ? `${f.label} ${projectsIn(data, f.id).length}` : f.label }))} value={filter} onChange={setFilter} />
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <span className="w-52">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Projekte suchen" aria-label="Projekte suchen" leadingIcon={<Search className="h-4 w-4" />} />
          </span>
          <Button onClick={() => setCosts(true)}>
            <BarChart3 className="h-4 w-4" />
            Kosten je Ergebnis
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            Neues Projekt
          </Button>
        </span>
      </div>
      {controller.data.errors.projects ? <Hint tone="bad">Die Projekte konnten nicht geladen werden: {controller.data.errors.projects.message}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-[minmax(0,7fr)_minmax(320px,4fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 lg:overflow-y-auto lg:pr-1">
          {!data && !controller.data.errors.projects ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-32 rounded-[12px]" />
              ))}
            </div>
          ) : visible.length ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {visible.map((p) => (
                <ProjectTile key={p.id} project={p} selected={p.id === current?.id} onSelect={() => setSelected(p.id)} />
              ))}
            </div>
          ) : (
            <EmptyState icon={<FolderSearch className="h-6 w-6" />} title={needle ? "Nichts gefunden" : "Hier ist noch kein Projekt"} description={needle ? "Versuche ein anderes Wort oder einen anderen Stand." : "Lege ein neues Projekt an oder starte einen Ablauf."} />
          )}
        </div>
        <div className="min-h-0 min-w-0">
          {current ? <ProjectDetails key={current.id} project={current} onOpenChat={onOpenChat} onPatch={(body) => patch(current.id, body)} /> : <Pane className="h-full min-h-[200px]" />}
        </div>
      </div>

      {costs ? (
        <Modal open onClose={() => setCosts(false)} size="lg" title="Kosten je Ergebnis" subtitle="Was fertige Aufgaben gekostet haben, geschätzt und tatsächlich">
          <EconomicsKpiBar
            t={t as unknown as TFn}
            lang={lang}
            economics={controller.data.economics}
            loading={Boolean(controller.loading.economics)}
            error={controller.data.errors.economics}
            onReload={controller.reloadEconomics}
            nameOf={(id) => data?.all?.find((p) => p.id === id)?.title ?? id}
          />
        </Modal>
      ) : null}
      {creating ? (
        <NewProjectModal
          cadre={data?.cadre_options ?? []}
          onClose={() => setCreating(false)}
          onCreated={async (id) => {
            await refresh();
            setFilter("all");
            setQuery("");
            setSelected(id);
            setCreating(false);
          }}
        />
      ) : null}
    </div>
  );
}
