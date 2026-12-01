/* State for tab 4 — LLM-Provider (`archon/routers/llm_providers.py`).
 *
 * Contract notes that shaped this hook:
 *   - `GET /api/llm-providers/models` and `/prices` answer **502** with
 *     `status:"degraded"` when the payload is only the static fallback. A 502 is
 *     therefore *not* always an error here — the body is still useful, but it must
 *     never be labelled "live verified". `apiFetch` throws on 502, so those two
 *     calls go through `apiFetchRaw`-style handling below.
 *   - `POST /api/llm-providers/select`, `save-key`, `test-connection` and every
 *     `/api/provider-keys` write go through `require_admin_or_503` → **503** for a
 *     missing admin role, handled by the shared `toSettingsError`.
 *   - Keys are only ever written. The server answers with a mask
 *     (`key_masked`) and `has_key`; the plaintext the user typed is dropped from
 *     state immediately after a successful save.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  LLM_MODELS_API,
  LLM_PROVIDERS_API,
  LLM_SELECT_API,
  LLM_TEST_CONNECTION_API,
  OMNIROUTE_SCOPE_API,
  PROVIDER_KEYS_API,
  providerKeyApi,
  DEFAULT_OMNIROUTE_BASE_URL,
  type ConnectionTestResponse,
  type ConnectionTestResult,
  type LlmModelsResponse,
  type LlmProvider,
  type LlmProvidersResponse,
  type ProviderKeyEntry,
  type ProviderKeysResponse,
} from "./s2-contracts";
import { toSettingsError, type SettingsError } from "./shared";

/**
 * Reads a response that may legitimately arrive as 502-with-payload.
 *
 * The price/model routes deliberately answer 502 for a degraded list, so the
 * generic `apiFetch` throw would discard a body the UI wants to show.
 */
async function fetchAllowingDegraded<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { Accept: "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok && res.status !== 502) {
    throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, body });
  }
  return (body ?? {}) as T;
}

export interface LlmProviderDraft {
  providerId: string;
  model: string;
  baseUrl: string;
}

export function useLlmProviders() {
  const { t } = useI18n();
  const [providers, setProviders] = useState<LlmProvider[]>([]);
  const [activeProvider, setActiveProvider] = useState("");
  const [activeModel, setActiveModel] = useState("");
  const [keyEntries, setKeyEntries] = useState<ProviderKeyEntry[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [modelsDegraded, setModelsDegraded] = useState(false);
  const [isLoading, setLoading] = useState(true);
  const [isLoadingModels, setLoadingModels] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [isTesting, setTesting] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [draft, setDraft] = useState<LlmProviderDraft>({
    providerId: "",
    model: "",
    baseUrl: DEFAULT_OMNIROUTE_BASE_URL,
  });
  const ticket = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    try {
      const [listRes, keysRes] = await Promise.all([
        apiFetch<LlmProvidersResponse>(LLM_PROVIDERS_API),
        // Provider keys are admin-only (503). A non-admin still gets the provider
        // list, so a failure here must not blank the whole tab.
        apiFetch<ProviderKeysResponse>(PROVIDER_KEYS_API).catch(() => null),
      ]);
      if (mine !== ticket.current) return;
      const list = listRes.providers ?? [];
      setProviders(list);
      setKeyEntries(keysRes?.provider_keys ?? []);
      const activeId = listRes.active_config?.provider ?? "";
      setActiveProvider(activeId);
      setActiveModel(listRes.active_config?.model ?? "");
      setDraft({
        providerId: activeId,
        model: listRes.active_config?.model ?? "",
        baseUrl: listRes.active_config?.base_url || DEFAULT_OMNIROUTE_BASE_URL,
      });
      setError(null);
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toSettingsError(err, t("view.settings.err_llm_load", "Provider-Liste konnte nicht geladen werden.")));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Loads the model list for a provider; degrades gracefully on 502. */
  const loadModels = useCallback(async (provider: string) => {
    if (!provider) {
      setModels([]);
      return;
    }
    setLoadingModels(true);
    try {
      const res = await fetchAllowingDegraded<LlmModelsResponse>(
        `${LLM_MODELS_API}?provider=${encodeURIComponent(provider)}`,
      );
      setModels(res.models ?? []);
      setModelsDegraded(res.status === "degraded" || res.provenance?.source === "static_fallback");
    } catch {
      setModels([]);
      setModelsDegraded(true);
    } finally {
      setLoadingModels(false);
    }
  }, []);

  const selectProvider = useCallback((provider: LlmProvider) => {
    setDraft((prev) => ({
      ...prev,
      providerId: provider.id,
      model: provider.default_model ?? "",
      baseUrl:
        provider.id === "omniroute"
          ? provider.api || DEFAULT_OMNIROUTE_BASE_URL
          : prev.baseUrl || DEFAULT_OMNIROUTE_BASE_URL,
    }));
    setTestResult(null);
    setNotice(null);
    void loadModels(provider.id);
  }, [loadModels]);

  const patchDraft = useCallback((next: Partial<LlmProviderDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setNotice(null);
  }, []);

  /** `POST /api/llm-providers/select` — 503 without admin, 500 on write failure. */
  const applySelection = useCallback(async (): Promise<boolean> => {
    if (!draft.providerId) return false;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ status?: string; active?: { provider?: string; model?: string } }>(
        LLM_SELECT_API,
        {
          method: "POST",
          body: {
            provider: draft.providerId,
            model: draft.model.trim() || null,
            base_url: draft.providerId === "omniroute" ? draft.baseUrl.trim() : null,
          },
        },
      );
      if (res?.status !== "ok") {
        setError({
          kind: "unknown",
          message: t("view.settings.llm_select_failed", "Provider konnte nicht aktiviert werden."),
          status: 0,
        });
        return false;
      }
      setActiveProvider(res.active?.provider ?? draft.providerId);
      setActiveModel(res.active?.model ?? draft.model);
      setNotice(t("view.settings.llm_select_ok", "Aktiver Provider wurde umgestellt."));
      await reload();
      return true;
    } catch (err) {
      setError(toSettingsError(err, t("view.settings.llm_select_failed", "Provider konnte nicht aktiviert werden.")));
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft, reload, t]);

  /**
   * `POST /api/provider-keys/{provider}` — the plaintext lives only in the caller's
   * local input state; after a successful save the caller clears the field and this
   * hook re-reads the masked overview from the server.
   */
  const saveKey = useCallback(
    async (provider: string, keyValue: string): Promise<boolean> => {
      const value = keyValue.trim();
      if (!value) return false;
      setSaving(true);
      setError(null);
      try {
        await apiFetch(providerKeyApi(provider), { method: "POST", body: { key_value: value } });
        setNotice(
          t("view.settings.llm_key_saved", "Key für {provider} hinterlegt und verteilt.", {
            provider,
          }),
        );
        await reload();
        return true;
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.llm_key_failed", "Key konnte nicht gespeichert werden.")));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [reload, t],
  );

  /** `DELETE /api/provider-keys/{provider}` — the caller must confirm first. */
  const revokeKey = useCallback(
    async (provider: string): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        await apiFetch(providerKeyApi(provider), { method: "DELETE" });
        setNotice(t("view.settings.llm_key_revoked", "Key für {provider} widerrufen.", { provider }));
        await reload();
        return true;
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.llm_key_revoke_failed", "Key konnte nicht widerrufen werden.")));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [reload, t],
  );

  /** `POST /api/provider-keys/omniroute/scope` — scope + model + base URL, never a key. */
  const setOmniRouteScope = useCallback(
    async (scope: string, baseUrl: string): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        await apiFetch(OMNIROUTE_SCOPE_API, {
          method: "POST",
          body: { scope, base_url: baseUrl.trim() || DEFAULT_OMNIROUTE_BASE_URL },
        });
        setNotice(t("view.settings.llm_scope_saved", "OmniRoute-Scope gespeichert."));
        await reload();
        return true;
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.llm_scope_failed", "Scope konnte nicht gespeichert werden.")));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [reload, t],
  );

  /**
   * `POST /api/llm-providers/test-connection`.
   * For `provider:"local"` the server enforces an SSRF allowlist and answers
   * `available:false` with `error_code:"SSRF_BLOCKED"` inside a 200 — status is
   * `ok`, so the error has to be read from `result`, not from the envelope.
   */
  const testConnection = useCallback(
    async (provider: string, url: string, apiKey?: string) => {
      setTesting(true);
      setError(null);
      setTestResult(null);
      try {
        const res = await apiFetch<ConnectionTestResponse>(LLM_TEST_CONNECTION_API, {
          method: "POST",
          body: {
            provider: provider || "local",
            url: url.trim(),
            api_key: apiKey?.trim() || null,
          },
        });
        setTestResult(
          res.result ?? {
            available: false,
            latency_ms: 0,
            models: [],
            error: res.message ?? t("view.settings.llm_test_failed", "Verbindungstest fehlgeschlagen."),
          },
        );
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.llm_test_failed", "Verbindungstest fehlgeschlagen.")));
      } finally {
        setTesting(false);
      }
    },
    [t],
  );

  const activeProviderEntry = useMemo(
    () => providers.find((p) => p.id === activeProvider) ?? null,
    [providers, activeProvider],
  );

  return {
    providers,
    keyEntries,
    activeProvider,
    activeProviderEntry,
    activeModel,
    draft,
    patchDraft,
    selectProvider,
    applySelection,
    saveKey,
    revokeKey,
    setOmniRouteScope,
    models,
    modelsDegraded,
    isLoadingModels,
    loadModels,
    testConnection,
    testResult,
    isLoading,
    isSaving,
    isTesting,
    error,
    dismissError: () => setError(null),
    notice,
    dismissNotice: () => setNotice(null),
    reload,
  };
}

export type UseLlmProviders = ReturnType<typeof useLlmProviders>;

export type { LlmProvider, ProviderKeyEntry };
