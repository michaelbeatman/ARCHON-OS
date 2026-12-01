/* Decision history: list, open, delete.
 *
 * Wire shapes from `archon/routers/boardroom.py`:
 *   GET    /api/boardroom/history           → **bare array** (no wrapper), max 100, newest first
 *   GET    /api/boardroom/history/{id}      → the item, or 404 "Debatte nicht gefunden"
 *   DELETE /api/boardroom/history/{id}      → admin only; tombstone, **not** a physical delete:
 *                                            sets `redacted: true` + `redacted_at` and drops
 *                                            task/transcript/synthesis/slots/vault_file.
 *
 * Because DELETE redacts instead of removing, the list is patched in place
 * after a delete rather than splicing the row out — the entry stays visible as
 * a redacted tombstone, which is what the audit chain shows too.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  HISTORY_API,
  HISTORY_TIMEOUT_MS,
  classifyStatus,
  historyItemApi,
  isRedacted,
  type BoardroomError,
  type BoardroomHistoryItem,
} from "./contracts";

export interface UseBoardroomHistory {
  items: BoardroomHistoryItem[];
  /** Client-side filtered by the search box. */
  filtered: BoardroomHistoryItem[];
  query: string;
  setQuery: (value: string) => void;
  isLoading: boolean;
  error: BoardroomError | null;
  notice: string | null;
  dismissNotice: () => void;
  reload: () => Promise<void>;
  openItem: (itemId: string) => Promise<BoardroomHistoryItem | null>;
  removeItem: (itemId: string) => Promise<boolean>;
  selected: BoardroomHistoryItem | null;
  select: (item: BoardroomHistoryItem | null) => void;
  isDetailLoading: boolean;
}

function toError(err: unknown, fallback: string): BoardroomError {
  if (err instanceof ApiError) {
    return { kind: classifyStatus(err.status), status: err.status, message: err.message };
  }
  return {
    kind: "network",
    status: 0,
    message: err instanceof Error ? err.message : fallback,
  };
}

/** Case-insensitive match over task, framework and verdict. */
function matches(item: BoardroomHistoryItem, needle: string): boolean {
  if (!needle) return true;
  const haystack = [item.task, item.framework, item.consensus_verdict, item.date_display, item.id]
    .filter((value): value is string => typeof value === "string")
    .join(" \u0000 ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function useBoardroomHistory(): UseBoardroomHistory {
  const [items, setItems] = useState<BoardroomHistoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<BoardroomError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<BoardroomHistoryItem | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    const ticket = ++requestRef.current;
    setIsLoading(true);
    setError(null);
    try {
      // Bare array — no `{ items: [...] }` wrapper.
      const data = await apiFetch<BoardroomHistoryItem[]>(HISTORY_API, {
        timeoutMs: HISTORY_TIMEOUT_MS,
      });
      if (ticket !== requestRef.current) return;
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setError(toError(err, "Historie konnte nicht geladen werden."));
      setItems([]);
    } finally {
      if (ticket === requestRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const openItem = useCallback(async (itemId: string) => {
    setIsDetailLoading(true);
    setError(null);
    try {
      const item = await apiFetch<BoardroomHistoryItem>(historyItemApi(itemId), {
        timeoutMs: HISTORY_TIMEOUT_MS,
      });
      setSelected(item);
      return item;
    } catch (err) {
      setError(toError(err, "Protokoll konnte nicht geladen werden."));
      return null;
    } finally {
      setIsDetailLoading(false);
    }
  }, []);

  const removeItem = useCallback(async (itemId: string) => {
    setError(null);
    try {
      await apiFetch<{ status: string; redacted: boolean }>(historyItemApi(itemId), {
        method: "DELETE",
        timeoutMs: HISTORY_TIMEOUT_MS,
      });
      // Tombstone semantics: same row, redacted content. Never splice.
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                id: item.id,
                timestamp: item.timestamp,
                date_display: item.date_display,
                framework: item.framework,
                redacted: true,
                redacted_at: new Date().toISOString(),
                decision_status: item.decision_status,
                consensus_verdict: item.consensus_verdict,
              }
            : item,
        ),
      );
      setSelected((prev) =>
        prev && prev.id === itemId ? { ...prev, redacted: true, task: undefined, transcript: undefined } : prev,
      );
      setNotice("Protokoll redigiert (Eintrag bleibt als Tombstone im Audit-Trail).");
      return true;
    } catch (err) {
      setError(toError(err, "Protokoll konnte nicht gelöscht werden."));
      return false;
    }
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => matches(item, needle));
  }, [items, query]);

  return {
    items,
    filtered,
    query,
    setQuery,
    isLoading,
    error,
    notice,
    dismissNotice,
    reload,
    openItem,
    removeItem,
    selected,
    select: setSelected,
    isDetailLoading,
  };
}

export { isRedacted };
