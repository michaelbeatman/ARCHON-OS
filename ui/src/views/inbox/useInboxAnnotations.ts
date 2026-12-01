import { useCallback, useEffect, useMemo, useState } from "react";
import type { InboxChannel, InboxItem } from "@/lib/api";
import {
  ANNOTATION_STORAGE_KEY,
  type AnnotationMap,
  type InboxAnnotation,
  type MarkerColor,
  itemKey,
} from "./shared";

/**
 * Colour markers + pins. The legacy view kept them client-side only, in
 * `localStorage["archon_inbox_annotations"]`; the key derivation in `itemKey()`
 * matches `getItemKey()` so old markers survive the migration.
 */
export function useInboxAnnotations() {
  const [annotations, setAnnotations] = useState<AnnotationMap>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(ANNOTATION_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        setAnnotations(parsed as AnnotationMap);
      }
    } catch {
      // Corrupt or unavailable storage must never break the view.
    }
  }, []);

  const persist = useCallback((next: AnnotationMap) => {
    setAnnotations(next);
    try {
      window.localStorage.setItem(ANNOTATION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Quota exceeded / private mode: keep the in-memory state.
    }
  }, []);

  /** Applies a mutation and drops now-empty entries so storage stays small. */
  const mutate = useCallback((key: string, change: (entry: InboxAnnotation) => void) => {
    setAnnotations((current) => {
      const entry: InboxAnnotation = { ...(current[key] ?? {}) };
      change(entry);
      const next = { ...current };
      if (entry.color || entry.pinned) next[key] = entry;
      else delete next[key];
      try {
        window.localStorage.setItem(ANNOTATION_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const toggleColor = useCallback(
    (key: string, color: MarkerColor) =>
      mutate(key, (entry) => {
        if (entry.color === color) delete entry.color;
        else entry.color = color;
      }),
    [mutate],
  );

  const togglePin = useCallback(
    (key: string) =>
      mutate(key, (entry) => {
        entry.pinned = !entry.pinned;
      }),
    [mutate],
  );

  const clearAll = useCallback(() => persist({}), [persist]);

  const markedCount = useMemo(
    () => Object.values(annotations).filter((entry) => entry?.pinned || entry?.color).length,
    [annotations],
  );

  const annotationFor = useCallback(
    (item: InboxItem, channel: InboxChannel): InboxAnnotation | undefined =>
      annotations[itemKey(item, channel)],
    [annotations],
  );

  return { annotations, annotationFor, toggleColor, togglePin, clearAll, markedCount };
}
