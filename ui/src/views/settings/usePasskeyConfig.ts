/* Passkey / WebAuthn state for the Auth & Passkey tab.
 *
 * Split out of `useAuthPasskey` to keep both hooks inside the file budget.
 * Contracts from `archon/routers/auth.py`:
 *   GET    /api/auth/passkey/config?user_id=   → {enabled, scope, categories, credentials, has_credentials}
 *   POST   /api/auth/passkey/config            → disabling may need `x-passkey-proof` (403 otherwise)
 *   POST   /api/auth/passkey/register/options  → {options}
 *   POST   /api/auth/passkey/register/verify   → config; extra passkey needs a proof (403)
 *   DELETE /api/auth/passkey/credentials/{id}  → proof needed while HITL is enforced (403)
 *   POST   /api/auth/passkey/hitl/{options,verify} → single-use proof token
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { requirePasskeyProof, registerPasskey } from "./webauthn";
import {
  PASSKEY_CONFIG_API,
  passkeyCredentialApi,
  toSettingsError,
  type PasskeyConfig,
  type PasskeyConfigPayload,
  type PasskeyScope,
  type SettingsError,
} from "./shared";

/** Mirrors the server defaults when a key is missing from the response. */
const EMPTY_PASSKEY_CONFIG: PasskeyConfig = {
  enabled: false,
  scope: "all",
  categories: {},
  credentials: [],
  has_credentials: false,
};

export interface UsePasskeyConfig {
  config: PasskeyConfig;
  /** Effective target user: the admin selection, else the session actor. */
  targetUserId: string;
  setTargetUserId: (userId: string) => void;
  isLoading: boolean;
  /** False until the server answered: "no passkey" must never be shown for "could not load". */
  isLoaded: boolean;
  isSaving: boolean;
  error: SettingsError | null;
  message: string | null;
  dismissMessage: () => void;
  reload: () => Promise<void>;
  save: (enabled: boolean, scope: PasskeyScope, categories: Record<string, boolean>) => Promise<boolean>;
  addPasskey: (label: string) => Promise<boolean>;
  removePasskey: (credentialId: string) => Promise<boolean>;
  testPasskey: () => Promise<boolean>;
}

/** Browser lehnt RP-IDs ab, die nicht zur Origin passen (v. a. IP-Hosts). */
function friendlyPasskeyError(err: unknown): unknown {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const isDomSecurity = err instanceof DOMException && err.name === "SecurityError";
  if (isDomSecurity || /invalid domain|not a valid domain/i.test(msg)) {
    const host = typeof window !== "undefined" ? window.location.hostname : "?";
    return new Error(
      `Die Seite wurde über „${host}“ geöffnet — WebAuthn akzeptiert diese Host-Form als RP-Domain nicht. Bitte die UI über http://localhost:8501 öffnen (nicht über 127.0.0.1 oder eine IP-Adresse) und es erneut versuchen.`,
    );
  }
  return err;
}

export function usePasskeyConfig(sessionUserId: string, sessionUserName: string): UsePasskeyConfig {
  const [config, setConfig] = useState<PasskeyConfig>(EMPTY_PASSKEY_CONFIG);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const targetUserId = useMemo(
    () => selectedUserId || sessionUserId,
    [selectedUserId, sessionUserId],
  );

  const credentialCount = (config.credentials ?? []).length;

  const reload = useCallback(async () => {
    if (!targetUserId) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<PasskeyConfig>(
        `${PASSKEY_CONFIG_API}?user_id=${encodeURIComponent(targetUserId)}`,
      );
      setConfig({ ...EMPTY_PASSKEY_CONFIG, ...data });
      setIsLoaded(true);
    } catch (err) {
      setIsLoaded(false);
      setError(toSettingsError(friendlyPasskeyError(err), "Passkey-Konfiguration konnte nicht geladen werden."));
      setConfig(EMPTY_PASSKEY_CONFIG);
    } finally {
      setIsLoading(false);
    }
  }, [targetUserId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const save = useCallback(
    async (enabled: boolean, scope: PasskeyScope, categories: Record<string, boolean>) => {
      if (!targetUserId) return false;
      setIsSaving(true);
      setError(null);
      setMessage(null);
      try {
        // Turning HITL off is itself critical: with stored credentials the
        // backend only accepts the change with a bound proof header.
        let proofToken: string | null = null;
        if (!enabled && credentialCount > 0) {
          const proof = await requirePasskeyProof(
            targetUserId,
            "system",
            "Passkey-HITL deaktivieren",
            targetUserId,
          );
          proofToken = proof.proofToken;
        }
        const payload: PasskeyConfigPayload = { user_id: targetUserId, enabled, scope, categories };
        const data = await apiFetch<PasskeyConfig>(PASSKEY_CONFIG_API, {
          method: "POST",
          body: payload,
          headers: proofToken ? { "x-passkey-proof": proofToken } : undefined,
        });
        setConfig({ ...EMPTY_PASSKEY_CONFIG, ...data });
        setMessage("Passkey-Einstellungen gespeichert.");
        return true;
      } catch (err) {
        setError(toSettingsError(friendlyPasskeyError(err), "Passkey-Einstellungen konnten nicht gespeichert werden."));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [credentialCount, targetUserId],
  );

  const addPasskey = useCallback(
    async (label: string) => {
      if (!targetUserId) return false;
      setIsSaving(true);
      setError(null);
      setMessage(null);
      try {
        // A *further* passkey is protected once one already exists.
        let proofToken: string | undefined;
        if (credentialCount > 0) {
          const proof = await requirePasskeyProof(
            targetUserId,
            "system",
            "Weiteren Passkey registrieren",
            targetUserId,
          );
          proofToken = proof.proofToken ?? undefined;
        }
        const data = await registerPasskey(
          targetUserId,
          sessionUserName || targetUserId,
          label,
          proofToken,
        );
        setConfig({ ...EMPTY_PASSKEY_CONFIG, ...data });
        setMessage(`Passkey „${label}“ registriert.`);
        return true;
      } catch (err) {
        setError(toSettingsError(friendlyPasskeyError(err), "Passkey konnte nicht registriert werden."));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [credentialCount, sessionUserName, targetUserId],
  );

  const removePasskey = useCallback(
    async (credentialId: string) => {
      if (!targetUserId) return false;
      setIsSaving(true);
      setError(null);
      setMessage(null);
      try {
        let proofToken: string | null = null;
        if (config.enabled) {
          const proof = await requirePasskeyProof(
            targetUserId,
            "system",
            "Passkey entfernen",
            `${targetUserId}:${credentialId}`,
          );
          proofToken = proof.proofToken;
        }
        const data = await apiFetch<PasskeyConfig>(passkeyCredentialApi(credentialId, targetUserId), {
          method: "DELETE",
          headers: proofToken ? { "x-passkey-proof": proofToken } : undefined,
        });
        setConfig({ ...EMPTY_PASSKEY_CONFIG, ...data });
        setMessage("Passkey entfernt.");
        return true;
      } catch (err) {
        setError(toSettingsError(friendlyPasskeyError(err), "Passkey konnte nicht entfernt werden."));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [config.enabled, targetUserId],
  );

  /** `force`: the probe always runs the real ceremony, even while the requirement is switched off. */
  const testPasskey = useCallback(async () => {
    // Without a stored passkey the panel disables the button and says why.
    if (!targetUserId || credentialCount === 0) return false;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const proof = await requirePasskeyProof(
        targetUserId,
        "all",
        "Passkey-Testfreigabe",
        targetUserId,
        true,
      );
      if (!proof.required || !proof.proofToken) {
        throw new Error("Der Server hat keine Passkey-Prüfung durchgeführt. Der Test zählt nicht.");
      }
      setMessage("Testfreigabe erfolgreich — der Passkey wurde akzeptiert.");
      return true;
    } catch (err) {
      setError(toSettingsError(friendlyPasskeyError(err), "Passkey-Test fehlgeschlagen."));
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [credentialCount, targetUserId]);

  return {
    config,
    targetUserId,
    setTargetUserId: setSelectedUserId,
    isLoading,
    isLoaded,
    isSaving,
    error,
    message,
    dismissMessage: () => setMessage(null),
    reload,
    save,
    addPasskey,
    removePasskey,
    testPasskey,
  };
}
