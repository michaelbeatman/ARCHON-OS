import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  CeoInboxMessagesResponse,
  CeoInboxSubmitRequest,
  CeoInboxSubmitResponse,
  InboxWatcherConfig,
  InboxWatcherConfigResponse,
  InboxWatcherScanResponse,
} from "@/lib/api";
import { describeError, isAbort, isGateStatus } from "./errors";
import { ACTION_TIMEOUT_MS, ITEMS_TIMEOUT_MS, SCAN_TIMEOUT_MS } from "./shared";

export type GateState = "unknown" | "ok" | "locked";

/**
 * CEO-Inbox + Inbox-Watcher state. Both live behind admin gates
 * (`require_admin_or_503`), so a closed gate is a normal, non-fatal state.
 */
export function useInboxBackoffice(loadItems: () => Promise<void>) {
  /* ---------------- CEO inbox ---------------- */
  const [ceoMessages, setCeoMessages] = useState<CeoInboxMessagesResponse["messages"]>([]);
  const [ceoCounts, setCeoCounts] = useState<CeoInboxMessagesResponse["counts"]>({});
  const [ceoLoading, setCeoLoading] = useState(false);
  const [ceoError, setCeoError] = useState<string | null>(null);
  const [ceoGate, setCeoGate] = useState<GateState>("unknown");
  const [ceoSubmitting, setCeoSubmitting] = useState(false);
  const [ceoSubmitError, setCeoSubmitError] = useState<string | null>(null);
  const [ceoSubmitNotice, setCeoSubmitNotice] = useState<string | null>(null);
  const [loadedCeoOnce, setLoadedCeoOnce] = useState(false);

  /* ---------------- watcher ---------------- */
  const [watcherConfig, setWatcherConfig] = useState<InboxWatcherConfig | null>(null);
  const [watcherFolderExists, setWatcherFolderExists] = useState<boolean | null>(null);
  const [watcherFileCount, setWatcherFileCount] = useState<number | null>(null);
  const [watcherLoading, setWatcherLoading] = useState(false);
  const [watcherError, setWatcherError] = useState<string | null>(null);
  const [watcherSaving, setWatcherSaving] = useState(false);
  const [watcherSaveError, setWatcherSaveError] = useState<string | null>(null);
  const [watcherSaveNotice, setWatcherSaveNotice] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<InboxWatcherScanResponse | null>(null);
  const [loadedWatcherOnce, setLoadedWatcherOnce] = useState(false);

  /* ================================================================ */
  /* CEO inbox                                                         */
  /* ================================================================ */

  const loadCeoMessages = useCallback(async (signal?: AbortSignal) => {
    setCeoLoading(true);
    try {
      const data = await apiFetch<CeoInboxMessagesResponse>("/api/ceo-inbox/messages?limit=100", {
        signal,
        timeoutMs: ITEMS_TIMEOUT_MS,
      });
      setCeoMessages(data?.messages ?? []);
      setCeoCounts(data?.counts ?? {});
      setCeoError(null);
      setCeoGate("ok");
    } catch (error) {
      if (isAbort(error)) return;
      const info = describeError(error);
      setCeoGate(isGateStatus(info.status) ? "locked" : "ok");
      setCeoError(info.message);
    } finally {
      setCeoLoading(false);
      setLoadedCeoOnce(true);
    }
  }, []);

  const submitCeoMessage = useCallback(
    async (request: CeoInboxSubmitRequest) => {
      setCeoSubmitting(true);
      setCeoSubmitError(null);
      setCeoSubmitNotice(null);
      try {
        const data = await apiFetch<CeoInboxSubmitResponse>("/api/ceo-inbox/submit", {
          method: "POST",
          body: request,
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        const id = data?.quittung?.id ?? "";
        setCeoSubmitNotice(id ? `Eingegangen — Quittung ${id}` : "Eingegangen.");
        await loadCeoMessages();
        return true;
      } catch (error) {
        const info = describeError(error);
        if (isGateStatus(info.status)) setCeoGate("locked");
        setCeoSubmitError(info.message);
        return false;
      } finally {
        setCeoSubmitting(false);
      }
    },
    [loadCeoMessages],
  );

  const clearCeoSubmitState = useCallback(() => {
    setCeoSubmitError(null);
    setCeoSubmitNotice(null);
  }, []);

  /* ================================================================ */
  /* watcher                                                           */
  /* ================================================================ */

  const loadWatcherConfig = useCallback(async (signal?: AbortSignal) => {
    setWatcherLoading(true);
    try {
      const data = await apiFetch<InboxWatcherConfigResponse>("/api/inbox-watcher/config", {
        signal,
        timeoutMs: ITEMS_TIMEOUT_MS,
      });
      setWatcherConfig(data?.config ?? null);
      setWatcherFolderExists(typeof data?.folder_exists === "boolean" ? data.folder_exists : null);
      setWatcherFileCount(typeof data?.file_count === "number" ? data.file_count : null);
      setWatcherError(null);
    } catch (error) {
      if (isAbort(error)) return;
      setWatcherError(describeError(error).message);
    } finally {
      setWatcherLoading(false);
      setLoadedWatcherOnce(true);
    }
  }, []);

  const saveWatcherConfig = useCallback(
    async (patch: Partial<InboxWatcherConfig>) => {
      setWatcherSaving(true);
      setWatcherSaveError(null);
      setWatcherSaveNotice(null);
      try {
        // The backend merges partially (`current.update(payload)`), so only the
        // changed keys are sent.
        await apiFetch<InboxWatcherConfigResponse>("/api/inbox-watcher/config", {
          method: "POST",
          body: patch,
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        setWatcherSaveNotice("Konfiguration gespeichert.");
        await loadWatcherConfig();
        return true;
      } catch (error) {
        setWatcherSaveError(describeError(error).message);
        return false;
      } finally {
        setWatcherSaving(false);
      }
    },
    [loadWatcherConfig],
  );

  const scanNow = useCallback(async () => {
    setScanning(true);
    setScanError(null);
    setScanResult(null);
    try {
      const data = await apiFetch<InboxWatcherScanResponse>("/api/inbox-watcher/scan-now", {
        method: "POST",
        timeoutMs: SCAN_TIMEOUT_MS,
      });
      setScanResult(data);
      const status = (data?.status ?? "").toLowerCase();
      if (status === "error") setScanError(data?.message || "Scan fehlgeschlagen.");
      else await loadItems();
      await loadWatcherConfig();
    } catch (error) {
      setScanError(describeError(error).message);
    } finally {
      setScanning(false);
    }
  }, [loadItems, loadWatcherConfig]);

  const clearWatcherFeedback = useCallback(() => {
    setWatcherSaveError(null);
    setWatcherSaveNotice(null);
    setScanError(null);
    setScanResult(null);
  }, []);

  return {
    ceoMessages,
    ceoCounts,
    ceoLoading,
    ceoError,
    ceoGate,
    ceoSubmitting,
    ceoSubmitError,
    ceoSubmitNotice,
    loadedCeoOnce,
    loadCeoMessages,
    submitCeoMessage,
    clearCeoSubmitState,
    watcherConfig,
    watcherFolderExists,
    watcherFileCount,
    watcherLoading,
    watcherError,
    watcherSaving,
    watcherSaveError,
    watcherSaveNotice,
    scanning,
    scanError,
    scanResult,
    loadedWatcherOnce,
    loadWatcherConfig,
    saveWatcherConfig,
    scanNow,
    clearWatcherFeedback,
  };
}
