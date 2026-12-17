import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  type AgentProfile,
  type AgentProfileAvatarResponse,
  type AgentProfileDeleteResponse,
  type AgentProfileFavoriteResponse,
  type AgentProfileListResponse,
  type AgentProfileModelResponse,
  type AgentProfileSaveResponse,
  type AgentProfileStatusResponse,
} from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";
import type { GateNotice } from "@/views/profiles/Feedback";
import {
  ACTION_TIMEOUT_MS,
  AVATAR_TIMEOUT_MS,
  LIST_TIMEOUT_MS,
  MARKETPLACE_ASSIGN_API,
  MODELS_TIMEOUT_MS,
  MODELS_API,
  PROFILES_API,
  countProfiles,
  profilePrompt,
  type ProfileStatus,
} from "@/views/profiles/shared";

/** Ergebnis eines Schreibvorgangs — Erfolg, Gate oder Fehler. */
export interface ActionResult {
  ok: boolean;
  message?: string;
  gate?: GateNotice;
}

export interface SaveProfilePayload {
  id: string;
  name: string;
  person_name: string;
  callsign?: string;
  category: string;
  model: string;
  provider: string;
  reasoning_level: string;
  status: ProfileStatus;
  description?: string;
  tools: string[];
  skills: string[];
  prompt: string;
  avatar?: string;
  is_favorite: boolean;
}

export interface AgentProfilesController {
  profiles: AgentProfile[];
  models: string[];
  selectedId: string | null;
  selected: AgentProfile | null;

  loading: boolean;
  refreshing: boolean;
  loadError: ProfileError | null;
  modelsError: ProfileError | null;

  /** Zuletzt erfolgreich abgeschlossene Aktion (fuer den gruenen Banner). */
  notice: string | null;
  /** Zuletzt fehlgeschlagene Aktion. */
  actionError: ProfileError | null;
  /** Offenes Owner-Gate (Rechte-Erweiterung oder Loeschung). */
  gate: GateNotice | null;
  /** true, solange irgendeine Mutation laeuft. */
  busy: boolean;

  counts: ReturnType<typeof countProfiles>;

  select: (profileId: string | null) => void;
  reload: (background?: boolean) => Promise<void>;

  save: (payload: SaveProfilePayload) => Promise<ActionResult>;
  /** Leerer Draft (`custom_agent_<ts>`) wie im Capture-Nativpfad (Paket 5a). */
  createDraft: () => void;
  /** Tool-/Skill-Liste eines Profils patchen (Voll-Payload, Gate via save). */
  patchToolsSkills: (profile: AgentProfile, patch: { tools?: string[]; skills?: string[] }) => Promise<ActionResult>;
  /** Skill über den Marketplace-Assign-Endpunkt zuweisen (422/500 ehrlich). */
  assignSkill: (profileId: string, skillName: string) => Promise<ActionResult>;
  setStatus: (profileId: string, status: ProfileStatus) => Promise<ActionResult>;
  setFavorite: (profileId: string, next: boolean) => Promise<ActionResult>;
  setModel: (profileId: string, provider: string, model: string, reasoningLevel?: string) => Promise<ActionResult>;
  uploadAvatar: (profileId: string, dataUrl: string) => Promise<ActionResult>;
  remove: (profileId: string) => Promise<ActionResult>;

  dismissNotice: () => void;
  dismissError: () => void;
  dismissGate: () => void;
}

/**
 * Laedt die Profilliste und den Modellkatalog, kapselt alle Mutationen.
 *
 * Bewusste Entscheidungen:
 * - Liste und Modelle werden getrennt gefuehrt: ein leerer Modellkatalog
 *   (Provider-Config nicht lesbar) darf den Kader nicht blockieren.
 * - `pending_owner_approval` ist KEIN Fehler, sondern ein `gate`. Es landet
 *   deshalb in einem eigenen Kanal und nicht in `actionError`.
 * - Nach jeder erfolgreichen Mutation wird im Hintergrund neu geladen, weil
 *   der Server Cache und SSOT selbst fortschreibt — das UI raet nichts.
 */
export function useAgentProfiles(): AgentProfilesController {
  const [profiles, setProfiles] = useState<AgentProfile[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftProfile, setDraftProfile] = useState<AgentProfile | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<ProfileError | null>(null);
  const [modelsError, setModelsError] = useState<ProfileError | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ProfileError | null>(null);
  const [gate, setGate] = useState<GateNotice | null>(null);
  const [busy, setBusy] = useState(false);

  /** Verhindert, dass eine langsame Antwort eine neuere ueberschreibt. */
  const requestSeq = useRef(0);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async (background = false) => {
    const seq = ++requestSeq.current;
    if (background) setRefreshing(true);
    else setLoading(true);

    const [listResult, modelsResult] = await Promise.allSettled([
      apiFetch<AgentProfileListResponse>(PROFILES_API, { timeoutMs: LIST_TIMEOUT_MS }),
      apiFetch<string[]>(MODELS_API, { timeoutMs: MODELS_TIMEOUT_MS }),
    ]);

    if (!aliveRef.current || seq !== requestSeq.current) return;

    if (listResult.status === "fulfilled") {
      const list = Array.isArray(listResult.value) ? listResult.value : [];
      setProfiles(list);
      setLoadError(null);
      // Auswahl erhalten, sonst auf das erste Profil fallen.
      setSelectedId((current) => {
        if (current && list.some((p) => p.id === current)) return current;
        return list[0]?.id ?? null;
      });
    } else if (!isAbort(listResult.reason)) {
      setLoadError(describeError(listResult.reason));
    }

    if (modelsResult.status === "fulfilled") {
      const raw = modelsResult.value;
      setModels(Array.isArray(raw) ? raw.filter((m): m is string => typeof m === "string") : []);
      setModelsError(null);
    } else if (!isAbort(modelsResult.reason)) {
      setModelsError(describeError(modelsResult.reason));
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const reload = useCallback((background = true) => load(background), [load]);

  /** Gemeinsamer Rahmen fuer alle Mutationen: busy-Flag, Fehler, Reload. */
  const run = useCallback(
    async (
      task: () => Promise<ActionResult>,
      successMessage?: string,
    ): Promise<ActionResult> => {
      setBusy(true);
      setActionError(null);
      setNotice(null);
      try {
        const result = await task();
        if (!aliveRef.current) return result;
        if (result.gate) {
          setGate(result.gate);
        } else if (result.ok) {
          if (successMessage) setNotice(successMessage);
          await load(true);
        }
        return result;
      } catch (error) {
        if (!aliveRef.current) return { ok: false };
        if (!isAbort(error)) setActionError(describeError(error));
        return { ok: false };
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    },
    [load],
  );

  const save = useCallback(
    (payload: SaveProfilePayload) =>
      run(async () => {
        const response = await apiFetch<AgentProfileSaveResponse>(PROFILES_API, {
          method: "POST",
          body: payload,
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        const status = response.status ?? "";
        if (status === "pending_owner_approval") {
          return {
            ok: false,
            gate: { kind: "tools", gateId: response.gate_id, message: response.message },
          };
        }
        if (status === "eval_gate_failed") {
          // Kein Gate, aber auch kein Erfolg: der Server hat das Profil
          // bewusst NICHT aktiviert. Das muss als Fehler sichtbar sein —
          // ein stiller `ok:false` waere hier ein Scheinerfolg.
          setActionError({
            kind: "invalid",
            status: 0,
            message: response.message || "Eval-Gate nicht bestanden — Profil wurde nicht aktiviert.",
            code: "eval_gate_failed",
          });
          return { ok: false, message: response.message };
        }
        setSelectedId(payload.id);
        setDraftProfile((cur) => (cur && cur.id === payload.id ? null : cur));
        return { ok: true, message: response.message };
      }, "Profil gespeichert."),
    [run],
  );

  const setStatus = useCallback(
    (profileId: string, status: ProfileStatus) =>
      run(async () => {
        const response = await apiFetch<AgentProfileStatusResponse>(
          `${PROFILES_API}/${encodeURIComponent(profileId)}/status`,
          { method: "POST", body: { status }, timeoutMs: ACTION_TIMEOUT_MS },
        );
        if (response.status === "success") {
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === profileId ? { ...p, status, runtime_status: status } : p,
            ),
          );
        }
        return { ok: response.status === "success", message: response.message };
      }, "Status aktualisiert."),
    [run],
  );

  const setFavorite = useCallback(
    (profileId: string, next: boolean) =>
      run(async () => {
        // `is_fav` geht als Query-Parameter, nicht im Body (Router-Signatur).
        const url = `${PROFILES_API}/${encodeURIComponent(profileId)}/favorite?is_fav=${next ? "true" : "false"}`;
        const response = await apiFetch<AgentProfileFavoriteResponse>(url, {
          method: "POST",
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        return { ok: response.status === "success" };
      }),
    [run],
  );

  const setModel = useCallback(
    (profileId: string, provider: string, model: string, reasoningLevel?: string) =>
      run(async () => {
        const response = await apiFetch<AgentProfileModelResponse>(
          `${PROFILES_API}/${encodeURIComponent(profileId)}/model`,
          {
            method: "POST",
            body: { provider, model, reasoning_level: reasoningLevel ?? null },
            timeoutMs: ACTION_TIMEOUT_MS,
          },
        );
        // Router antwortet hier mit "ok" statt "success".
        return { ok: response.status === "ok" || response.status === "success", message: response.message };
      }, "Modell gesetzt."),
    [run],
  );

  const uploadAvatar = useCallback(
    (profileId: string, dataUrl: string) =>
      run(async () => {
        // Endpoint nimmt JSON mit data:image/... — NICHT multipart. Der Server
        // lehnt alles ab, was nicht mit "data:image" beginnt (HTTP 400).
        const response = await apiFetch<AgentProfileAvatarResponse>(
          `${PROFILES_API}/${encodeURIComponent(profileId)}/avatar`,
          { method: "POST", body: { image: dataUrl }, timeoutMs: AVATAR_TIMEOUT_MS },
        );
        if (response.status === "success" && response.avatar_url) {
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === profileId
                ? { ...p, avatar: response.avatar_url, avatar_url: response.avatar_url }
                : p,
            ),
          );
        }
        return { ok: response.status === "success", message: response.avatar_url };
      }, "Avatar gespeichert."),
    [run],
  );

  const remove = useCallback(
    (profileId: string) =>
      run(async () => {
        const response = await apiFetch<AgentProfileDeleteResponse>(
          `${PROFILES_API}/${encodeURIComponent(profileId)}`,
          { method: "DELETE", timeoutMs: ACTION_TIMEOUT_MS },
        );
        if (response.status === "pending_owner_approval") {
          return {
            ok: false,
            gate: { kind: "delete", gateId: response.gate_id, message: response.message },
          };
        }
        setSelectedId(null);
        return { ok: response.status === "success", message: response.message };
      }, "Profil archiviert und entfernt."),
    [run],
  );

  const counts = useMemo(() => countProfiles(profiles), [profiles]);

  const selected = useMemo(
    () =>
      profiles.find((p) => p.id === selectedId) ??
      (draftProfile && draftProfile.id === selectedId ? draftProfile : null),
    [profiles, selectedId, draftProfile],
  );

  const select = useCallback((profileId: string | null) => {
    setSelectedId(profileId);
    setDraftProfile((cur) => (cur && cur.id === profileId ? cur : null));
    setActionError(null);
    setNotice(null);
  }, []);

  const createDraft = useCallback(() => {
    const id = `custom_agent_${Date.now()}`;
    const draft: AgentProfile = {
      id,
      name: "",
      person_name: "",
      callsign: "",
      category: "",
      description: "",
      prompt: "",
      system_prompt: "",
      skills: [],
      tools: [],
      provider: "omniroute",
      model: "",
      reasoning_level: "high",
      status: "active",
      is_favorite: false,
    };
    setDraftProfile(draft);
    setSelectedId(id);
    setActionError(null);
    setNotice(null);
    setGate(null);
  }, []);

  /**
   * Tool-/Skill-Liste patchen: Voll-Payload aus dem Bestand (Spec §3.6 —
   * sonst leert `POST /profiles` unbekannte Felder). Neue Tool-IDs lösen
   * serverseitig das Owner-Gate aus (kommt als `gate` aus `save` zurück).
   */
  const patchToolsSkills = useCallback(
    (profile: AgentProfile, patch: { tools?: string[]; skills?: string[] }) => {
      const payload: SaveProfilePayload = {
        id: profile.id,
        name: profile.name ?? "",
        callsign: profile.callsign ?? "",
        person_name: profile.person_name ?? "",
        category: profile.category ?? "",
        model: profile.model ?? "",
        provider: profile.provider ?? "omniroute",
        reasoning_level: profile.reasoning_level ?? "high",
        status: (profile.status as ProfileStatus) ?? "active",
        description: profile.description ?? "",
        tools: [...(patch.tools ?? profile.tools ?? [])],
        skills: [...(patch.skills ?? profile.skills ?? [])],
        prompt: profilePrompt(profile),
        avatar: profile.avatar ?? profile.avatar_url ?? "",
        is_favorite: Boolean(profile.is_favorite),
      };
      return save(payload);
    },
    [save],
  );

  const assignSkill = useCallback(
    (profileId: string, skillName: string) =>
      run(async () => {
        try {
          const response = await apiFetch<{ status?: string; assigned_skill?: string; message?: string }>(
            MARKETPLACE_ASSIGN_API,
            {
              method: "POST",
              body: { profile_id: profileId, skill_name: skillName },
              timeoutMs: ACTION_TIMEOUT_MS,
            },
          );
          return { ok: response.status === "success", message: response.message };
        } catch (error) {
          // 500 nach bereits erfolgtem Save ist möglich (kein Rollback,
          // Spec §3.7): Zustand neu laden statt pauschal „fehlgeschlagen“.
          const status = (error as { status?: number })?.status;
          if (status === 500) {
            void load(true);
            setNotice(
              `Zuweisung evtl. bereits gespeichert (Server-Fehler 500) — Profilstand wurde neu geladen. Bitte Zuweisung prüfen.`,
            );
            return { ok: false };
          }
          throw error;
        }
      }, "Skill zugewiesen."),
    [load, run],
  );

  return {
    profiles,
    models,
    selectedId,
    selected,
    loading,
    refreshing,
    loadError,
    modelsError,
    notice,
    actionError,
    gate,
    busy,
    counts,
    select,
    reload,
    save,
    setStatus,
    setFavorite,
    setModel,
    uploadAvatar,
    remove,
    dismissNotice: () => setNotice(null),
    dismissError: () => setActionError(null),
    dismissGate: () => setGate(null),
    createDraft,
    patchToolsSkills,
    assignSkill,
  };
}
