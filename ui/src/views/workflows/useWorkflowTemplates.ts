/* Tab 1 — Templates, n8n-Import and the ad-hoc DAG.
 *
 * Endpoints (all `require_admin_or_503` → 503 without an admin session):
 *   GET    /api/v2/workflows/templates
 *   POST   /api/v2/workflows/templates              (save / overwrite by id)
 *   DELETE /api/v2/workflows/templates/{id}          (404 for built-ins)
 *   POST   /api/v2/workflows/templates/{id}/run      (never blocking)
 *   POST   /api/v2/workflows/templates/import-n8n    (`{workflow: <json>}`)
 *   POST   /api/v2/workflows/dag/run                 (`{dag, run_id?}` only)
 *
 * Semantics worth knowing before reading the code:
 *   - `launch_workflow_run` returns `execution: "async_task" | "thread"` and
 *     `status:"success"` from the router envelope. The DAG itself answers later
 *     with its own honest status, so `runTemplate` reports "gestartet", never
 *     "erfolgreich abgeschlossen".
 *   - `import-n8n` rejects a body without a `nodes` array with 400
 *     `invalid_n8n_json`. The client validates first so a pasted typo never
 *     reaches the server, but the server answer still wins.
 *   - `dag/run` accepts exactly `{dag, run_id}`; there is no `noop` /
 *     `gate_approvals` (removed as client-controlled HITL bypasses).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  WF_DAG_RUN_API,
  WF_N8N_IMPORT_API,
  WF_TEMPLATES_API,
  templateApi,
  templateRunApi,
  type DagRunPayload,
  type DagRunResponse,
  type TemplateRunPayload,
  type TemplateRunResponse,
  type TemplatesResponse,
  type WorkflowTemplate,
} from "./contracts";
import { toWfError, type WfError } from "./errors";

/** Client-side pre-flight for a pasted n8n export. */
export interface N8nValidation {
  ok: boolean;
  /** Parsed object when `ok`. */
  value?: Record<string, unknown>;
  error?: string;
  /** Node count of the export, for the confirmation line. */
  nodeCount?: number;
}

/**
 * Mirrors `import_n8n_workflow_json`: the payload must be an object with a
 * `nodes` **array** (an empty array is accepted by the backend and produces an
 * empty template, so it is flagged here instead of being sent).
 */
export function validateN8nJson(raw: string): N8nValidation {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Kein JSON eingefügt." };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ungültiges JSON";
    return { ok: false, error: `JSON nicht lesbar: ${message}` };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Das n8n-Export-Objekt wird erwartet, kein Array oder Skalar." };
  }
  const obj = parsed as Record<string, unknown>;
  // The router also accepts the raw export without the `workflow` wrapper; if
  // the user pasted that wrapper we unwrap it here for the node count.
  const inner =
    obj.workflow && typeof obj.workflow === "object" && !Array.isArray(obj.workflow)
      ? (obj.workflow as Record<string, unknown>)
      : obj;
  const nodes = inner.nodes;
  if (!Array.isArray(nodes)) {
    return { ok: false, error: "Feld „nodes“ fehlt oder ist kein Array — kein n8n-Workflow-Export." };
  }
  if (nodes.length === 0) {
    return { ok: false, error: "Der Export enthält keine Knoten." };
  }
  return { ok: true, value: inner, nodeCount: nodes.length };
}

export interface TemplateRunOutcome {
  templateId: string;
  response: TemplateRunResponse;
  /** Present when the router refused (`status` not `success`). */
  rejected?: boolean;
}

export interface DagRunOutcome {
  response: DagRunResponse;
  /** `false` for every status except `completed`. */
  clean: boolean;
}

export function useWorkflowTemplates() {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<WfError | null>(null);

  const [isSaving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<WfError | null>(null);

  const [isDeleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<WfError | null>(null);

  const [isRunning, setRunning] = useState(false);
  const [isImporting, setImporting] = useState(false);
  const [isDagRunning, setDagRunning] = useState(false);

  const [runOutcome, setRunOutcome] = useState<TemplateRunOutcome | null>(null);
  const [dagOutcome, setDagOutcome] = useState<DagRunOutcome | null>(null);
  const [actionError, setActionError] = useState<WfError | null>(null);

  const ticket = useRef(0);

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<TemplatesResponse>(WF_TEMPLATES_API);
      if (mine !== ticket.current) return;
      setTemplates(Array.isArray(res.templates) ? res.templates : []);
      setAliases(res.agent_aliases ?? {});
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toWfError(err, "Vorlagen konnten nicht geladen werden."));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      ticket.current += 1;
    };
  }, [load]);

  /** Saves (creates or overwrites). Resolves with the stored template or null. */
  const saveTemplate = useCallback(
    async (payload: Record<string, unknown>): Promise<WorkflowTemplate | null> => {
      setSaving(true);
      setSaveError(null);
      setActionError(null);
      try {
        const res = await apiFetch<{ template?: WorkflowTemplate }>(WF_TEMPLATES_API, {
          method: "POST",
          body: payload,
        });
        await load();
        return res.template ?? null;
      } catch (err) {
        setSaveError(toWfError(err, "Vorlage konnte nicht gespeichert werden."));
        return null;
      } finally {
        setSaving(false);
      }
    },
    [load],
  );

  /**
   * Deletes a custom template. Built-ins answer 404 ("not found or built-in") —
   * the caller hides the action for `builtin === true`, the error stays visible
   * in case the list was stale.
   */
  const deleteTemplate = useCallback(
    async (tplId: string): Promise<boolean> => {
      setDeleting(true);
      setDeleteError(null);
      try {
        await apiFetch<{ status?: string }>(templateApi(tplId), { method: "DELETE" });
        await load();
        return true;
      } catch (err) {
        setDeleteError(toWfError(err, "Vorlage konnte nicht gelöscht werden."));
        return false;
      } finally {
        setDeleting(false);
      }
    },
    [load],
  );

  /** Starts a template run. Never blocks — the DAG continues in the background. */
  const runTemplate = useCallback(
    async (tplId: string, payload: TemplateRunPayload): Promise<TemplateRunResponse | null> => {
      setRunning(true);
      setRunOutcome(null);
      setActionError(null);
      try {
        const res = await apiFetch<TemplateRunResponse>(templateRunApi(tplId), {
          method: "POST",
          body: payload,
        });
        const rejected = (res.status ?? "").toLowerCase() !== "success";
        setRunOutcome({ templateId: tplId, response: res, rejected });
        await load();
        return rejected ? null : res;
      } catch (err) {
        setActionError(toWfError(err, "Vorlage konnte nicht gestartet werden."));
        return null;
      } finally {
        setRunning(false);
      }
    },
    [load],
  );

  /** Imports an n8n export. The raw object goes in `workflow`, as the studio does. */
  const importN8n = useCallback(
    async (workflow: Record<string, unknown>, title?: string): Promise<WorkflowTemplate | null> => {
      setImporting(true);
      setActionError(null);
      try {
        const body: Record<string, unknown> = { workflow };
        if (title && title.trim()) body.title = title.trim();
        const res = await apiFetch<{ template?: WorkflowTemplate }>(WF_N8N_IMPORT_API, {
          method: "POST",
          body,
        });
        await load();
        return res.template ?? null;
      } catch (err) {
        setActionError(toWfError(err, "n8n-Import fehlgeschlagen."));
        return null;
      } finally {
        setImporting(false);
      }
    },
    [load],
  );

  /**
   * Ad-hoc DAG start. `dag` must already be a full DAG definition
   * (`{nodes:[…], edges:[…]}`); the runner validates it server-side.
   */
  const runDag = useCallback(async (dag: Record<string, unknown>, runId?: string) => {
    setDagRunning(true);
    setDagOutcome(null);
    setActionError(null);
    try {
      const body: DagRunPayload = runId ? { dag, run_id: runId } : { dag };
      const res = await apiFetch<DagRunResponse>(WF_DAG_RUN_API, { method: "POST", body });
      const status = (res.status ?? "").toLowerCase();
      const clean = status === "completed";
      setDagOutcome({ response: res, clean });
      return clean;
    } catch (err) {
      setActionError(toWfError(err, "DAG konnte nicht gestartet werden."));
      return false;
    } finally {
      setDagRunning(false);
    }
  }, []);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    for (const tpl of templates) {
      const cat = (tpl.category ?? "").trim();
      if (cat) seen.add(cat);
    }
    return [...seen].sort((a, b) => a.localeCompare(b, "de"));
  }, [templates]);

  const customCount = useMemo(
    () => templates.filter((tpl) => tpl.builtin !== true).length,
    [templates],
  );

  return {
    templates,
    aliases,
    categories,
    customCount,
    isLoading,
    error,
    reload: load,
    isSaving,
    saveError,
    saveTemplate,
    isDeleting,
    deleteError,
    deleteTemplate,
    isRunning,
    isImporting,
    isDagRunning,
    runOutcome,
    dagOutcome,
    actionError,
    setActionError,
    runTemplate,
    importN8n,
    runDag,
    clearRunOutcome: () => setRunOutcome(null),
    clearDagOutcome: () => setDagOutcome(null),
  };
}
