import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  InboxEmailSyncResponse,
  InboxFileResponse,
  InboxItemsResponse,
} from "@/lib/api";
import { describeError, isAbort, isGateStatus } from "./errors";
import {
  CHANNELS,
  FILE_TIMEOUT_MS,
  ITEMS_TIMEOUT_MS,
  SYNC_TIMEOUT_MS,
  bucketItems,
  totalCount,
  type ChannelBuckets,
} from "./shared";
import { useInboxBackoffice, type GateState } from "./useInboxBackoffice";

export type { GateState } from "./useInboxBackoffice";

export function useInbox() {
  /* ---------------- items ---------------- */
  const [buckets, setBuckets] = useState<ChannelBuckets>({
    webhook: [],
    internal: [],
    email: [],
    messenger: [],
  });
  const [itemsLoading, setItemsLoading] = useState(true);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [lastLoaded, setLastLoaded] = useState<string | null>(null);

  /* ---------------- email sync ---------------- */
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  /* ---------------- file preview ---------------- */
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [previewBody, setPreviewBody] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewGate, setPreviewGate] = useState<GateState>("unknown");
  const previewAbort = useRef<AbortController | null>(null);

  /* ================================================================ */
  /* items                                                             */
  /* ================================================================ */

  const loadItems = useCallback(async (signal?: AbortSignal) => {
    setItemsLoading(true);
    try {
      const data = await apiFetch<InboxItemsResponse>("/api/views/inbox/items", {
        signal,
        timeoutMs: ITEMS_TIMEOUT_MS,
      });
      setBuckets(bucketItems(data));
      setItemsError(null);
      setLastLoaded(new Date().toLocaleTimeString());
    } catch (error) {
      if (isAbort(error)) return;
      setItemsError(describeError(error).message);
    } finally {
      setItemsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadItems(controller.signal);
    return () => controller.abort();
  }, [loadItems]);

  /* ================================================================ */
  /* file preview                                                      */
  /* ================================================================ */

  const openPreview = useCallback(async (path: string) => {
    previewAbort.current?.abort();
    const controller = new AbortController();
    previewAbort.current = controller;

    setPreviewPath(path);
    setPreviewBody("");
    setPreviewError(null);
    setPreviewGate("unknown");
    setPreviewLoading(true);
    try {
      const data = await apiFetch<InboxFileResponse>(
        `/api/views/inbox/file?path=${encodeURIComponent(path)}`,
        { signal: controller.signal, timeoutMs: FILE_TIMEOUT_MS },
      );
      setPreviewBody(data?.content ?? "");
      setPreviewGate("ok");
    } catch (error) {
      if (isAbort(error)) return;
      const info = describeError(error);
      setPreviewGate(isGateStatus(info.status) ? "locked" : "ok");
      setPreviewError(info.message);
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  const closePreview = useCallback(() => {
    previewAbort.current?.abort();
    previewAbort.current = null;
    setPreviewPath(null);
    setPreviewBody("");
    setPreviewError(null);
    setPreviewLoading(false);
  }, []);

  useEffect(() => () => previewAbort.current?.abort(), []);

  /* ================================================================ */
  /* email sync                                                        */
  /* ================================================================ */

  const syncEmails = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      // The endpoint answers 500 *with a JSON body* on failure, so the payload
      // is inspected instead of relying on a thrown ApiError alone.
      const data = await apiFetch<InboxEmailSyncResponse>("/api/v1/inbox/emails/sync", {
        method: "POST",
        timeoutMs: SYNC_TIMEOUT_MS,
      });
      const status = (data?.status ?? "").toLowerCase();
      if (status === "error") {
        setSyncError(data?.message || "E-Mail-Sync fehlgeschlagen.");
      } else {
        const synced = Number(data?.synced);
        setSyncNotice(
          Number.isFinite(synced)
            ? `${synced} E-Mail(s) synchronisiert.`
            : "E-Mail-Sync abgeschlossen.",
        );
      }
      await loadItems();
    } catch (error) {
      setSyncError(describeError(error).message);
    } finally {
      setSyncing(false);
    }
  }, [loadItems]);

  const clearSyncNotice = useCallback(() => {
    setSyncNotice(null);
    setSyncError(null);
  }, []);

  /* ================================================================ */
  /* derived                                                           */
  /* ================================================================ */

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const channel of CHANNELS) map[channel.id] = buckets[channel.id].length;
    return map;
  }, [buckets]);

  const total = useMemo(() => totalCount(buckets), [buckets]);

  const backoffice = useInboxBackoffice(loadItems);

  return {
    // items
    buckets,
    counts,
    total,
    itemsLoading,
    itemsError,
    lastLoaded,
    reloadItems: loadItems,
    // email sync
    syncing,
    syncNotice,
    syncError,
    syncEmails,
    clearSyncNotice,
    // preview
    previewPath,
    previewBody,
    previewLoading,
    previewError,
    previewGate,
    openPreview,
    closePreview,
    // ceo + watcher
    ...backoffice,
  };
}

export type InboxController = ReturnType<typeof useInbox>;
