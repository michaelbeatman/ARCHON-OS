import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import {
  isAbort,
  toChatError,
  type ChatAttachment,
  type ChatContext,
  type ChatError,
  type ChatMessage,
} from "@/components/chat";
import { getChatProfiles, type ChatProfile } from "@/views/chatProfiles";

import {
  CHAT_QUARANTINE_API,
  CHAT_SESSIONS_API,
  CHAT_UPLOAD_API,
  DEFAULT_UPLOAD_LIMIT_BYTES,
  HELP_ASK_API,
  HERMES_PROFILES_API,
  MODELS_API,
  MESSAGES_READ_TIMEOUT_MS,
  MODELS_READ_TIMEOUT_MS,
  PROVIDERS_API,
  PROFILES_READ_TIMEOUT_MS,
  RENAME_TIMEOUT_MS,
  SESSIONS_READ_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
  chatMessagesApi,
  chatRenameApi,
  profileSoulModeApi,
  type ChatMessagesResponse,
  type ChatMode,
  type ChatRenameResponse,
  type ChatSessionItem,
  type ChatSessionsResponse,
  type ChatUploadResponse,
} from "./shared";
import { runStreamTurn, withAttachmentNotice } from "./chatStream";
import { applySessionTitle, mapStoredMessages } from "./contracts";
import type { MasterChatController } from "./controllerTypes";
import {
  archiveSession,
  compactSession,
  deleteSession,
  fetchContext,
  fetchPrices,
  lookupPrice,
  type PriceEntry,
} from "./chatExtras";
import {
  clearRequestedAgent,
  latestChatOf,
  rememberedChat,
  rememberOpenChat,
  requestedAgent,
  sessionAgent,
  startChat,
} from "./agentChats";
import { newSessionId, nextId } from "./ids";

/**
 * Master-chat controller: sessions, messages, rename, upload, SSE turn —
 * plus the live-core parity layer ported from `MasterChatCore` (Paket 4b):
 * session-lokale Provider-/Modell-Overrides mit Preis-Lookup, SOUL-Modus
 * pro Profil, Quarantäne-Schalter, Kontext-Status + Kompaktieren (mit
 * `session_id`), Prompt-Optimize (`/api/help/ask`) und die
 * Inbox→MasterChat-Brücke (Event + sessionStorage-Pending, single-flight
 * über `streamingRef`; die Shell schaltet derweil auf den Chat-Tab).
 *
 * Responsibilities are split so this file stays a coordinator only:
 * - `shared.ts`      endpoints, timeouts and wire types
 * - `streamParser.ts` line buffer + frame → signal mapping (the SSE format)
 * - `chatStream.ts`   the turn itself: fetch, reader loop, payload building
 * - `contracts.ts`    wire shape → chat-kit shape (pure)
 *
 * Transport rules enforced here:
 * - `credentials: "include"` on every call, including the raw stream fetch
 *   (`apiFetch` cannot be used for the stream because it would buffer the body).
 * - one `AbortController` per turn; aborting is a *normal* outcome, never an error.
 */

export type { MasterChatController };

/** Provider-Ableitung aus der Modell-ID (wie `api_provider.infer_provider_from_model`). */
export function inferProviderFromModel(model: string): string {
  const m = (model || "").toLowerCase();
  if (m.startsWith("auto/") || m.startsWith("strict-free") || m.startsWith("free-tier")) return "omniroute";
  if (m.includes("/")) return m.split("/")[0] || "omniroute";
  return "omniroute";
}

// Modulweite Kurzzeit-Caches (30 s) gegen Refetch-Stürme bei Remounts — wie im Live-Kern.
const _TTL_MS = 30_000;
let _cachedProviders: { ts: number; data: string[] } | null = null;
let _cachedModels: { ts: number; data: string[] } | null = null;
let _cachedQuarantine: { ts: number; data: Record<string, boolean> } | null = null;

export function useMasterChat(initialMode: ChatMode = "direct"): MasterChatController {
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [profiles, setProfiles] = useState<ChatProfile[]>([]);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [allModels, setAllModels] = useState<string[]>([]);
  const [providers, setProviders] = useState<string[]>([]);
  const [priceMap, setPriceMap] = useState<Record<string, PriceEntry>>({});

  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [profileId, setProfileIdState] = useState(() => requestedAgent() ?? rememberedChat()?.agentId ?? "");
  const [providerOverride, setProviderOverride] = useState<string | null>(null);
  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [soulOverride, setSoulOverride] = useState<string | null>(null);
  const [quarantine, setQuarantine] = useState<Record<string, boolean>>({});
  const [ctx, setCtx] = useState<ChatContext | null>(null);
  const [mode, setMode] = useState<ChatMode>(initialMode);
  const [reasoning, setReasoning] = useState("mittel");

  const [error, setError] = useState<ChatError | null>(null);
  const [sessionError, setSessionError] = useState<ChatError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const aliveRef = useRef(true);
  const messagesSeqRef = useRef(0);
  /** Guards double-submits without depending on a possibly stale render. */
  const streamingRef = useRef(false);
  const lastTurnRef = useRef<{ text: string; attachments: ChatAttachment[] } | null>(null);
  const hydratedRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const appendSystem = useCallback((text: string) => {
    if (!aliveRef.current) return;
    setMessages((current) => [...current, { id: nextId("sys"), role: "system", content: text, createdAt: Date.now() }]);
  }, []);

  /* ---------------------------------------------------------------- reads */

  const loadSessions = useCallback(async (showLoading = true) => {
    if (showLoading) setSessionsLoading(true);
    setSessionError(null);
    try {
      const data = await apiFetch<ChatSessionsResponse>(CHAT_SESSIONS_API, {
        timeoutMs: SESSIONS_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current) return;
      setSessions(Array.isArray(data?.sessions) ? data.sessions : []);
    } catch (readError) {
      if (!aliveRef.current || isAbort(readError)) return;
      setSessionError(toChatError(readError));
      if (showLoading) setSessions([]);
    } finally {
      if (aliveRef.current && showLoading) setSessionsLoading(false);
    }
  }, []);

  const loadProfiles = useCallback(async () => {
    try {
      const list = await getChatProfiles();
      if (!aliveRef.current) return;
      setProfiles(list);
      setProfileIdState((current) => (list.some((entry) => entry.id === current) ? current : list[0]?.id || ""));
    } catch {
      if (aliveRef.current) setProfiles([]);
    } finally {
      if (aliveRef.current) setProfilesLoaded(true);
    }
  }, []);

  /** Voll-Reload nach SOUL-/Profil-Mutationen (Server-SSOT, wie Live-Kern). */
  const reloadProfilesFromApi = useCallback(async () => {
    try {
      const raw = await apiFetch<ChatProfile[]>(HERMES_PROFILES_API, { timeoutMs: PROFILES_READ_TIMEOUT_MS });
      if (!aliveRef.current || !Array.isArray(raw)) return;
      setProfiles(raw);
    } catch {
      /* Anzeige bleibt auf dem bisherigen Stand */
    }
  }, []);

  const loadProviders = useCallback(async () => {
    if (_cachedProviders && Date.now() - _cachedProviders.ts < _TTL_MS) {
      setProviders(_cachedProviders.data);
      return;
    }
    try {
      const data = await apiFetch<{ providers?: string[] }>(PROVIDERS_API, { timeoutMs: MODELS_READ_TIMEOUT_MS });
      if (!aliveRef.current) return;
      const list = Array.isArray(data?.providers) ? data.providers : [];
      _cachedProviders = { ts: Date.now(), data: list };
      setProviders(list);
    } catch {
      /* Picker bleibt leer — ehrlich statt erfundener Provider */
    }
  }, []);

  const loadPrices = useCallback(async (refresh = false): Promise<Record<string, PriceEntry> | null> => {
    const map = await fetchPrices(refresh);
    if (aliveRef.current && map) setPriceMap(map);
    return map;
  }, []);

  const loadModels = useCallback(async () => {
    if (_cachedModels && Date.now() - _cachedModels.ts < _TTL_MS) {
      setAllModels(_cachedModels.data);
      return;
    }
    try {
      const raw = await apiFetch<{ models?: string[] } | string[] | null>(MODELS_API, {
        timeoutMs: MODELS_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current) return;
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.models) ? raw.models : [];
      const clean = list.filter((id): id is string => typeof id === "string");
      _cachedModels = { ts: Date.now(), data: clean };
      setAllModels(clean);
    } catch {
      if (aliveRef.current) setAllModels([]);
    }
  }, []);

  const loadQuarantine = useCallback(async () => {
    if (_cachedQuarantine && Date.now() - _cachedQuarantine.ts < _TTL_MS) {
      setQuarantine(_cachedQuarantine.data);
      return;
    }
    try {
      const data = await apiFetch<{ quarantine?: Record<string, boolean> }>(CHAT_QUARANTINE_API, {
        timeoutMs: MODELS_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current) return;
      const map = data?.quarantine ?? {};
      _cachedQuarantine = { ts: Date.now(), data: map };
      setQuarantine(map);
    } catch {
      /* leer = keine Quarantäne bekannt */
    }
  }, []);

  const loadMessages = useCallback(async (sessionId: string) => {
    messagesSeqRef.current += 1;
    const seq = messagesSeqRef.current;
    setMessagesLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ChatMessagesResponse>(chatMessagesApi(sessionId), {
        timeoutMs: MESSAGES_READ_TIMEOUT_MS,
      });
      if (!aliveRef.current || seq !== messagesSeqRef.current) return;
      setMessages(mapStoredMessages(Array.isArray(data?.messages) ? data.messages : []));
    } catch (readError) {
      if (!aliveRef.current || seq !== messagesSeqRef.current || isAbort(readError)) return;
      setError(toChatError(readError));
      setMessages([]);
    } finally {
      if (aliveRef.current && seq === messagesSeqRef.current) setMessagesLoading(false);
    }
  }, []);

  const loadContext = useCallback(async (sessionId: string | null) => {
    const next = await fetchContext(sessionId);
    if (aliveRef.current && next) setCtx(next);
  }, []);

  useEffect(() => {
    void loadSessions();
    void loadProfiles();
    void loadModels();
    void loadProviders();
    void loadPrices();
    void loadQuarantine();
  }, [loadSessions, loadProfiles, loadModels, loadProviders, loadPrices, loadQuarantine]);

  // Sessions-Tick (20 s, wie Live-Kern): Liste + Kontext nachladen, ohne den
  // offenen Verlauf anzufassen. Im Hintergrund pausiert, beim Zurückkehren sofort frisch.
  useEffect(() => startVisiblePolling(() => void loadSessions(false), 20_000), [loadSessions]);

  useEffect(() => {
    void loadContext(activeSessionId);
  }, [activeSessionId, loadContext]);

  // Erster geladener Stand: der zuletzt offene Chat, sonst das jüngste Gespräch.
  useEffect(() => {
    if (hydratedRef.current || sessions.length === 0 || activeSessionId) return;
    if (!profilesLoaded) return;
    hydratedRef.current = true;
    const start = startChat(sessions, requestedAgent(), rememberedChat());
    clearRequestedAgent();
    if (profiles.some((profile) => profile.id === start.agentId)) setProfileIdState(start.agentId);
    if (start.sessionId) {
      setActiveSessionId(start.sessionId);
      void loadMessages(start.sessionId);
    }
  }, [sessions, activeSessionId, loadMessages, profiles, profilesLoaded]);

  // Wer die Seite wechselt oder neu lädt, findet denselben Chat mit demselben Agenten wieder.
  useEffect(() => {
    if (hydratedRef.current && profileId) rememberOpenChat({ sessionId: activeSessionId, agentId: profileId });
  }, [activeSessionId, profileId]);

  // Profilwechsel setzt session-lokale Overrides zurück (Live-Parität).
  useEffect(() => {
    setSoulOverride(null);
    setModelOverride(null);
    setProviderOverride(null);
  }, [profileId]);

  // SOUL-/Modell-Wechsel in EINER Instanz aktualisiert alle Instanzen.
  useEffect(() => {
    const onChanged = () => void reloadProfilesFromApi();
    window.addEventListener("archon:profiles-changed", onChanged);
    return () => window.removeEventListener("archon:profiles-changed", onChanged);
  }, [reloadProfilesFromApi]);

  /* ------------------------------------------------------------- selection */

  /** Ein Chat gehört zu seinem Agenten: beim Öffnen wechselt die Kopfzeile mit. */
  const adoptProfile = useCallback(
    (sessionId: string) => {
      const session = sessions.find((entry) => entry.id === sessionId);
      const owner = session ? sessionAgent(session) : "";
      if (owner && profiles.some((profile) => profile.id === owner)) setProfileIdState(owner);
    },
    [profiles, sessions],
  );

  const selectSession = useCallback(
    (sessionId: string) => {
      if (!sessionId || sessionId === activeSessionId) return;
      abortRef.current?.abort();
      setActiveSessionId(sessionId);
      lastTurnRef.current = null;
      adoptProfile(sessionId);
      void loadMessages(sessionId);
    },
    [activeSessionId, adoptProfile, loadMessages],
  );

  const startNewSession = useCallback(() => {
    abortRef.current?.abort();
    messagesSeqRef.current += 1;
    hydratedRef.current = true;
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
    lastTurnRef.current = null;
  }, []);

  /** Agent wählen heißt sein letztes Gespräch öffnen; ohne eines beginnt ein leerer Chat. */
  const setProfileId = useCallback(
    (id: string) => {
      if (!id || id === profileId) return;
      const chat = latestChatOf(sessions, id);
      if (chat) selectSession(chat.id);
      else startNewSession();
      setProfileIdState(id);
    },
    [profileId, selectSession, sessions, startNewSession],
  );

  /* ---------------------------------------------------------------- rename */

  const renameSession = useCallback(
    async (sessionId: string, title: string): Promise<boolean> => {
      const trimmed = title.trim();
      if (!sessionId || !trimmed) return false;
      try {
        const res = await apiFetch<ChatRenameResponse>(chatRenameApi(sessionId), {
          method: "PATCH",
          body: { title: trimmed },
          timeoutMs: RENAME_TIMEOUT_MS,
        });
        if (!aliveRef.current) return false;
        const nextTitle = typeof res?.title === "string" && res.title ? res.title : trimmed;
        setSessions((current) => applySessionTitle(current, sessionId, nextTitle));
        return true;
      } catch (renameError) {
        if (!aliveRef.current || isAbort(renameError)) return false;
        setError(toChatError(renameError));
        return false;
      }
    },
    [],
  );

  const archive = useCallback(
    async (sessionId: string, archived: boolean) => {
      try {
        await archiveSession(sessionId, archived);
        await loadSessions(false);
      } catch (archiveError) {
        setError(toChatError(archiveError));
      }
    },
    [loadSessions],
  );

  const removeSession = useCallback(
    async (sessionId: string) => {
      try {
        await deleteSession(sessionId);
        if (sessionId === activeSessionId) startNewSession();
        await loadSessions(false);
      } catch (deleteError) {
        setError(toChatError(deleteError));
      }
    },
    [activeSessionId, loadSessions, startNewSession],
  );

  /* ---------------------------------------------------------------- upload */

  const uploadFile = useCallback(async (file: File): Promise<ChatAttachment | null> => {
    if (file.size > DEFAULT_UPLOAD_LIMIT_BYTES) {
      // Early guard: the server answers 413, but only after reading the body.
      setError({
        kind: "too_large",
        status: 413,
        message: `${file.name}: ${(file.size / (1024 * 1024)).toFixed(1)} MB überschreiten das Limit von ${DEFAULT_UPLOAD_LIMIT_BYTES / (1024 * 1024)} MB.`,
      });
      return null;
    }
    setUploading(true);
    try {
      const form = new FormData();
      // Field name is `file` — matches `File(...)` in `archon/routers/chat.py`.
      form.append("file", file);
      const res = await apiFetch<ChatUploadResponse>(CHAT_UPLOAD_API, {
        method: "POST",
        body: form,
        timeoutMs: UPLOAD_TIMEOUT_MS,
      });
      if (!aliveRef.current) return null;
      return {
        id: nextId("att"),
        name: res?.original_name || file.name,
        size: typeof res?.size === "number" ? res.size : file.size,
        path: res?.path,
        filename: res?.filename,
      };
    } catch (uploadError) {
      if (!aliveRef.current) return null;
      const mapped = toChatError(uploadError);
      setError(mapped);
      // Rethrow so the composer can surface it adjacent to the field.
      throw mapped;
    } finally {
      if (aliveRef.current) setUploading(false);
    }
  }, []);

  /* ------------------------------------------------------ overrides & co. */

  const activeProfile = profiles.find((p) => p.id === profileId) ?? profiles[0] ?? null;
  const effectiveProvider = providerOverride ?? activeProfile?.provider ?? "";
  const rawEffectiveModel = modelOverride ?? activeProfile?.model ?? "";
  // Schutz: OmniRoute-Combo-IDs (`strict-free-tier-*`) niemals an OpenRouter senden
  const effectiveModel =
    effectiveProvider === "openrouter" && rawEffectiveModel.startsWith("strict-free-tier")
      ? (activeProfile?.model && activeProfile.model.includes("/") ? activeProfile.model : "mistralai/mistral-5-flash")
      : rawEffectiveModel;
  const soulMode = soulOverride ?? (activeProfile?.soul_mode === "full" ? "full" : activeProfile?.soul_mode === "pro" ? "pro" : "standard");
  const quarantined = Boolean(activeProfile && quarantine[activeProfile.id]);
  const prices =
    lookupPrice(priceMap, effectiveModel) ?? { input: undefined, output: undefined };
  const visibleModels = providerOverride
    ? allModels.filter((m) => inferProviderFromModel(m) === providerOverride)
    : allModels;

  const selectProvider = useCallback(
    (prov: string) => {
      setProviderOverride(prov || null);
      const isValidForProv = (m: string) =>
        prov === "openrouter" ? m.includes("/") && !m.startsWith("strict-free-tier") : inferProviderFromModel(m) === prov;
      const profileMatch = activeProfile?.model && isValidForProv(activeProfile.model) ? activeProfile.model : undefined;
      const passend = profileMatch ?? (prov ? allModels.find(isValidForProv) : undefined);
      if (passend) setModelOverride(passend);
      appendSystem(
        `Provider für diese Session: ${prov}${passend ? ` · Modell: ${passend}` : ""} (Standard im Profil bleibt ${activeProfile?.provider ?? "?"})`,
      );
    },
    [allModels, activeProfile?.model, activeProfile?.provider, appendSystem],
  );

  const selectModel = useCallback(
    (model: string) => {
      if (!model) return;
      setModelOverride(model);
      appendSystem(`Modell für diese Session: ${providerOverride ?? activeProfile?.provider ?? "?"}/${model} (Standard im Profil bleibt ${activeProfile?.model ?? "?"})`);
    },
    [activeProfile?.model, activeProfile?.provider, appendSystem, providerOverride],
  );

  const refreshPrices = useCallback(async () => {
    const [map] = await Promise.all([loadPrices(true), loadSessions(false), loadContext(activeSessionId)]);
    if (!map) appendSystem("Die Preisliste ist gerade nicht erreichbar.");
  }, [activeSessionId, appendSystem, loadContext, loadPrices, loadSessions]);

  const selectSoul = useCallback(
    async (id: string) => {
      const person = profiles.find((p) => p.id === profileId) ?? profiles[0] ?? null;
      if (!person?.id) return;
      const gespeichert = id === "standard" ? "compact" : id;
      setSoulOverride(id);
      setProfiles((alt) => alt.map((x) => (x.id === person.id ? { ...x, soul_mode: gespeichert } : x)));
      try {
        await apiFetch(profileSoulModeApi(person.id), {
          method: "POST",
          body: { soul_mode: id },
          timeoutMs: MODELS_READ_TIMEOUT_MS,
        });
        await reloadProfilesFromApi();
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
      } catch (e) {
        appendSystem(`SOUL-Modus nicht gespeichert: ${e instanceof Error ? e.message : "?"}`);
      }
    },
    [appendSystem, profileId, profiles, reloadProfilesFromApi],
  );

  const toggleQuarantine = useCallback(async () => {
    const person = profiles.find((p) => p.id === profileId) ?? profiles[0] ?? null;
    if (!person?.id) return;
    const next = !Boolean(quarantine[person.id]);
    try {
      await apiFetch(CHAT_QUARANTINE_API, {
        method: "POST",
        body: { agent_id: person.id, quarantined: next },
        timeoutMs: MODELS_READ_TIMEOUT_MS,
      });
      setQuarantine((alt) => ({ ...alt, [person.id]: next }));
      _cachedQuarantine = { ts: Date.now(), data: { ...quarantine, [person.id]: next } };
      appendSystem(
        next
          ? `${person.id} in Quarantäne gestellt — der Stream blockiert diesen Agenten.`
          : `${person.id} aus der Quarantäne zurückgeholt.`,
      );
    } catch (e) {
      appendSystem(`Quarantäne nicht gespeichert: ${e instanceof Error ? e.message : "?"}`);
    }
  }, [appendSystem, profileId, profiles, quarantine]);

  const compactContext = useCallback(async () => {
    appendSystem(await compactSession(activeSessionId));
    void loadContext(activeSessionId);
  }, [activeSessionId, appendSystem, loadContext]);

  const optimizePrompt = useCallback(async (text: string): Promise<string> => {
    try {
      const res = await apiFetch<{ answer?: string }>(HELP_ASK_API, {
        method: "POST",
        body: {
          view_id: "prompt_studio",
          question: `Optimiere diesen Prompt präzise und knapp, behalte die Sprache:\n\n${text}`,
        },
        timeoutMs: 60_000,
      });
      return res?.answer || text;
    } catch {
      return text;
    }
  }, []);

  /* ---------------------------------------------------------------- stream */

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    streamingRef.current = false;
  }, []);

  const sendMessage = useCallback(
    async (text: string, attachments?: ChatAttachment[]) => {
      const trimmed = text.trim();
      // `streaming` from the closure can be one render stale; the ref cannot.
      if (!trimmed || streamingRef.current) return;
      streamingRef.current = true;

      const atts = attachments ?? [];
      lastTurnRef.current = { text: trimmed, attachments: atts };

      const agentId = profileId || profiles[0]?.id || "default";
      const isNewSession = activeSessionId === null;
      const sessionId = activeSessionId ?? newSessionId(agentId);
      const outbound = withAttachmentNotice(trimmed, atts);

      const userMessage: ChatMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
        createdAt: Date.now(),
        attachments: atts.length ? atts : undefined,
      };
      const assistantId = nextId("assistant");
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: "assistant",
        agentId,
        content: "",
        createdAt: Date.now(),
        streaming: true,
      };

      setMessages((current) => [...current, userMessage, assistantMessage]);
      setStreaming(true);
      setError(null);
      setActiveSessionId(sessionId);

      const controller = new AbortController();
      abortRef.current = controller;

      let accumulated = "";
      let tokenCount: number | undefined;
      let lastMeta: ChatMessage["meta"];
      let sawError = false;
      const patch = (next: Partial<ChatMessage>) => {
        setMessages((current) =>
          current.map((message) =>
            message.id === assistantId ? { ...message, ...next } : message,
          ),
        );
      };

      try {
        const result = await runStreamTurn({
          agentId,
          sessionId,
          isNewSession,
          outbound,
          mode,
          modelId: effectiveModel,
          provider: effectiveProvider || undefined,
          reasoningLevel: reasoning || undefined,
          signal: controller.signal,
          handlers: {
            onText: (body, meta) => {
              accumulated = body;
              lastMeta = meta;
              patch({ content: body, meta });
            },
            onNotices: (list) => patch({ notices: list.length ? [...list] : undefined }),
            onMarker: (marker) => patch({ marker }),
            onError: (streamErr) => {
              sawError = true;
              setError(streamErr);
              patch({ error: streamErr.message });
            },
            // The first `done` of a new chat carries the server-minted id;
            // adopting it makes the follow-up turn continue this session.
            onSessionId: (serverId) => setActiveSessionId(serverId),
            onDone: (tokens) => {
              tokenCount = tokens;
            },
          },
        });

        patch({
          streaming: false,
          content: accumulated,
          meta:
            lastMeta || tokenCount !== undefined
              ? { ...lastMeta, tokens: tokenCount }
              : undefined,
        });
        if (!result.sawDone && !sawError && !accumulated.trim()) {
          setError({
            kind: "provider",
            status: 0,
            message: "Der Stream endete ohne Antwort und ohne done-Frame.",
          });
        }
      } catch (streamError) {
        if (isAbort(streamError) || controller.signal.aborted) {
          patch({ streaming: false });
          return;
        }
        const mapped = toChatError(streamError);
        setError(mapped);
        patch({ streaming: false, error: mapped.message });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        streamingRef.current = false;
        if (aliveRef.current) {
          setStreaming(false);
          // New sessions appear only after the first turn persisted server-side.
          void loadSessions(false);
          void loadContext(activeSessionId);
        }
      }
    },
    [activeSessionId, effectiveModel, effectiveProvider, loadContext, loadSessions, mode, profileId, profiles, reasoning],
  );

  /** Letzte Antwort neu erzeugen; bei einem geladenen Chat aus der letzten Nachricht. */
  const retryLast = useCallback(() => {
    if (streamingRef.current) return;
    const index = messages.map((message) => message.role).lastIndexOf("user");
    const last = lastTurnRef.current ?? (index >= 0 ? { text: messages[index]?.content ?? "", attachments: [] } : null);
    if (!last) return;
    if (index >= 0) setMessages((current) => current.slice(0, index));
    void sendMessage(last.text, last.attachments);
  }, [messages, sendMessage]);

  const dismissError = useCallback(() => setError(null), []);

  /* ------------------------------------------------------- Inbox-Brücke */

  const sendRef = useRef(sendMessage);
  sendRef.current = sendMessage;

  // Live-Fall: Event direkt senden (+ Pending sofort mitlöschen, Spec §2.4).
  useEffect(() => {
    const handler = (ev: Event) => {
      const content = (ev as CustomEvent<{ content?: string }>).detail?.content || "";
      try {
        window.sessionStorage.removeItem("archon:inbox-analyze-pending");
      } catch {
        /* ignore */
      }
      if (content.trim()) void sendRef.current(content, []);
    };
    window.addEventListener("archon:inbox-to-chat", handler as EventListener);
    return () => window.removeEventListener("archon:inbox-to-chat", handler as EventListener);
  }, []);

  // Mount-Fall: Pending einmalig konsumieren, sobald Profile geladen sind.
  useEffect(() => {
    if (!profilesLoaded) return;
    let pending: string | null = null;
    try {
      pending = window.sessionStorage.getItem("archon:inbox-analyze-pending");
      if (pending) window.sessionStorage.removeItem("archon:inbox-analyze-pending");
    } catch {
      /* ignore */
    }
    if (!pending) return;
    const to = window.setTimeout(() => void sendRef.current(pending as string, []), 900);
    return () => window.clearTimeout(to);
  }, [profilesLoaded]);

  // Profil-Sprung aus dem Agenten-Kader („In Master-Konsole öffnen", 5b).
  useEffect(() => {
    const onProfileJump = (ev: Event) => {
      const detail = (ev as CustomEvent<{ profileId?: string; agentId?: string }>).detail;
      const target = detail?.profileId || detail?.agentId || "";
      // Vor dem ersten Laden übernimmt `startChat` den gemerkten Wunsch.
      if (!target || !hydratedRef.current) return;
      clearRequestedAgent();
      setProfileId(target);
    };
    window.addEventListener("archon:master-chat-profile", onProfileJump as EventListener);
    return () => window.removeEventListener("archon:master-chat-profile", onProfileJump as EventListener);
  }, [setProfileId]);

  // Externe Modellwahl (Settings-Routing u. a.) übernehmen.
  useEffect(() => {
    const onModelSelected = (ev: Event) => {
      const model = (ev as CustomEvent<{ model?: string }>).detail?.model || "";
      if (!model) return;
      setModelOverride(model);
      appendSystem(`Modell gewählt: ${model}`);
    };
    window.addEventListener("archon:model-selected", onModelSelected);
    return () => window.removeEventListener("archon:model-selected", onModelSelected);
  }, [appendSystem]);

  return {
    sessions,
    messages,
    profiles,
    models: visibleModels,
    allModels,
    providers,
    providerOverride,
    modelOverride,
    prices,
    soulMode,
    quarantined,
    ctx,
    sessionsLoading,
    messagesLoading,
    streaming,
    uploading,
    activeSessionId,
    profileId,
    modelId: effectiveModel,
    reasoning,
    error,
    sessionError,
    selectSession,
    startNewSession,
    renameSession,
    sendMessage,
    abort,
    uploadFile,
    archiveSession: archive,
    removeSession,
    setProfileId,
    setModelId: selectModel,
    selectProvider,
    selectModel,
    selectSoul,
    toggleQuarantine,
    compactContext,
    optimizePrompt,
    refreshPrices,
    reloadSessions: () => loadSessions(true),
    dismissError,
    retryLast,
    mode,
    setMode,
    setReasoning,
  };
}
