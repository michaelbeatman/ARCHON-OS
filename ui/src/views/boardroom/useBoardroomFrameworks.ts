/* Framework catalogue: load, edit, save, reset.
 *
 * Wire shapes from `archon/routers/boardroom.py`:
 *   GET  /api/boardroom/frameworks          → Dict[category, Dict[name, prompt]]
 *   POST /api/boardroom/frameworks          → body IS that dict, admin only
 *   POST /api/boardroom/frameworks/reset    → restores defaults, admin only
 *
 * `GET` honours `?lang=`; the router picks `CATEGORIZED_FRAMEWORKS_EN` for
 * English. Writes always target the German store, so the editor is only
 * enabled for `de` — otherwise a save would silently overwrite the other
 * language's catalogue.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  FRAMEWORKS_API,
  FRAMEWORKS_RESET_API,
  FRAMEWORKS_TIMEOUT_MS,
  classifyStatus,
  toFrameworkOptions,
  type BoardroomError,
  type FrameworkMap,
  type FrameworkOption,
} from "./contracts";

export interface UseBoardroomFrameworks {
  map: FrameworkMap;
  options: FrameworkOption[];
  isLoading: boolean;
  isSaving: boolean;
  error: BoardroomError | null;
  notice: string | null;
  reload: (lang: string) => Promise<void>;
  save: (next: FrameworkMap) => Promise<boolean>;
  reset: () => Promise<boolean>;
  dismissNotice: () => void;
}

function toError(err: unknown): BoardroomError {
  if (err instanceof ApiError) {
    return { kind: classifyStatus(err.status), status: err.status, message: err.message };
  }
  return {
    kind: "network",
    status: 0,
    message: err instanceof Error ? err.message : "Frameworks konnten nicht geladen werden.",
  };
}

export function useBoardroomFrameworks(): UseBoardroomFrameworks {
  const [map, setMap] = useState<FrameworkMap>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<BoardroomError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestRef = useRef(0);

  const reload = useCallback(async (lang: string) => {
    const ticket = ++requestRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<FrameworkMap>(
        `${FRAMEWORKS_API}?lang=${encodeURIComponent(lang)}`,
        { timeoutMs: FRAMEWORKS_TIMEOUT_MS },
      );
      if (ticket !== requestRef.current) return;
      setMap(data && typeof data === "object" ? data : {});
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setError(toError(err));
      setMap({});
    } finally {
      if (ticket === requestRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load in German; the view calls `reload(lang)` when the locale
    // changes.
    void reload("de");
  }, [reload]);

  const save = useCallback(async (next: FrameworkMap) => {
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<{ status: string }>(FRAMEWORKS_API, {
        method: "POST",
        body: next,
        timeoutMs: FRAMEWORKS_TIMEOUT_MS,
      });
      setMap(next);
      setNotice("Frameworks gespeichert.");
      return true;
    } catch (err) {
      setError(toError(err));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, []);

  const reset = useCallback(async () => {
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<{ status: string }>(FRAMEWORKS_RESET_API, {
        method: "POST",
        timeoutMs: FRAMEWORKS_TIMEOUT_MS,
      });
      setNotice("Standard-Frameworks wiederhergestellt.");
      await reload("de");
      return true;
    } catch (err) {
      setError(toError(err));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [reload]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  return {
    map,
    options: toFrameworkOptions(map),
    isLoading,
    isSaving,
    error,
    notice,
    reload,
    save,
    reset,
    dismissNotice,
  };
}
