/**
 * Projekt-Bruecke im Aufgabenfenster: Dateiliste, Hauptdokument-Viewer und
 * „In Obsidian-App öffnen“ ueber die Sidecar-Verknuepfung `task.obsidian`
 * (Legacy `#ops-detail-project-section`).
 */

import { useState } from "react";
import { ExternalLink, FileText, FolderOpen, ListTree } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { KANBAN_API } from "@/views/operations/shared";
import {
  obsidianOpenUri,
  resolveMainProjectFile,
  type ProjectFileEntry,
} from "@/views/operations/TaskDetailModel";

export interface TaskDetailProjectProps {
  taskId: string;
  obsidian: string;
}

interface ProjectFilesResponse {
  relative?: string;
  files?: ProjectFileEntry[];
}

interface ProjectFileResponse {
  path?: string;
  content?: string;
}

export function TaskDetailProject({ taskId, obsidian }: TaskDetailProjectProps) {
  const [files, setFiles] = useState<ProjectFileEntry[] | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const [busy, setBusy] = useState<"list" | "main" | null>(null);
  const [viewer, setViewer] = useState<{ title: string; content: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rel = String(obsidian ?? "").trim();
  if (!rel) return null;

  const uri = obsidianOpenUri(rel);
  const base = `${KANBAN_API}/projects/${encodeURIComponent(taskId)}`;

  const loadFiles = async (): Promise<ProjectFileEntry[]> => {
    if (files) return files;
    const d = await apiFetch<ProjectFilesResponse>(base, { timeoutMs: 9_000 });
    const list = Array.isArray(d?.files) ? d.files : [];
    setFiles(list);
    return list;
  };

  const loadFile = async (path: string) => {
    setError(null);
    try {
      const fd = await apiFetch<ProjectFileResponse>(`${base}/file?path=${encodeURIComponent(path)}`, {
        timeoutMs: 9_000,
      });
      setViewer({ title: String(fd?.path ?? path), content: String(fd?.content ?? "") });
    } catch (err) {
      setViewer(null);
      setError(err instanceof Error ? err.message : "Datei nicht lesbar.");
    }
  };

  const toggleFiles = async () => {
    if (filesOpen) {
      setFilesOpen(false);
      return;
    }
    setFilesOpen(true);
    setBusy("list");
    setError(null);
    try {
      await loadFiles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dateien nicht ladbar.");
    } finally {
      setBusy(null);
    }
  };

  const openMain = async () => {
    setBusy("main");
    setError(null);
    try {
      const list = await loadFiles();
      const target = resolveMainProjectFile(list);
      if (!target) {
        setViewer(null);
        setError("Keine Datei im Projekt.");
        return;
      }
      await loadFile(target);
    } catch (err) {
      setViewer(null);
      setError(err instanceof Error ? err.message : "Hauptdokument nicht ladbar.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
          <FolderOpen className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Projekt: {rel}</span>
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {uri ? (
            <a
              href={uri}
              className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
            >
              <ExternalLink className="h-3 w-3" />
              In Obsidian öffnen
            </a>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void toggleFiles()}>
            <ListTree className="h-3.5 w-3.5" />
            {busy === "list" ? "Lädt …" : filesOpen ? "Dateien ausblenden" : "Dateien laden"}
          </Button>
          <Button size="sm" disabled={busy !== null} onClick={() => void openMain()}>
            <FileText className="h-3.5 w-3.5" />
            {busy === "main" ? "Lädt …" : "Hauptdokument öffnen"}
          </Button>
        </div>
      </div>

      {error ? <p className="mt-2 text-xs text-[var(--ds-danger)]">{error}</p> : null}

      {filesOpen ? (
        <div className="mt-2 max-h-40 overflow-y-auto rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-1.5 text-xs">
          {files === null ? (
            <p className="px-1.5 py-1 text-[var(--ds-text-muted)]">Lädt …</p>
          ) : files.length === 0 ? (
            <p className="px-1.5 py-1 text-[var(--ds-text-muted)]">Leerer Ordner.</p>
          ) : (
            files.map((file) => {
              const path = String(file.path ?? "");
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => void loadFile(path)}
                  className="block w-full cursor-pointer rounded-[6px] px-1.5 py-0.5 text-left hover:bg-[var(--ds-bg-surface)]"
                >
                  <span className="text-[var(--ds-text-muted)]">{file.dir ? `${file.dir}/` : ""}</span>
                  <span className="font-semibold">{file.name ?? path}</span>
                  <span className="text-[var(--ds-text-muted)]"> · {Number(file.size ?? 0)} B</span>
                </button>
              );
            })
          )}
        </div>
      ) : null}

      {viewer ? (
        <pre className="mt-2 max-h-64 overflow-auto rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
          {`── ${viewer.title} ──\n\n${viewer.content}`}
        </pre>
      ) : null}
    </section>
  );
}
