/**
 * Daten-Controller der Operations-Übersicht.
 *
 * Lädt alle vier Reads parallel (`Promise.allSettled`), wobei `org-chart`,
 * `org-hierarchy` und `role-budgets` als Pflicht gelten und die Kosten-KPIs
 * bzw. die Projekt-Übersicht einzeln fehlschlagen dürfen, ohne die ganze View
 * zu blockieren. Jeder Reload wird über einen Sequenz-Zähler entwertet, damit
 * ein später eintreffender alter Response den neueren nicht überschreibt.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  ConcurrencySettings,
  OrgChartFullResponse,
  OrgHierarchyData,
  OrgHierarchyResponse,
  OutputEconomicsQuery,
  OutputEconomicsResponse,
  ProjectsOverviewResponse,
  RoleBudgetsResponse,
} from "@/lib/api";
import { toOrgError, type OrgError } from "./errors";
import {
  CONCURRENCY_API,
  ORG_CHART_API,
  ORG_HIERARCHY_API,
  ORG_READ_TIMEOUT_MS,
  OUTPUT_ECONOMICS_API,
  PROJECTS_OVERVIEW_API,
  PROJECTS_READ_TIMEOUT_MS,
  ROLE_BUDGETS_API,
} from "./shared";

export interface OrgData {
  chart: OrgChartFullResponse | null;
  hierarchy: OrgHierarchyResponse | null;
  budgets: RoleBudgetsResponse | null;
  concurrency: ConcurrencySettings | null;
  projects: ProjectsOverviewResponse | null;
  economics: OutputEconomicsResponse | null;
  /** Fehler je Teilabruf; `null` heißt „dieser Abruf war erfolgreich“. */
  errors: Partial<Record<OrgDataKey, OrgError>>;
}

export type OrgDataKey =
  | "chart"
  | "hierarchy"
  | "budgets"
  | "concurrency"
  | "projects"
  | "economics";

export type OrgLoadingKey = OrgDataKey | "reload";

const EMPTY_DATA: OrgData = {
  chart: null,
  hierarchy: null,
  budgets: null,
  concurrency: null,
  projects: null,
  economics: null,
  errors: {},
};

/** Query-String für `/kpi/output-economics`; leere Filter werden weggelassen. */
export function economicsQueryString(query: OutputEconomicsQuery): string {
  const params = new URLSearchParams();
  if (query.group_by) params.set("group_by", query.group_by);
  if (query.period) params.set("period", query.period);
  if (query.project) params.set("project", query.project);
  if (query.agent) params.set("agent", query.agent);
  if (query.output_type) params.set("output_type", query.output_type);
  if (query.date_from) params.set("date_from", query.date_from);
  if (query.date_to) params.set("date_to", query.date_to);
  const qs = params.toString();
  return qs ? `${OUTPUT_ECONOMICS_API}?${qs}` : OUTPUT_ECONOMICS_API;
}

export interface OrgController {
  data: OrgData;
  loading: Partial<Record<OrgLoadingKey, boolean>>;
  /** Erster Sammelload noch nicht abgeschlossen. */
  isInitialLoading: boolean;
  /** Wird true, wenn die Pflicht-Reads (Chart/Hierarchie/Budgets) scheitern. */
  hasBlockingError: boolean;
  reload: () => Promise<void>;
  reloadEconomics: (query: OutputEconomicsQuery) => Promise<void>;
  reloadProjects: () => Promise<void>;
  /** Wird von den Schreib-Aktionen aufgerufen, um Teilbäume zu erneuern. */
  applyHierarchy: (data: OrgHierarchyData, custom: boolean) => void;
  applyBudgets: (budgets: RoleBudgetsResponse) => void;
  applyConcurrency: (concurrency: ConcurrencySettings) => void;
}

export function useOrgOperations(): OrgController {
  const [data, setData] = useState<OrgData>(EMPTY_DATA);
  const [loading, setLoading] = useState<Partial<Record<OrgLoadingKey, boolean>>>({
    reload: true,
  });
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const seqRef = useRef(0);
  const aliveRef = useRef(true);
  const economicsSeqRef = useRef(0);
  const projectsSeqRef = useRef(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const setFlag = useCallback((key: OrgLoadingKey, value: boolean) => {
    setLoading((prev) => {
      if (Boolean(prev[key]) === value) return prev;
      return { ...prev, [key]: value };
    });
  }, []);

  const reload = useCallback(async () => {
    const seq = ++seqRef.current;
    setFlag("reload", true);

    const [chartRes, hierarchyRes, budgetsRes, concurrencyRes, projectsRes, economicsRes] =
      await Promise.allSettled([
        apiFetch<OrgChartFullResponse>(ORG_CHART_API, { timeoutMs: ORG_READ_TIMEOUT_MS }),
        apiFetch<OrgHierarchyResponse>(ORG_HIERARCHY_API, { timeoutMs: ORG_READ_TIMEOUT_MS }),
        apiFetch<RoleBudgetsResponse>(ROLE_BUDGETS_API, { timeoutMs: ORG_READ_TIMEOUT_MS }),
        apiFetch<ConcurrencySettings>(CONCURRENCY_API, { timeoutMs: ORG_READ_TIMEOUT_MS }),
        apiFetch<ProjectsOverviewResponse>(PROJECTS_OVERVIEW_API, {
          timeoutMs: PROJECTS_READ_TIMEOUT_MS,
        }),
        apiFetch<OutputEconomicsResponse>(OUTPUT_ECONOMICS_API, {
          timeoutMs: PROJECTS_READ_TIMEOUT_MS,
        }),
      ]);

    if (!aliveRef.current || seq !== seqRef.current) return;

    const errors: Partial<Record<OrgDataKey, OrgError>> = {};
    const pick = <T,>(key: OrgDataKey, result: PromiseSettledResult<T>): T | null => {
      if (result.status === "fulfilled") {
        if (result.value === undefined || result.value === null) {
          errors[key] = { kind: "unknown", status: 0, message: "" };
          return null;
        }
        return result.value;
      }
      errors[key] = toOrgError(result.reason);
      return null;
    };

    const chart = pick("chart", chartRes);
    const hierarchy = pick("hierarchy", hierarchyRes);
    const budgets = pick("budgets", budgetsRes);
    const concurrency = pick("concurrency", concurrencyRes);
    const projects = pick("projects", projectsRes);
    const economics = pick("economics", economicsRes);

    setData({ chart, hierarchy, budgets, concurrency, projects, economics, errors });
    setLoading({});
    setIsInitialLoading(false);
  }, [setFlag]);

  const reloadEconomics = useCallback(async (query: OutputEconomicsQuery) => {
    const seq = ++economicsSeqRef.current;
    setFlag("economics", true);
    try {
      const economics = await apiFetch<OutputEconomicsResponse>(economicsQueryString(query), {
        timeoutMs: PROJECTS_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current || seq !== economicsSeqRef.current) return;
      setData((prev) => {
        const errors = { ...prev.errors };
        delete errors.economics;
        return { ...prev, economics: economics ?? null, errors };
      });
    } catch (error) {
      if (!aliveRef.current || seq !== economicsSeqRef.current) return;
      const normalized = toOrgError(error);
      setData((prev) => ({
        ...prev,
        errors: { ...prev.errors, economics: normalized },
      }));
    } finally {
      if (aliveRef.current && seq === economicsSeqRef.current) setFlag("economics", false);
    }
  }, [setFlag]);

  const reloadProjects = useCallback(async () => {
    const seq = ++projectsSeqRef.current;
    setFlag("projects", true);
    try {
      const projects = await apiFetch<ProjectsOverviewResponse>(PROJECTS_OVERVIEW_API, {
        timeoutMs: PROJECTS_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current || seq !== projectsSeqRef.current) return;
      setData((prev) => {
        const errors = { ...prev.errors };
        delete errors.projects;
        return { ...prev, projects: projects ?? null, errors };
      });
    } catch (error) {
      if (!aliveRef.current || seq !== projectsSeqRef.current) return;
      const normalized = toOrgError(error);
      setData((prev) => ({
        ...prev,
        errors: { ...prev.errors, projects: normalized },
      }));
    } finally {
      if (aliveRef.current && seq === projectsSeqRef.current) setFlag("projects", false);
    }
  }, [setFlag]);

  const applyHierarchy = useCallback((next: OrgHierarchyData, custom: boolean) => {
    setData((prev) => ({
      ...prev,
      hierarchy: { status: "success", custom, data: next },
      errors: (({ hierarchy: _drop, ...rest }) => rest)(prev.errors),
    }));
  }, []);

  const applyBudgets = useCallback((budgets: RoleBudgetsResponse) => {
    setData((prev) => ({
      ...prev,
      budgets,
      errors: (({ budgets: _drop, ...rest }) => rest)(prev.errors),
    }));
  }, []);

  const applyConcurrency = useCallback((concurrency: ConcurrencySettings) => {
    setData((prev) => ({
      ...prev,
      concurrency,
      errors: (({ concurrency: _drop, ...rest }) => rest)(prev.errors),
    }));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const hasBlockingError = useMemo(
    () => Boolean(data.errors.chart || data.errors.hierarchy || data.errors.budgets),
    [data.errors],
  );

  return {
    data,
    loading,
    isInitialLoading,
    hasBlockingError,
    reload,
    reloadEconomics,
    reloadProjects,
    applyHierarchy,
    applyBudgets,
    applyConcurrency,
  };
}
