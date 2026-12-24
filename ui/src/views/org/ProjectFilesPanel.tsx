/**
 * Dateiliste eines Projektordners (`GET /api/operations/projects/{id}/files`).
 *
 * Der Server liefert `{name, path, dir, size}` mit `dir === "Root"` für Dateien
 * auf oberster Ebene; `path` ist relativ zum Vault. Die Liste wird je Ordner
 * gruppiert und in der Reihenfolge `Root → 01_Zwischenberichte → 02_Medien →
 * 03_Endprodukte` ausgegeben (unbekannte Ordner hinten, alphabetisch).
 *
 * Der Inhalt selbst wird nicht geladen — `vault/file` und `raw` sind
 * admin-gated, und die View soll auch im Betrachter-Modus funktionieren.
 * Dateinamen und Pfade sind `select-text`, damit sie kopierbar bleiben.
 */

import { useEffect, useMemo, useState } from "react";
import { Folder, FolderOpen, Loader2 } from "lucide-react";
import { Badge, Card, CardContent, EmptyState } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { ProjectFilesResponse, ProjectFolderFile } from "@/lib/api";
import { ErrorBanner } from "./Feedback";
import { toOrgError, type OrgError } from "./errors";
import { formatBytes, projectDirLabel } from "./format";
import { ORG_READ_TIMEOUT_MS, projectDirRank, projectFilesApi, type TFn } from "./shared";

/** Gruppiert Dateien nach `dir`, sortiert nach `projectDirRank`. */
export function groupFilesByDir(
  files: ReadonlyArray<ProjectFolderFile>,
): Array<{ dir: string; files: ProjectFolderFile[] }> {
  const buckets = new Map<string, ProjectFolderFile[]>();
  for (const file of files) {
    const dir = String(file.dir ?? "Root");
    const list = buckets.get(dir) ?? [];
    list.push(file);
    buckets.set(dir, list);
  }
  return [...buckets.entries()]
    .sort((a, b) => {
      const rank = projectDirRank(a[0]) - projectDirRank(b[0]);
      return rank !== 0 ? rank : a[0].localeCompare(b[0]);
    })
    .map(([dir, list]) => ({
      dir,
      files: [...list].sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

export interface ProjectFilesPanelProps {
  t: TFn;
  lang: string;
  projectId: string | null;
  projectTitle?: string;
}

export function ProjectFilesPanel({ t, lang, projectId, projectTitle }: ProjectFilesPanelProps) {
  const [files, setFiles] = useState<ProjectFolderFile[]>([]);
  const [folder, setFolder] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<OrgError | null>(null);

  useEffect(() => {
    if (!projectId) {
      setFiles([]);
      setFolder("");
      setError(null);
      return;
    }

    const controller = new AbortController();
    let alive = true;
    setLoading(true);
    setError(null);

    apiFetch<ProjectFilesResponse>(projectFilesApi(projectId), {
      signal: controller.signal,
      timeoutMs: ORG_READ_TIMEOUT_MS,
    })
      .then((response) => {
        if (!alive) return;
        setFiles(response?.files ?? []);
        setFolder(response?.folder ?? "");
      })
      .catch((caught: unknown) => {
        if (!alive) return;
        setError(toOrgError(caught));
        setFiles([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [projectId]);

  const grouped = useMemo(() => groupFilesByDir(files), [files]);

  if (!projectId) {
    return (
      <Card>
        <CardContent className="p-3">
          <EmptyState
            icon={<FolderOpen className="w-4 h-4" />}
            title={t("ui.org.files_pick_project", "Projekt auswählen")}
            description={t(
              "ui.org.files_pick_project_hint",
              "Klicke auf eine Projekt-Karte, um die Dateien aus 01_PROJEKTE/<Projekt> zu sehen.",
            )}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[var(--status-warning)]" />
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {projectTitle || projectId}
            </p>
          </div>
          <Badge tone="neutral">
            {t("ui.org.files_count", "{count} Dateien", { count: files.length })}
          </Badge>
        </div>

        {folder && (
          <p className="select-text truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
            {folder}
          </p>
        )}

        <ErrorBanner error={error} t={t} />

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t("ui.agent_profiles.projects_loading", "Lade Projektbeteiligungen...")}
          </div>
        ) : grouped.length === 0 ? (
          <EmptyState
            icon={<Folder className="w-4 h-4" />}
            title={t("ui.operations_kanban.no_file_in_project", "Keine Datei im Projekt.")}
            description={t(
              "ui.org.files_empty_hint",
              "Der Projektordner enthält keine Dateien (oder existiert im Vault noch nicht).",
            )}
          />
        ) : (
          <div className="flex flex-col gap-3 max-h-[22rem] overflow-y-auto">
            {grouped.map((group) => (
              <div key={group.dir}>
                <p className="mb-1 flex items-center gap-1.5 text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <Folder className="w-3 h-3 text-[var(--status-warning)]" />
                  <span className="select-text">
                    {projectDirLabel(group.dir, t("ui.org.files_root", "Hauptordner"))}
                  </span>
                  <span className="font-mono font-sans!">({group.files.length})</span>
                </p>
                <div className="flex flex-col gap-1">
                  {group.files.map((file) => (
                    <div
                      key={`${group.dir}:${file.path}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
                    >
                      <span
                        className="min-w-0 flex-1 truncate font-mono font-sans! text-xs text-[var(--text-primary)] select-text"
                        title={file.path}
                      >
                        {file.name}
                      </span>
                      <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">
                        {formatBytes(file.size, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
