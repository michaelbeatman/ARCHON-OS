/* Tab 1 — Allgemein.
 *
 * `archon/routers/core_settings.py`:
 *   GET  /api/settings       → {gateway_url, workspace_dir, jev, memory, email_guard, validate}
 *                              No auth check on the plain path; with a
 *                              session/csrf header it forwards to Hermes after
 *                              `require_admin_or_503`.
 *   POST /api/settings       → admin only (`require_admin_or_503` → 503).
 *                              Body is `{"settings": {...}}`; `extra="forbid"`
 *                              outside `settings`, and the merge is SHALLOW.
 *   GET  /api/ticker         → {entries: string[]}
 *   POST /api/ticker/clear   → {status: "cleared"} (no auth check)
 *
 * Only `gateway_url` is editable here: the nested blocks (jev, memory,
 * email_guard, validate) belong to other tabs, and because the merge is
 * shallow, sending them would rewrite disk state the user never saw.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  SETTINGS_API,
  TICKER_API,
  TICKER_CLEAR_API,
  toSettingsError,
  type SettingsError,
  type SettingsResponse,
  type TickerResponse,
} from "./shared";

export interface UseGeneralSettings {
  /** Server state, as last loaded (never mutated locally). */
  settings: SettingsResponse | null;
  gatewayUrl: string;
  setGatewayUrl: (value: string) => void;
  /** `gateway_url` differs from the loaded value. */
  isDirty: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: SettingsError | null;
  notice: string | null;
  dismissNotice: () => void;
  reload: () => Promise<void>;
  save: () => Promise<boolean>;

  ticker: string[];
  isTickerLoading: boolean;
  isTickerClearing: boolean;
  tickerError: SettingsError | null;
  reloadTicker: () => Promise<void>;
  clearTicker: () => Promise<boolean>;
}

export function useGeneralSettings(): UseGeneralSettings {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [gatewayUrl, setGatewayUrl] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [ticker, setTicker] = useState<string[]>([]);
  const [isTickerLoading, setIsTickerLoading] = useState(true);
  const [isTickerClearing, setIsTickerClearing] = useState(false);
  const [tickerError, setTickerError] = useState<SettingsError | null>(null);

  const requestRef = useRef(0);

  const reload = useCallback(async () => {
    const ticket = ++requestRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SettingsResponse>(SETTINGS_API);
      if (ticket !== requestRef.current) return;
      setSettings(data ?? null);
      setGatewayUrl(typeof data?.gateway_url === "string" ? data.gateway_url : "");
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setError(toSettingsError(err, "Einstellungen konnten nicht geladen werden."));
      setSettings(null);
    } finally {
      if (ticket === requestRef.current) setIsLoading(false);
    }
  }, []);

  const reloadTicker = useCallback(async () => {
    setIsTickerLoading(true);
    setTickerError(null);
    try {
      const data = await apiFetch<TickerResponse>(TICKER_API);
      setTicker(Array.isArray(data?.entries) ? data.entries : []);
    } catch (err) {
      setTickerError(toSettingsError(err, "Ticker konnte nicht geladen werden."));
      setTicker([]);
    } finally {
      setIsTickerLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    void reloadTicker();
  }, [reload, reloadTicker]);

  const stored = typeof settings?.gateway_url === "string" ? settings.gateway_url : "";
  const isDirty = gatewayUrl.trim() !== stored.trim();

  const save = useCallback(async () => {
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      // Shallow merge on the server: send exactly the key that changed.
      await apiFetch<{ status?: string }>(SETTINGS_API, {
        method: "POST",
        body: { settings: { gateway_url: gatewayUrl.trim() } },
      });
      setSettings((prev) => (prev ? { ...prev, gateway_url: gatewayUrl.trim() } : prev));
      setNotice("Einstellungen gespeichert.");
      return true;
    } catch (err) {
      setError(toSettingsError(err, "Einstellungen konnten nicht gespeichert werden."));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [gatewayUrl]);

  const clearTicker = useCallback(async () => {
    setIsTickerClearing(true);
    setTickerError(null);
    try {
      await apiFetch<{ status?: string }>(TICKER_CLEAR_API, { method: "POST" });
      setTicker([]);
      setNotice("Ticker geleert.");
      return true;
    } catch (err) {
      setTickerError(toSettingsError(err, "Ticker konnte nicht geleert werden."));
      return false;
    } finally {
      setIsTickerClearing(false);
    }
  }, []);

  return {
    settings,
    gatewayUrl,
    setGatewayUrl,
    isDirty,
    isLoading,
    isSaving,
    error,
    notice,
    dismissNotice: () => setNotice(null),
    reload,
    save,
    ticker,
    isTickerLoading,
    isTickerClearing,
    tickerError,
    reloadTicker,
    clearTicker,
  };
}
