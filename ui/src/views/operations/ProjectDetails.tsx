import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { Archive, ArchiveRestore, AudioLines, ChevronRight, CircleHelp, FileText, Film, Image, ListTodo, MessageSquare, Mic, MoreHorizontal, Pencil, Plus, SquareKanban } from "lucide-react";
import { ActionMenu, Button, Chip, Hint, IconTile, Input, Meter, Pane } from "@/components/ui";
import { apiFetch, type ProjectBudget, type ProjectBudgetResponse, type ProjectFilesResponse, type ProjectFolderFile, type ProjectOverviewItem } from "@/lib/api";
import { goTo, openDialog } from "@/lib/navigate";
import { readableName } from "@/lib/readableName";
import { useForYou } from "@/views/foryou/ForYouContext";
import { formatEur } from "@/views/org/format";
import { parseLimit } from "@/views/org/ProjectBudgetPanel";
import { projectBudgetApi, projectDirRank, projectFilesApi } from "@/views/org/shared";
import { STATUS_LABEL, type ProjectStatus } from "./projectModel";

const FIRST_FILES = 5;
const DIR_LABEL: Record<string, string> = {
  "01_Zwischenberichte": "Zwischenbericht",
  "02_Medien": "Medien",
  "03_Endprodukte": "Ergebnis",
};

function FileIcon({ name }: { name: string }) {
  if (/\.(png|jpe?g|webp|gif|svg)$/i.test(name)) return <Image />;
  if (/\.(mp3|wav|m4a|ogg)$/i.test(name)) return <AudioLines />;
  if (/\.(mp4|mov|webm)$/i.test(name)) return <Film />;
  return <FileText />;
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[13.5px] font-semibold">
        {title} {hint ? <span className="font-normal text-[var(--ds-text-muted)]">{hint}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function Files({ projectId }: { projectId: string }) {
  const [files, setFiles] = useState<ProjectFolderFile[] | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    const control = new AbortController();
    apiFetch<ProjectFilesResponse>(projectFilesApi(projectId), { signal: control.signal })
      .then((r) => setFiles([...(r.files ?? [])].sort((a, b) => projectDirRank(b.dir ?? "") - projectDirRank(a.dir ?? "") || a.name.localeCompare(b.name))))
      .catch((e: unknown) => {
        if (!control.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => control.abort();
  }, [projectId]);

  const shown = all ? files : files?.slice(0, FIRST_FILES);
  return (
    <Block title="Dateien" hint={files ? String(files.length) : undefined}>
      {error ? <Hint tone="bad">Die Dateien konnten nicht geladen werden: {error}</Hint> : null}
      {files && !files.length ? <p className="text-[13px] text-[var(--ds-text-muted)]">Noch keine Dateien in diesem Projekt.</p> : null}
      <div className="space-y-1.5">
        {shown?.map((file) => (
          <button
            key={file.path}
            type="button"
            title={file.path}
            onClick={() => goTo(`/app/showroom?path=${encodeURIComponent(file.path)}`)}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] bg-[var(--ds-bg-subtle)] px-3 py-2 text-left text-[13px] hover:bg-[var(--ds-border)] [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0"
          >
            <FileIcon name={file.name} />
            <span className="min-w-0 flex-1 truncate">{file.name === "PROJEKT.md" ? "Projektblatt" : readableName(file.name)}</span>
            <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{DIR_LABEL[(file.dir ?? "").split("/")[0] ?? ""] ?? "Projektordner"}</span>
            <ChevronRight className="text-[var(--ds-text-muted)]" />
          </button>
        ))}
      </div>
      {files && files.length > FIRST_FILES ? (
        <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
          {all ? "Weniger zeigen" : `Alle ${files.length} zeigen`}
        </Button>
      ) : null}
    </Block>
  );
}

const limitText = (limit: number | null) => (limit === null ? "" : limit.toFixed(2).replace(".", ","));

function Budget({ projectId }: { projectId: string }) {
  const [budget, setBudget] = useState<ProjectBudget | null>(null);
  const [daily, setDaily] = useState("");
  const [monthly, setMonthly] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const apply = useCallback((next: ProjectBudget) => {
    setBudget(next);
    setDaily(limitText(next.daily_cost_limit_eur));
    setMonthly(limitText(next.monthly_cost_limit_eur));
  }, []);
  useEffect(() => {
    const control = new AbortController();
    apiFetch<ProjectBudgetResponse>(projectBudgetApi(projectId), { signal: control.signal })
      .then((r) => apply(r.budget))
      .catch((e: unknown) => {
        if (!control.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      });
    return () => control.abort();
  }, [projectId, apply]);

  const dailyLimit = parseLimit(daily);
  const monthlyLimit = parseLimit(monthly);
  const invalid = dailyLimit === undefined || monthlyLimit === undefined;
  const changed = budget !== null && (dailyLimit !== budget.daily_cost_limit_eur || monthlyLimit !== budget.monthly_cost_limit_eur);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      apply((await apiFetch<ProjectBudgetResponse>(projectBudgetApi(projectId), { method: "PUT", body: { daily_cost_limit_eur: dailyLimit, monthly_cost_limit_eur: monthlyLimit } })).budget);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && changed && !invalid) void save();
  };

  const month = budget?.monthly_cost_limit_eur ?? null;
  const day = budget?.daily_cost_limit_eur ?? null;
  const [used, limit, when] = !budget ? [0, null, ""] : month !== null ? [budget.cost_eur_month, month, "diesen Monat"] : day !== null ? [budget.cost_eur_today, day, "heute"] : [budget.cost_eur_month, null, "diesen Monat"];
  return (
    <Block title="Budget">
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {budget ? (
        <>
          <div className="flex items-center gap-3 text-xs text-[var(--ds-text-muted)]">
            {limit !== null ? <Meter percent={(used / limit) * 100} tone={used >= limit ? "bad" : undefined} className="flex-1" /> : null}
            <span>
              {formatEur(used)} {limit !== null ? `von ${formatEur(limit)} ` : ""}
              {when}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <label className="space-y-1 font-medium">
              <span>Limit pro Tag (€)</span>
              <Input inputMode="decimal" value={daily} placeholder="kein Limit" onChange={(e) => setDaily(e.target.value)} onKeyDown={onKey} />
            </label>
            <label className="space-y-1 font-medium">
              <span>Limit pro Monat (€)</span>
              <Input inputMode="decimal" value={monthly} placeholder="kein Limit" onChange={(e) => setMonthly(e.target.value)} onKeyDown={onKey} />
            </label>
          </div>
          {invalid ? <p className="text-xs text-[var(--ds-danger)]">Bitte einen Betrag über 0 eingeben, zum Beispiel 2,50. Leer bedeutet kein Limit.</p> : null}
          {changed || busy ? (
            <Button size="sm" variant="primary" disabled={busy || invalid} onClick={() => void save()}>
              Limit speichern
            </Button>
          ) : null}
        </>
      ) : null}
    </Block>
  );
}

const STEP_STATE: Record<string, string> = { blocked: "Hängt", review: "Wartet auf Prüfung", in_progress: "Läuft gerade", todo: "Als Nächstes", ready: "Als Nächstes", triage: "Als Nächstes" };

/** Was zuerst dran ist: eine Entscheidung von dir, sonst die nächste offene Aufgabe. */
function NextStep({ project }: { project: ProjectOverviewItem }) {
  const { items } = useForYou();
  const waiting = items?.find((i) => i.run_id && i.run_id.replace(/[-_]/g, "").toLowerCase() === project.id.replace(/[-_]/g, "").toLowerCase());
  const tasks = (project.subtasks ?? []) as Array<{ id?: string; title?: string; status?: string; assignee_person_name?: string }>;
  const task = Object.keys(STEP_STATE)
    .map((status) => tasks.find((t) => t.status === status && !t.title?.startsWith("[Workflow]")))
    .find(Boolean);
  if (!waiting && !task) return null;
  const title = waiting ? waiting.instruction : (task?.title ?? "").split(": ")[0];
  const state = waiting ? "Wartet auf dich" : `${STEP_STATE[task?.status ?? ""]}${task?.assignee_person_name ? `, ${task.assignee_person_name}` : ""}`;
  const url = waiting ? `/app/operations?tab=foryou&task=${encodeURIComponent(waiting.id)}` : `/app/operations?tab=kanban&task=${encodeURIComponent(task?.id ?? "")}`;
  return (
    <Block title="Nächster Schritt">
      <div className="flex items-center gap-3">
        <IconTile>{waiting ? waiting.parts.length ? <Mic /> : <CircleHelp /> : <ListTodo />}</IconTile>
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="line-clamp-2">{title}</p>
          <p className="text-xs text-[var(--ds-text-muted)]">{state}</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => goTo(url)}>
          Öffnen
        </Button>
      </div>
    </Block>
  );
}

/** Rechte Seite: Name, Dateien, Budget und nächster Schritt des gewählten Projekts. */
export function ProjectDetails({ project, onOpenChat, onPatch }: { project: ProjectOverviewItem; onOpenChat?: () => void; onPatch: (patch: Record<string, unknown>) => Promise<void> }) {
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const patch = async (body: Record<string, unknown>) => {
    setError("");
    try {
      await onPatch(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const rename = () => {
    const next = name?.trim();
    setName(null);
    if (next && next !== project.title) void patch({ title: next });
  };
  const statuses: ProjectStatus[] = ["planned", "in_progress", "completed"];
  return (
    <Pane className="h-full min-h-[380px] space-y-5 overflow-y-auto p-5">
      <header>
        {name === null ? (
          <h2 className="text-lg font-semibold break-words">
            {project.title}{" "}
            <button type="button" aria-label="Projekt umbenennen" title="Umbenennen" onClick={() => setName(project.title)} className="cursor-pointer rounded p-1 align-middle text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
              <Pencil className="h-4 w-4" />
            </button>
          </h2>
        ) : (
          <Input
            autoFocus
            aria-label="Projektname"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => {
              if (e.key === "Enter") rename();
              if (e.key === "Escape") setName(null);
            }}
          />
        )}
        <p className="text-xs break-all text-[var(--ds-text-muted)]">
          Leitung {project.lead_agent_display || project.lead_agent || "offen"} · Ordner {project.id}
        </p>
        {project.goal || project.description ? <p className="mt-2 text-[13px] leading-relaxed">{project.goal || project.description}</p> : null}
      </header>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      <div className="flex flex-wrap items-center gap-2">
        {project.primary_document ? (
          <Button size="sm" onClick={() => goTo(`/app/showroom?path=${encodeURIComponent(project.primary_document ?? "")}`)}>
            <FileText className="h-4 w-4" />
            Bericht
          </Button>
        ) : null}
        {onOpenChat ? (
          <Button size="sm" onClick={onOpenChat}>
            <MessageSquare className="h-4 w-4" />
            Im Chat
          </Button>
        ) : null}
        <Button size="sm" onClick={() => goTo(`/app/operations?tab=kanban&project=${encodeURIComponent(project.id)}`)}>
          <SquareKanban className="h-4 w-4" />
          Im Kanban
        </Button>
        <Button size="sm" onClick={() => openDialog("openNewTaskModal", { args: [], project: { id: project.id, title: project.title } })}>
          <Plus className="h-4 w-4" />
          Aufgabe
        </Button>
        <ActionMenu
          trigger={
            <Button size="sm" aria-label="Weitere Aktionen">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          }
          items={[
            ...statuses.filter((s) => s !== project.status).map((status) => ({ label: `Auf „${STATUS_LABEL[status]}“ setzen`, onClick: () => void patch({ status }) })),
            { label: null, divider: true },
            project.archived
              ? { label: "Aus dem Archiv holen", icon: <ArchiveRestore className="h-4 w-4" />, onClick: () => void patch({ archived: false }) }
              : { label: "Archivieren", icon: <Archive className="h-4 w-4" />, onClick: () => void patch({ archived: true }) },
          ]}
        />
        {project.archived ? <Chip>Im Archiv</Chip> : null}
      </div>
      <NextStep project={project} />
      <Files key={`f-${project.id}`} projectId={project.id} />
      <Budget key={`b-${project.id}`} projectId={project.id} />
    </Pane>
  );
}
