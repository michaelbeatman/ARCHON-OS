import { useCallback, useEffect, useRef, useState } from "react";
import {
  apiFetch,
  type ApiKeyCreateRequest,
  type ApiKeyRecord,
  type ApiKeyRevokeResponse,
  type ApiKeyScopesResponse,
  type ApiKeyWriteResponse,
  type ApiKeyScopeDef,
  type ApiKeysResponse,
  type OmniRouteScopeRequest,
  type OmniRouteScopeResponse,
  type ProviderKeyEntry,
  type ProviderKeyRevokeResponse,
  type ProviderKeySetResponse,
  type ProviderKeysResponse,
} from "@/lib/api";
import {
  KEYS_API,
  PROVIDER_KEYS_API,
  classifyError,
  type CredentialsError,
} from "@/views/credentials/shared";

export interface UseCredentialsResult {
  keys: ApiKeyRecord[];
  providerKeys: ProviderKeyEntry[];
  scopes: ApiKeyScopeDef[];
  loading: boolean;
  refreshing: boolean;
  keysError: CredentialsError | null;
  providerError: CredentialsError | null;
  reload: (background?: boolean) => Promise<void>;
  createKey: (payload: ApiKeyCreateRequest) => Promise<string | null>;
  rotateKey: (keyId: string) => Promise<string | null>;
  revokeKey: (keyId: string) => Promise<void>;
  setProviderKey: (provider: string, keyValue: string) => Promise<void>;
  revokeProviderKey: (provider: string) => Promise<void>;
  setOmniRouteScope: (payload: OmniRouteScopeRequest) => Promise<void>;
}

/**
 * Loads the three read endpoints in parallel, mirroring the legacy
 * `Promise.all([loadScopes(), loadIncoming(), loadProviders()])`.
 *
 * They are tracked separately on purpose: a missing scope catalogue must not
 * blank the key table, and a provider-keys failure must not hide the tokens.
 *
 * Mutations resolve to the fresh plaintext token *only* as a return value —
 * nothing is cached here, so the secret cannot outlive the one-time panel.
 */
export function useCredentials(): UseCredentialsResult {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [providerKeys, setProviderKeys] = useState<ProviderKeyEntry[]>([]);
  const [scopes, setScopes] = useState<ApiKeyScopeDef[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [keysError, setKeysError] = useState<CredentialsError | null>(null);
  const [providerError, setProviderError] = useState<CredentialsError | null>(null);

  /** Guards against a slow earlier load overwriting a newer response. */
  const requestSeq = useRef<number>(0);

  const load = useCallback(async (background = false) => {
    const seq = ++requestSeq.current;
    if (background) setRefreshing(true);
    else setLoading(true);

    const [scopesResult, keysResult, providersResult] = await Promise.allSettled([
      apiFetch<ApiKeyScopesResponse>(`${KEYS_API}/scopes`),
      apiFetch<ApiKeysResponse>(KEYS_API),
      apiFetch<ProviderKeysResponse>(PROVIDER_KEYS_API),
    ]);

    if (seq !== requestSeq.current) return;

    // The catalogue is optional: an empty list only means the create form falls
    // back to the four known scopes.
    if (scopesResult.status === "fulfilled") {
      setScopes(scopesResult.value?.scopes ?? []);
    }

    if (keysResult.status === "fulfilled") {
      setKeys(keysResult.value?.keys ?? []);
      setKeysError(null);
    } else {
      setKeysError(classifyError(keysResult.reason));
    }

    if (providersResult.status === "fulfilled") {
      setProviderKeys(providersResult.value?.provider_keys ?? []);
      setProviderError(null);
    } else {
      setProviderError(classifyError(providersResult.reason));
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Refreshes only the key table after a create/rotate/revoke. */
  const refreshKeys = useCallback(async () => {
    try {
      const data = await apiFetch<ApiKeysResponse>(KEYS_API);
      setKeys(data?.keys ?? []);
      setKeysError(null);
    } catch (err) {
      setKeysError(classifyError(err));
    }
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      const data = await apiFetch<ProviderKeysResponse>(PROVIDER_KEYS_API);
      setProviderKeys(data?.provider_keys ?? []);
      setProviderError(null);
    } catch (err) {
      setProviderError(classifyError(err));
    }
  }, []);

  const createKey = useCallback(
    async (payload: ApiKeyCreateRequest): Promise<string | null> => {
      const data = await apiFetch<ApiKeyWriteResponse>(KEYS_API, { method: "POST", body: payload });
      await refreshKeys();
      // Returned, never stored — the caller shows it exactly once.
      return data?.result?.raw_token ?? null;
    },
    [refreshKeys],
  );

  const rotateKey = useCallback(
    async (keyId: string): Promise<string | null> => {
      const data = await apiFetch<ApiKeyWriteResponse>(
        `${KEYS_API}/${encodeURIComponent(keyId)}/rotate`,
        { method: "POST", body: {} },
      );
      await refreshKeys();
      return data?.result?.raw_token ?? null;
    },
    [refreshKeys],
  );

  const revokeKey = useCallback(
    async (keyId: string): Promise<void> => {
      await apiFetch<ApiKeyRevokeResponse>(`${KEYS_API}/${encodeURIComponent(keyId)}/revoke`, {
        method: "POST",
        body: {},
      });
      await refreshKeys();
    },
    [refreshKeys],
  );

  const setProviderKey = useCallback(
    async (provider: string, keyValue: string): Promise<void> => {
      await apiFetch<ProviderKeySetResponse>(`${PROVIDER_KEYS_API}/${encodeURIComponent(provider)}`, {
        method: "POST",
        body: { key_value: keyValue },
      });
      await refreshProviders();
    },
    [refreshProviders],
  );

  const revokeProviderKey = useCallback(
    async (provider: string): Promise<void> => {
      await apiFetch<ProviderKeyRevokeResponse>(
        `${PROVIDER_KEYS_API}/${encodeURIComponent(provider)}`,
        { method: "DELETE" },
      );
      await refreshProviders();
    },
    [refreshProviders],
  );

  const setOmniRouteScope = useCallback(
    async (payload: OmniRouteScopeRequest): Promise<void> => {
      await apiFetch<OmniRouteScopeResponse>(`${PROVIDER_KEYS_API}/omniroute/scope`, {
        method: "POST",
        body: payload,
      });
      await refreshProviders();
    },
    [refreshProviders],
  );

  return {
    keys,
    providerKeys,
    scopes,
    loading,
    refreshing,
    keysError,
    providerError,
    reload: load,
    createKey,
    rotateKey,
    revokeKey,
    setProviderKey,
    revokeProviderKey,
    setOmniRouteScope,
  };
}
