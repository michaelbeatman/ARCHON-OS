import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { VaultFileResponse, VaultNode, VaultTreeResponse } from "@/lib/api";
import { describeError, isAbort, type ActionError } from "./errors";
import { FILE_TIMEOUT_MS, TREE_TIMEOUT_MS, collectDirectoryPaths } from "./shared";

/**
 * Obsidian-Vault: directory tree plus the text preview of a single note.
 *
 * `GET /api/views/library/vault/tree` answers from an in-memory/disk cache and
 * only rescans when `force_refresh=true` — the rescan can take ~10 s, hence the
 * generous timeout and the explicit "rescan" action.
 */
export function useLibraryVault() {
  const [tree, setTree] = useState<VaultNode[]>([]);
  const [vaultPath, setVaultPath] = useState<string>("");
  const [treeCached, setTreeCached] = useState(false);
  const [treeSource, setTreeSource] = useState<string>("");
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState<ActionError | null>(null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string>("");
  const [fileContent, setFileContent] = useState<VaultFileResponse | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<ActionError | null>(null);
  const fileAbort = useRef<AbortController | null>(null);

  /* ---------------- tree ---------------- */

  const loadTree = useCallback(async (force = false, signal?: AbortSignal) => {
    setTreeLoading(true);
    try {
      const url = force
        ? "/api/views/library/vault/tree?force_refresh=true"
        : "/api/views/library/vault/tree";
      const data = await apiFetch<VaultTreeResponse>(url, {
        signal,
        timeoutMs: TREE_TIMEOUT_MS,
      });
      setTree(Array.isArray(data?.tree) ? data.tree : []);
      setVaultPath(data?.vault_path ?? "");
      setTreeCached(Boolean(data?.cached));
      setTreeSource(data?.source ?? "");
      setTreeError(null);
      return true;
    } catch (error) {
      if (isAbort(error)) return false;
      setTreeError(describeError(error));
      return false;
    } finally {
      setTreeLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadTree(false, controller.signal);
    return () => controller.abort();
  }, [loadTree]);

  /* ---------------- file preview ---------------- */

  const clearSelection = useCallback(() => {
    fileAbort.current?.abort();
    fileAbort.current = null;
    setSelectedPath(null);
    setSelectedName("");
    setFileContent(null);
    setFileError(null);
    setFileLoading(false);
  }, []);

  const openFile = useCallback(async (node: VaultNode) => {
    if (node.type === "directory") return;
    fileAbort.current?.abort();
    const controller = new AbortController();
    fileAbort.current = controller;

    setSelectedPath(node.path);
    setSelectedName(node.name);
    setFileContent(null);
    setFileError(null);
    setFileLoading(true);
    try {
      const data = await apiFetch<VaultFileResponse>(
        `/api/views/library/vault/file?path=${encodeURIComponent(node.path)}`,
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

  /* ---------------- derived ---------------- */

  const allDirectoryPaths = useMemo(() => collectDirectoryPaths(tree), [tree]);

  return {
    // tree
    tree,
    vaultPath,
    treeCached,
    treeSource,
    treeLoading,
    treeError,
    reloadTree: loadTree,
    allDirectoryPaths,
    // file
    selectedPath,
    selectedName,
    fileContent,
    fileLoading,
    fileError,
    openFile,
    clearSelection,
  };
}

export type LibraryVaultController = ReturnType<typeof useLibraryVault>;
