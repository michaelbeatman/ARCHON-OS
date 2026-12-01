import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  ShowroomActionResult,
  ShowroomFileContentResponse,
  ShowroomFileEntry,
  ShowroomProject,
  ShowroomRunCodeResponse,
  ShowroomTreeResponse,
} from "@/lib/api";
import { describeError, isAbort, type ActionError } from "./errors";
import { ACTION_TIMEOUT_MS, FILE_TIMEOUT_MS, RUN_TIMEOUT_MS, TREE_TIMEOUT_MS } from "./shared";
import { useShowroomCatalog } from "./useShowroomCatalog";

export type { ActionError } from "./errors";

export interface Notice {
  tone: "success" | "danger" | "info" | "warning";
  message: string;
}

/**
 * Single data source for the Showroom view.
 *
 * Split in two dimensions so no file grows past the size budget:
 *  - this hook owns tree, file preview, mutations and the code sandbox
 *  - `useShowroomCatalog` owns the lazy reports archive and app gallery
 *
 * Everything is exposed through one flat controller object, so panels never
 * need to know which hook a field comes from.
 */
export function useShowroom() {
  /* ---------------- tree ---------------- */
  const [projects, setProjects] = useState<ShowroomProject[]>([]);
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState<ActionError | null>(null);
  const [treeCached, setTreeCached] = useState(false);

  /* ---------------- file selection + content ---------------- */
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<ShowroomFileEntry | null>(null);
  const [fileContent, setFileContent] = useState<ShowroomFileContentResponse | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<ActionError | null>(null);
  const fileAbort = useRef<AbortController | null>(null);

  /* ---------------- mutations ---------------- */
  const [busy, setBusy] = useState<null | "delete" | "restore" | "purge" | "export" | "archive">(
    null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);

  /* ---------------- run-code ---------------- */
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<ShowroomRunCodeResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  /* ---------------- lazy catalogue (reports + apps) ---------------- */
  const catalog = useShowroomCatalog();

  /* ================================================================ */
  /* tree                                                              */
  /* ================================================================ */

  const loadTree = useCallback(async (signal?: AbortSignal) => {
    setTreeLoading(true);
    try {
      const data = await apiFetch<ShowroomTreeResponse>("/api/views/showroom/tree", {
        signal,
        timeoutMs: TREE_TIMEOUT_MS,
      });
      setProjects(Array.isArray(data?.tree) ? data.tree : []);
      setTreeCached(Boolean(data?.cached));
      setTreeError(null);
    } catch (error) {
      if (isAbort(error)) return;
      setTreeError(describeError(error));
    } finally {
      setTreeLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTree(controller.signal);
    return () => controller.abort();
  }, [loadTree]);

  /* ================================================================ */
  /* file content                                                      */
  /* ================================================================ */

  const clearSelection = useCallback(() => {
    fileAbort.current?.abort();
    fileAbort.current = null;
    setSelectedPath(null);
    setSelectedEntry(null);
    setFileContent(null);
    setFileError(null);
    setFileLoading(false);
    setRunning(false);
    setRunResult(null);
    setRunError(null);
  }, []);

  const openFile = useCallback(async (entry: ShowroomFileEntry) => {
    if (entry.is_dir) return;
    fileAbort.current?.abort();
    const controller = new AbortController();
    fileAbort.current = controller;

    setSelectedPath(entry.path);
    setSelectedEntry(entry);
    setFileContent(null);
    setFileError(null);
    setFileLoading(true);
    setRunResult(null);
    setRunError(null);
    try {
      const data = await apiFetch<ShowroomFileContentResponse>(
        `/api/views/showroom/file-content?path=${encodeURIComponent(entry.path)}`,
        { signal: controller.signal, timeoutMs: FILE_TIMEOUT_MS },
      );
      setFileContent(data ?? null);
    } catch (error) {
      if (isAbort(error)) return;
      setFileError(describeError(error));
    } finally {
      setFileLoading(false);
    }
  }, []);

  useEffect(() => () => fileAbort.current?.abort(), []);

  /* ================================================================ */
  /* mutations                                                         */
  /* ================================================================ */

  const runFileAction = useCallback(
    async (
      kind: "delete" | "restore" | "purge",
      filepath: string,
      successFallback: string,
    ): Promise<boolean> => {
      setBusy(kind);
      setNotice(null);
      try {
        const data = await apiFetch<ShowroomActionResult>(`/api/views/showroom/file/${kind}`, {
          method: "POST",
          body: { filepath },
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        setNotice({ tone: "success", message: data?.message || successFallback });
        clearSelection();
        await loadTree();
        return true;
      } catch (error) {
        setNotice({ tone: "danger", message: describeError(error).message });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [clearSelection, loadTree],
  );

  const deleteFile = useCallback(
    (filepath: string) => runFileAction("delete", filepath, "In den Papierkorb verschoben."),
    [runFileAction],
  );

  const restoreFile = useCallback(
    (filepath: string) => runFileAction("restore", filepath, "Wiederhergestellt."),
    [runFileAction],
  );

  const purgeFile = useCallback(
    (filepath: string) => runFileAction("purge", filepath, "Endgültig gelöscht."),
    [runFileAction],
  );

  const exportToDesktop = useCallback(async (filepath: string) => {
    setBusy("export");
    setNotice(null);
    try {
      const data = await apiFetch<ShowroomActionResult>("/api/views/showroom/export-desktop", {
        method: "POST",
        body: { filepath },
        timeoutMs: ACTION_TIMEOUT_MS,
      });
      setNotice({ tone: "success", message: data?.message || "Auf den Desktop exportiert." });
      return true;
    } catch (error) {
      setNotice({ tone: "danger", message: describeError(error).message });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  const archiveToObsidian = useCallback(async (filename: string) => {
    setBusy("archive");
    setNotice(null);
    try {
      const data = await apiFetch<ShowroomActionResult>(
        `/api/views/showroom/archive-to-obsidian?filename=${encodeURIComponent(filename)}`,
        { method: "POST", timeoutMs: ACTION_TIMEOUT_MS },
      );
      const message =
        typeof data?.message === "string"
          ? data.message
          : `„${filename}\u201c nach Obsidian archiviert.`;
      setNotice({ tone: "success", message });
      return true;
    } catch (error) {
      setNotice({ tone: "danger", message: describeError(error).message });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  /* ================================================================ */
  /* run-code                                                          */
  /* ================================================================ */

  const runCode = useCallback(async (filepath: string) => {
    setRunning(true);
    setRunError(null);
    setRunResult(null);
    try {
      const data = await apiFetch<ShowroomRunCodeResponse>("/api/views/showroom/run-code", {
        method: "POST",
        body: { filepath },
        timeoutMs: RUN_TIMEOUT_MS,
      });
      setRunResult(data ?? null);
      return true;
    } catch (error) {
      const info = describeError(error);
      // 501 = Docker sandbox unavailable (fail-closed) — an expected state.
      setRunError(
        info.status === 501
          ? `Isolierte Sandbox nicht verfügbar (Fail-Closed): ${info.message}`
          : info.message,
      );
      return false;
    } finally {
      setRunning(false);
    }
  }, []);

  const clearRunResult = useCallback(() => {
    setRunResult(null);
    setRunError(null);
  }, []);

  /* ================================================================ */
  /* derived                                                           */
  /* ================================================================ */

  const projectByPath = useMemo(() => {
    const map = new Map<string, ShowroomProject>();
    for (const project of projects) {
      if (project.path) map.set(project.path, project);
    }
    return map;
  }, [projects]);

  return {
    // tree
    projects,
    projectByPath,
    treeLoading,
    treeError,
    treeCached,
    reloadTree: loadTree,
    // file
    selectedPath,
    selectedEntry,
    fileContent,
    fileLoading,
    fileError,
    openFile,
    clearSelection,
    // mutations
    busy,
    notice,
    deleteFile,
    restoreFile,
    purgeFile,
    exportToDesktop,
    archiveToObsidian,
    clearNotice,
    // run-code
    running,
    runResult,
    runError,
    runCode,
    clearRunResult,
    // reports + apps (lazy catalogue)
    ...catalog,
  };
}

export type ShowroomController = ReturnType<typeof useShowroom>;
