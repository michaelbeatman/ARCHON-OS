import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  ShowroomAppEntry,
  ShowroomAppsResponse,
  ShowroomReportContentResponse,
  ShowroomReportEntry,
  ShowroomReportsResponse,
} from "@/lib/api";
import { describeError, isAbort, type ActionError } from "./errors";
import { FILE_TIMEOUT_MS, TREE_TIMEOUT_MS } from "./shared";

/**
 * Read-only catalogue hook: reports archive (`/reports`, `/report-content`)
 * plus the micro-app gallery (`/apps`).
 *
 * Both sections are lazy: nothing is fetched until the matching sub-tab is
 * opened for the first time. Neither endpoint is admin-gated, so errors here
 * are plain HTTP failures (no 503 gate hint needed).
 */
export function useShowroomCatalog() {
  /* ---------------- reports ---------------- */
  const [reports, setReports] = useState<ShowroomReportEntry[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<ActionError | null>(null);
  const [activeReport, setActiveReport] = useState<string | null>(null);
  const [reportContent, setReportContent] = useState<string>("");
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<ActionError | null>(null);
  const [loadedReportsOnce, setLoadedReportsOnce] = useState(false);

  /** Agent-ID → Name der Person, für die Verfasser der Berichte. */
  const [people, setPeople] = useState<Record<string, string>>({});

  /* ---------------- apps ---------------- */
  const [apps, setApps] = useState<ShowroomAppEntry[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState<ActionError | null>(null);
  const [activeApp, setActiveApp] = useState<ShowroomAppEntry | null>(null);
  const [loadedAppsOnce, setLoadedAppsOnce] = useState(false);

  const loadReports = useCallback(async (signal?: AbortSignal) => {
    setReportsLoading(true);
    try {
      const data = await apiFetch<ShowroomReportsResponse>("/api/views/showroom/reports", {
        signal,
        timeoutMs: TREE_TIMEOUT_MS,
      });
      setReports(Array.isArray(data?.reports) ? data.reports : []);
      setReportsError(null);
      void apiFetch<Array<{ id: string; person_name?: string; name?: string }>>("/api/hermes/profiles/lean", { signal, timeoutMs: TREE_TIMEOUT_MS })
        .then((list) => setPeople(Object.fromEntries((Array.isArray(list) ? list : []).map((p) => [p.id, p.person_name || p.name || p.id]))))
        .catch(() => undefined);
    } catch (error) {
      if (isAbort(error)) return;
      setReportsError(describeError(error));
    } finally {
      setReportsLoading(false);
      setLoadedReportsOnce(true);
    }
  }, []);

  const openReport = useCallback(async (filename: string) => {
    setActiveReport(filename);
    setReportContent("");
    setReportError(null);
    setReportLoading(true);
    try {
      const data = await apiFetch<ShowroomReportContentResponse>(
        `/api/views/showroom/report-content?filename=${encodeURIComponent(filename)}`,
        { timeoutMs: FILE_TIMEOUT_MS },
      );
      setReportContent(data?.content ?? "");
    } catch (error) {
      setReportError(describeError(error));
    } finally {
      setReportLoading(false);
    }
  }, []);

  const closeReport = useCallback(() => {
    setActiveReport(null);
    setReportContent("");
    setReportError(null);
    setReportLoading(false);
  }, []);

  const loadApps = useCallback(async (signal?: AbortSignal) => {
    setAppsLoading(true);
    try {
      const data = await apiFetch<ShowroomAppsResponse>("/api/views/showroom/apps", {
        signal,
        timeoutMs: TREE_TIMEOUT_MS,
      });
      setApps(Array.isArray(data?.apps) ? data.apps : []);
      setAppsError(null);
    } catch (error) {
      if (isAbort(error)) return;
      setAppsError(describeError(error));
    } finally {
      setAppsLoading(false);
      setLoadedAppsOnce(true);
    }
  }, []);

  return {
    // reports
    people,
    reports,
    reportsLoading,
    reportsError,
    activeReport,
    reportContent,
    reportLoading,
    reportError,
    loadedReportsOnce,
    loadReports,
    openReport,
    closeReport,
    // apps
    apps,
    appsLoading,
    appsError,
    loadedAppsOnce,
    loadApps,
    activeApp,
    setActiveApp,
  };
}
