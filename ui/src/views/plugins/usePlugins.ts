/**
 * usePlugins — Datenhaltung der nativen Plugins-View (Paket 3).
 *
 * Quelle ist ausschließlich `/api/v1/plugins` (die alte `/api/plugins`-
 * Route ist tot/502). Mutationen (Toggle/Reload/Config/Discover) sind
 * Admin-gated (`require_admin_or_503`) — 503 wird als ehrlicher Banner
 * im State geführt statt als generischer Fehler. Der Config-POST meldet
 * Fehler als HTTP 200 mit `status:"error"`; der Body wird geprüft.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface PluginSummary {
  id: string;
  name?: string;
  version?: string;
  description?: string;
  author?: string;
  category?: string;
  permissions?: string[];
  hooks?: string[];
  enabled?: boolean;
  has_settings?: boolean;
  tools?: Array<{ name?: string; description?: string }>;
}

export interface ModuleSummary {
  id: string;
  name?: string;
  description?: string;
  category?: string;
  enabled?: boolean;
  locked?: boolean;
  [key: string]: unknown;
}

export interface PluginToolInfo {
  name?: string;
  description?: string;
  plugin_id?: string;
  plugin_name?: string;
  [key: string]: unknown;
}

const TIMEOUT_MS = 8000;

async function fetchJson<T>(url: string, init?: RequestInit): Promise<{ status: number; data: T | null; detail: string | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => null)) as (T & { detail?: unknown }) | null;
    let detail: string | null = null;
    if (!res.ok) {
      const d = data?.detail;
      detail = typeof d === "string" ? d : d && typeof d === "object" ? String((d as { code?: string }).code ?? res.status) : `HTTP ${res.status}`;
    }
    return { status: res.status, data: res.ok ? (data as T) : null, detail };
  } catch {
    return { status: 0, data: null, detail: "Netzwerkfehler/Timeout" };
  } finally {
    window.clearTimeout(timer);
  }
}

export function errorText(status: number, detail: string | null): string {
  if (status === 401) return "Login erforderlich (HTTP 401)";
  if (status === 503) return `Nur für Admins (HTTP 503)${detail ? ` — ${detail}` : ""}`;
  if (status === 404) return `Nicht gefunden (HTTP 404)${detail ? ` — ${detail}` : ""}`;
  if (status === 400) return `Anfrage abgelehnt (HTTP 400)${detail ? ` — ${detail}` : ""}`;
  if (status === 0) return "Netzwerkfehler/Timeout";
  return detail ? `${detail} (HTTP ${status})` : `HTTP ${status}`;
}

export function usePlugins() {
  const [plugins, setPlugins] = useState<PluginSummary[]>([]);
  const [modules, setModules] = useState<ModuleSummary[]>([]);
  const [tools, setTools] = useState<PluginToolInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adminRequired, setAdminRequired] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const [pRes, mRes, tRes] = await Promise.all([
      fetchJson<{ plugins?: PluginSummary[] }>("/api/v1/plugins"),
      fetchJson<{ modules?: ModuleSummary[] }>("/api/v1/modules"),
      fetchJson<{ tools?: PluginToolInfo[] }>("/api/v1/plugins/tools"),
    ]);
    if (!aliveRef.current) return;
    if (pRes.status !== 200) {
      setLoadError(errorText(pRes.status, pRes.detail));
    } else {
      setLoadError(null);
      setPlugins(Array.isArray(pRes.data?.plugins) ? pRes.data.plugins : []);
    }
    if (mRes.status === 200) setModules(Array.isArray(mRes.data?.modules) ? mRes.data.modules : []);
    if (tRes.status === 200) setTools(Array.isArray(tRes.data?.tools) ? tRes.data.tools : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = useCallback(
    async (busyKey: string, run: () => Promise<{ status: number; detail: string | null }>, okMsg?: string) => {
      setBusyId(busyKey);
      setNotice(null);
      const res = await run();
      if (!aliveRef.current) return false;
      setBusyId(null);
      if (res.status === 503) {
        setAdminRequired(true);
        setNotice(`Aktion nur für Admins (HTTP 503)${res.detail ? ` — ${res.detail}` : ""}.`);
        return false;
      }
      if (res.status < 200 || res.status >= 300) {
        setNotice(errorText(res.status, res.detail));
        return false;
      }
      if (okMsg) setNotice(okMsg);
      return true;
    },
    [],
  );

  const togglePlugin = useCallback(
    async (plugin: PluginSummary) => {
      const id = plugin.id;
      const ok = await mutate(
        id,
        () =>
          fetchJson(`/api/v1/plugins/${encodeURIComponent(id)}/toggle`, {
            method: "POST",
            body: JSON.stringify({ enable: !plugin.enabled }),
          }),
        plugin.enabled ? `Plugin „${plugin.name ?? id}“ deaktiviert.` : `Plugin „${plugin.name ?? id}“ aktiviert.`,
      );
      if (ok) void load();
    },
    [load, mutate],
  );

  const reloadPlugin = useCallback(
    async (plugin: PluginSummary) => {
      const id = plugin.id;
      const ok = await mutate(
        id,
        () => fetchJson(`/api/v1/plugins/${encodeURIComponent(id)}/reload`, { method: "POST" }),
        `Plugin „${plugin.name ?? id}“ neu geladen.`,
      );
      if (ok) void load();
    },
    [load, mutate],
  );

  const discover = useCallback(async () => {
    const ok = await mutate(
      "__discover__",
      () => fetchJson("/api/v1/plugins/discover", { method: "POST" }),
      "Plugins neu entdeckt — Liste aktualisiert.",
    );
    if (ok) void load();
  }, [load, mutate]);

  const toggleModule = useCallback(
    async (mod: ModuleSummary) => {
      const id = String(mod.id);
      const ok = await mutate(
        `mod:${id}`,
        () =>
          fetchJson(`/api/v1/modules/${encodeURIComponent(id)}/toggle`, {
            method: "POST",
            body: JSON.stringify({ enable: !mod.enabled }),
          }),
        `Modul „${mod.name ?? id}“ ${mod.enabled ? "deaktiviert" : "aktiviert"}.`,
      );
      if (ok) void load();
    },
    [load, mutate],
  );

  return {
    plugins,
    modules,
    tools,
    loading,
    loadError,
    notice,
    adminRequired,
    busyId,
    reload: load,
    togglePlugin,
    reloadPlugin,
    discover,
    toggleModule,
    clearNotice: () => setNotice(null),
    fetchJson,
  };
}

export type PluginsController = ReturnType<typeof usePlugins>;
