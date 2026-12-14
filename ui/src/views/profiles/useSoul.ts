/**
 * useSoul — SOUL-Datei + Modus-Pills eines Profils (Paket 5a, Spec §2.3/§3.1/§3.2).
 *
 * Fail-closed wie das Backend:
 * - Save: 422 `negative_scope_required` und 500 `SOUL_PIN_REFRESH_FAILED`
 *   werden NIE als „gespeichert" angezeigt (eigene Fehlertexte je Code).
 * - Modus-Wechsel pro Profil (`POST /api/v1/hermes/soul-mode` mit
 *   `agent_id`): erster Versuch ohne Pin; nur bei 403
 *   `SOUL_PIN_REFRESH_REQUIRED` geht der Pin-Bestätigungsdialog auf
 *   (`pinPending`), die Wiederholung läuft mit `refresh_soul_pin:true` +
 *   Guardrail-Notiz. Ablehnung setzt den ehrlichen Status
 *   „Abgebrochen (PIN-Refresh erforderlich)" — kein Teilzustand.
 *
 * Drafts werden pro Profil-ID gestasht (Remount-/Wechsel-sicher, §3.3).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";
import { SOUL_MODE_API, soulApi } from "@/views/profiles/shared";

export type SoulMode = "compact" | "pro" | "full";

export function normalizeSoulMode(value: unknown): SoulMode {
  return value === "full" || value === "pro" ? value : "compact";
}

export interface SoulMeta {
  mode: SoulMode;
  chars: number;
  fullChars: number;
  proChars: number;
  compactChars: number;
  filePath: string;
}

interface SoulGetResponse {
  status?: string;
  markdown?: string;
  file_path?: string;
  mode?: string;
  chars?: number;
  full_chars?: number;
  pro_chars?: number;
  compact_chars?: number;
}

const PIN_NOTE = "Owner-Bestätigung im Agentenkader (SOUL-Pill) nach Guardrail-Review";

export function useSoul(profileId: string | null) {
  const [markdown, setMarkdown] = useState("");
  const [draft, setDraft] = useState("");
  const [meta, setMeta] = useState<SoulMeta | null>(null);
  const [mode, setMode] = useState<SoulMode>("compact");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pinPending, setPinPending] = useState<SoulMode | null>(null);
  const [pinStatus, setPinStatus] = useState<string | null>(null);

  const draftsRef = useRef<Map<string, string>>(new Map());
  const prevIdRef = useRef<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SoulGetResponse>(soulApi(id), { timeoutMs: 30_000 });
      if (!aliveRef.current) return;
      const md = data?.markdown ?? "";
      setMarkdown(md);
      setDraft(draftsRef.current.get(id) ?? md);
      const m = normalizeSoulMode(data?.mode);
      setMode(m);
      setMeta({
        mode: m,
        chars: data?.chars ?? md.length,
        fullChars: data?.full_chars ?? 0,
        proChars: data?.pro_chars ?? 0,
        compactChars: data?.compact_chars ?? 0,
        filePath: data?.file_path ?? "",
      });
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
      setMarkdown("");
      setDraft(draftsRef.current.get(id) ?? "");
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const prev = prevIdRef.current;
    if (prev && prev !== profileId) draftsRef.current.set(prev, draft);
    prevIdRef.current = profileId;
    setNotice(null);
    setPinPending(null);
    setPinStatus(null);
    if (profileId) void load(profileId);
    else {
      setMarkdown("");
      setDraft("");
      setMeta(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, load]);

  const patchDraft = useCallback(
    (value: string) => {
      setDraft(value);
      if (profileId) draftsRef.current.set(profileId, value);
    },
    [profileId],
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!profileId || saving) return false;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ status?: string; pin_refreshed?: boolean; soul_sha256?: string }>(soulApi(profileId), {
        method: "POST",
        body: { markdown: draft },
        timeoutMs: 60_000,
      });
      if (!aliveRef.current) return false;
      setMarkdown(draft);
      setNotice(
        res?.pin_refreshed
          ? "SOUL gespeichert — EU-AI-Act-Pin wurde mit-refreshed."
          : "SOUL gespeichert.",
      );
      void load(profileId);
      return true;
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return false;
      const described = describeError(e);
      if (described.code === "negative_scope_required") {
        setError({
          ...described,
          message:
            "Negativblock fehlt: Die SOUL-Datei muss Marker und exakte Negative-Scope-Zeile dieses Profils enthalten (422). Datei unverändert.",
        });
      } else if (described.code === "SOUL_PIN_REFRESH_FAILED") {
        setError({
          ...described,
          message: "SOUL-Pin-Refresh fehlgeschlagen (500) — Save wurde zurückgerollt, Datei unverändert.",
        });
      } else {
        setError(described);
      }
      return false;
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  }, [draft, load, profileId, saving]);

  const applyModeSuccess = useCallback((next: SoulMode, agentMarkdown?: string) => {
    setMode(next);
    setPinPending(null);
    setPinStatus("Synchronisiert");
    setNotice(`SOUL-Modus synchronisiert: ${next}`);
    if (typeof agentMarkdown === "string" && agentMarkdown) {
      setMarkdown(agentMarkdown);
      setDraft(agentMarkdown);
      if (profileId) draftsRef.current.set(profileId, agentMarkdown);
    }
    window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
  }, [profileId]);

  const switchMode = useCallback(
    async (next: SoulMode, confirmed: boolean): Promise<boolean> => {
      if (!profileId || saving) return false;
      setSaving(true);
      setError(null);
      setPinStatus(null);
      try {
        const res = await apiFetch<{ status?: string; agent_markdown?: string; soul_mode?: string }>(SOUL_MODE_API, {
          method: "POST",
          body: {
            mode: next,
            agent_id: profileId,
            refresh_soul_pin: confirmed,
            guardrail_review_note: confirmed ? PIN_NOTE : "",
          },
          timeoutMs: 60_000,
        });
        if (!aliveRef.current) return false;
        applyModeSuccess(next, res?.agent_markdown);
        return true;
      } catch (e) {
        if (!aliveRef.current || isAbort(e)) return false;
        const described = describeError(e);
        if (!confirmed && described.status === 403 && described.code === "SOUL_PIN_REFRESH_REQUIRED") {
          // Nur dieser Fall öffnet den Bestätigungsdialog (§3.1 Schritt 2).
          setPinPending(next);
          return false;
        }
        setError(described);
        return false;
      } finally {
        if (aliveRef.current) setSaving(false);
      }
    },
    [applyModeSuccess, profileId, saving],
  );

  const confirmPin = useCallback(async () => {
    if (!pinPending) return;
    const next = pinPending;
    setPinPending(null);
    await switchMode(next, true);
  }, [pinPending, switchMode]);

  const cancelPin = useCallback(() => {
    setPinPending(null);
    setPinStatus("Abgebrochen (PIN-Refresh erforderlich)");
  }, []);

  const copyDraft = useCallback(async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(draft);
      setNotice("SOUL-Markdown in Zwischenablage kopiert.");
      return true;
    } catch {
      setError({ kind: "unknown", status: 0, message: "Kopieren nicht möglich (Browser-Berechtigung)." });
      return false;
    }
  }, [draft]);

  return {
    markdown,
    draft,
    meta,
    mode,
    loading,
    saving,
    error,
    notice,
    pinPending,
    pinStatus,
    patchDraft,
    save,
    switchMode,
    confirmPin,
    cancelPin,
    copyDraft,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
  };
}

export type SoulController = ReturnType<typeof useSoul>;
