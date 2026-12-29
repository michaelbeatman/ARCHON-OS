import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiFetch, type AgentProfile } from "@/lib/api";
import {
  isAbort,
  toChatError,
  toggleSpeech,
  type ChatAttachment,
  type ChatContext,
  type ChatError,
  type ChatMessage,
  type ChatProfileOption,
} from "@/components/chat";
import { runStreamTurn } from "@/views/chat/chatStream";
import { compactSession, fetchContext, fetchPrices, lookupPrice, type PriceEntry } from "@/views/chat/chatExtras";
import { mapStoredMessages } from "@/views/chat/contracts";
import { inferProviderFromModel } from "@/views/chat/useMasterChat";
import {
  CHAT_SESSIONS_API,
  CHAT_UPLOAD_API,
  MODELS_API,
  PROVIDERS_API,
  chatMessagesApi,
  chatRenameApi,
  profileSoulModeApi,
  type ChatMode,
  type ChatSessionItem,
  type ChatSessionsResponse,
} from "@/views/chat/shared";
import { profileAvatarUrl } from "@/views/profiles/shared";

/**
 * Direct agent chat against a single Hermes profile — SSE transport (Paket 5b).
 *
 * Transport: `POST /api/chat/stream` über den gemeinsamen Stream-Runner der
 * nativen Chat-Engine (`views/chat/chatStream.ts`) — `delta`/`chunk`
 * (Blockiert/Kalender/Quarantäne) fliessen als Text/Notices in die Bubble,
 * `blocked` wird als Sperr-Hinweis sichtbar (nie verschluckt), `error` und
 * Verbindungsfehler landen als Fehlertext + Retry, nie als Antwort.
 * Sessions kommen aus `GET /api/chat/sessions?profile_id=…`, Verlauf aus
 * `…/{id}/messages`, Umbenennen per `PATCH …/{id} {title}`.
 *
 * Anhänge: Text-/JSON-Dateien ≤ 512 KB werden als Text (max. 8.000 Zeichen)
 * in die Nachricht inliniert, alle Dateien zusätzlich als
 * `[Anhang: <name>]`-Marker (Spec §3.5 — der SSE-Stream kennt keine
 * Attachment-Felder).
 */

export const AGENT_CHAT_TIMEOUT_MS = 120_000;
const MODE_STORAGE_KEY = "archon:agent-tab-mode";
const MAX_INLINE_ATTACHMENT_BYTES = 512 * 1024;
const MAX_INLINE_CHARS = 8000;
const TEXTUAL_FILE = /^(text\/|application\/(json|xml|csv|x-yaml|yaml))/i;

/**
 * Domains where an answer can be acted on with real-world consequences.
 * Matched against `profile.category` (see 5a-Fix history: category-only
 * matching avoids false positives from profile names).
 */
const REGULATED_MARKERS = [
  "legal",
  "tax",
  "compliance",
  "recht",
  "steuern",
  "finan",
  "immobilien",
  "real estate",
  "construction",
  "bau",
  "medicine",
  "medical",
  "medizin",
  "chemistry",
  "chemie",
  "science",
  "ingenieur",
  "engineering",
] as const;

/** `true` when chatting with this profile needs a liability notice. */
export function isRegulatedProfile(profile: AgentProfile | null): boolean {
  if (!profile) return false;
  const category = (profile.category ?? "").toLowerCase();
  return REGULATED_MARKERS.some((marker) => category.includes(marker));
}

/** Per-profile conversation, keyed by `profile.id` in the hook state. */
export interface ProfileConversation {
  messages: ChatMessage[];
  /** The user dismissed the liability banner for this profile. */
  noticeDismissed: boolean;
  sessionId: string | null;
}

export interface ProfileChatController {
  /** Conversation for the currently selected profile. */
  messages: ChatMessage[];
  noticeDismissed: boolean;
  pending: boolean;
  uploading: boolean;
  error: ChatError | null;

  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  mode: ChatMode;
  providers: string[];
  providerOverride: string | null;
  models: string[];
  modelOverride: string | null;
  reasoning: string;
  composerInject: { text: string; nonce: number } | null;

  send: (payload: { text: string; attachments: ChatAttachment[] }) => void;
  abort: () => void;
  clear: () => void;
  dismissError: () => void;
  dismissNotice: () => void;
  upload: (file: File) => Promise<ChatAttachment | null>;
  selectSession: (sessionId: string) => void;
  startNewSession: () => void;
  renameSession: (sessionId: string, title: string) => Promise<boolean>;
  setMode: (mode: ChatMode) => void;
  selectProvider: (provider: string) => void;
  selectModel: (model: string) => void;
  setReasoning: (value: string) => void;
  retryLast: () => void;
  resendMessage: (message: ChatMessage) => void;
  beginEdit: (message: ChatMessage) => void;
  speakMessage: (message: ChatMessage) => void;
  optimizePrompt: (text: string) => Promise<{ text: string; fallback?: boolean }>;
  profileOption: ChatProfileOption | null;
  /** Effektives Modell und Anbieter dieses Chats (Auswahl oder Profil). */
  modelId: string;
  providerId: string;
  soulMode: string;
  selectSoul: (value: string) => Promise<void>;
  context: ChatContext | null;
  compactContext: () => Promise<void>;
  prices: { input?: number; output?: number };
  /** Bisherige Kosten der offenen Sitzung; `null` ohne gespeicherte Sitzung. */
  sessionCost: number | null;
  refreshCosts: () => Promise<void>;
}

const EMPTY_CONVERSATION: ProfileConversation = { messages: [], noticeDismissed: false, sessionId: null };

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

async function composeOutbound(
  text: string,
  attachments: readonly ChatAttachment[],
  files: ReadonlyMap<string, File>,
): Promise<string> {
  const parts = [text];
  for (const att of attachments) {
    const file = files.get(att.id);
    let inlined = "";
    if (file && file.size <= MAX_INLINE_ATTACHMENT_BYTES && TEXTUAL_FILE.test(file.type || "text/plain")) {
      try {
        const content = await file.text();
        if (content.trim()) inlined = content.slice(0, MAX_INLINE_CHARS);
      } catch {
        /* Marker-only fällt unten */
      }
    }
    if (inlined) parts.push(`\n\n--- Anhang: ${att.name} ---\n${inlined}`);
    parts.push(`\n[Anhang: ${att.name}]`);
  }
  return parts.join("");
}

export function useProfileChat(profile: AgentProfile | null): ProfileChatController {
  const [byProfile, setByProfile] = useState<Record<string, ProfileConversation>>({});
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<{ id: string; error: ChatError } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [providers, setProviders] = useState<string[]>([]);
  const [allModels, setAllModels] = useState<string[]>([]);
  const [providerOverride, setProviderOverride] = useState<string | null>(null);
  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [reasoning, setReasoning] = useState("mittel");
  const [composerInject, setComposerInject] = useState<{ text: string; nonce: number } | null>(null);
  const [mode, setModeState] = useState<ChatMode>(() => {
    try {
      return window.localStorage.getItem(MODE_STORAGE_KEY) === "mission" ? "mission" : "direct";
    } catch {
      return "direct";
    }
  });

  const abortRef = useRef<AbortController | null>(null);
  /** The profile whose turn is currently in flight, if any. */
  const pendingIdRef = useRef<string | null>(null);
  /**
   * Attachment id → original `File`. `ChatAttachment` only carries metadata, but
   * the SSE payload inlines text attachments — the blob is kept here from
   * upload time until the turn is sent. Entries are dropped after use.
   */
  const fileRef = useRef<Map<string, File>>(new Map());
  const sessionsCacheRef = useRef<Map<string, ChatSessionItem[]>>(new Map());
  const lastTurnRef = useRef<{ outbound: string; userId: string } | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* optional */
      }
    };
  }, []);

  const profileId = profile?.id ?? "";
  const conversation = byProfile[profileId] ?? EMPTY_CONVERSATION;
  const error = errorFor && errorFor.id === profileId ? errorFor.error : null;
  const activeSessionId = conversation.sessionId;

  const patch = useCallback(
    (id: string, update: (current: ProfileConversation) => ProfileConversation) => {
      setByProfile((current) => ({
        ...current,
        [id]: update(current[id] ?? EMPTY_CONVERSATION),
      }));
    },
    [],
  );

  const profileOption = useMemo<ChatProfileOption | null>(
    () =>
      profile
        ? {
            id: profile.id,
            name: profile.name,
            personName: profile.person_name,
            category: profile.category,
            provider: profile.provider,
            model: profile.model,
            avatarUrl: profileAvatarUrl(profile),
          }
        : null,
    [profile],
  );

  /* -------------------------------------------------------------- sessions */

  const loadSessions = useCallback(
    async (id: string) => {
      try {
        const data = await apiFetch<ChatSessionsResponse>(`${CHAT_SESSIONS_API}?profile_id=${encodeURIComponent(id)}`, {
          timeoutMs: 30_000,
        });
        const list = Array.isArray(data?.sessions) ? data.sessions : [];
        sessionsCacheRef.current.set(id, list);
        if (aliveRef.current && id === profileId) setSessions(list);
      } catch {
        if (aliveRef.current && id === profileId) setSessions(sessionsCacheRef.current.get(id) ?? []);
      }
    },
    [profileId],
  );

  useEffect(() => {
    if (!profileId) {
      setSessions([]);
      return;
    }
    const cached = sessionsCacheRef.current.get(profileId);
    setSessions(cached ?? []);
    void loadSessions(profileId);
    // Overrides sind session-lokal pro Profil.
    setProviderOverride(null);
    setModelOverride(null);
    setReasoning(profile?.reasoning_level && profile.reasoning_level !== "high" ? profile.reasoning_level : "mittel");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, loadSessions]);

  // Provider-/Modell-Kataloge (eigene Loads, Cache im Hook-Leben).
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [prov, modelsRaw] = await Promise.all([
          apiFetch<{ providers?: string[] }>(PROVIDERS_API, { timeoutMs: 20_000 }),
          apiFetch<{ models?: string[] } | string[] | null>(MODELS_API, { timeoutMs: 20_000 }),
        ]);
        if (!alive) return;
        setProviders(Array.isArray(prov?.providers) ? prov.providers : []);
        const list = Array.isArray(modelsRaw) ? modelsRaw : Array.isArray(modelsRaw?.models) ? modelsRaw.models : [];
        setAllModels(list.filter((m): m is string => typeof m === "string"));
      } catch {
        /* Picker bleiben leer — Profil-Defaults greifen */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const selectSession = useCallback(
    (sessionId: string) => {
      if (!profileId || !sessionId) return;
      abortRef.current?.abort();
      lastTurnRef.current = null;
      patch(profileId, (c) => ({ ...c, sessionId, messages: [] }));
      void (async () => {
        try {
          const data = await apiFetch<{ messages?: import("@/lib/api").ChatStoredMessage[] }>(
            chatMessagesApi(sessionId),
            { timeoutMs: 30_000 },
          );
          const mapped = mapStoredMessages(Array.isArray(data?.messages) ? data.messages : []);
          patch(profileId, (c) => (c.sessionId === sessionId ? { ...c, messages: mapped } : c));
        } catch (e) {
          if (!aliveRef.current || isAbort(e)) return;
          setErrorFor({ id: profileId, error: toChatError(e) });
        }
      })();
    },
    [patch, profileId],
  );

  const renameSession = useCallback(
    async (sessionId: string, title: string): Promise<boolean> => {
      const trimmed = title.trim();
      if (!sessionId || !trimmed) return false;
      try {
        await apiFetch(chatRenameApi(sessionId), { method: "PATCH", body: { title: trimmed }, timeoutMs: 15_000 });
        if (profileId) void loadSessions(profileId);
        return true;
      } catch (e) {
        if (aliveRef.current && !isAbort(e)) setErrorFor({ id: profileId, error: toChatError(e) });
        return false;
      }
    },
    [loadSessions, profileId],
  );

  const setMode = useCallback((next: ChatMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, next);
    } catch {
      /* optional */
    }
  }, []);

  /* ----------------------------------------------------------------- send */

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    pendingIdRef.current = null;
    setPendingFor(null);
  }, []);

  const runTurn = useCallback(
    async (id: string, outbound: string, assistantId: string, isNewSession: boolean, sessionId: string | null) => {
      const controller = new AbortController();
      abortRef.current = controller;
      let accumulated = "";
      let tokenCount: number | undefined;
      let lastMeta: ChatMessage["meta"];
      let sawError = false;
      const patchAssistant = (next: Partial<ChatMessage>) => {
        patch(id, (current) => ({
          ...current,
          messages: current.messages.map((m) => (m.id === assistantId ? { ...m, ...next } : m)),
        }));
      };
      const effProvider = providerOverride ?? profile?.provider ?? "";
      const effModel = modelOverride ?? profile?.model ?? "";
      try {
        const result = await runStreamTurn({
          agentId: id,
          sessionId: sessionId ?? "",
          isNewSession,
          outbound,
          mode,
          modelId: effModel,
          provider: effProvider || undefined,
          reasoningLevel: reasoning || undefined,
          signal: controller.signal,
          handlers: {
            onText: (body, meta) => {
              accumulated = body;
              lastMeta = meta;
              patchAssistant({ content: body, meta });
            },
            onNotices: (list) => patchAssistant({ notices: list.length ? [...list] : undefined }),
            onMarker: (marker) => patchAssistant({ marker }),
            onError: (streamErr) => {
              sawError = true;
              setErrorFor({ id, error: streamErr });
              patchAssistant({ error: streamErr.message });
            },
            onSessionId: (serverId) => {
              patch(id, (c) => ({ ...c, sessionId: serverId }));
            },
            onDone: (tokens) => {
              tokenCount = tokens;
            },
          },
        });
        patchAssistant({
          streaming: false,
          content: accumulated,
          meta: lastMeta || tokenCount !== undefined ? { ...lastMeta, tokens: tokenCount } : undefined,
        });
        if (!result.sawDone && !sawError && !accumulated.trim()) {
          const emptyErr: ChatError = {
            kind: "provider",
            status: 0,
            message: "Der Stream endete ohne Antwort und ohne done-Frame.",
          };
          setErrorFor({ id, error: emptyErr });
          patchAssistant({ error: emptyErr.message });
        } else {
          void loadSessions(id);
        }
      } catch (thrown) {
        if (isAbort(thrown) || controller.signal.aborted) {
          patchAssistant({ streaming: false });
          return;
        }
        const mapped = toChatError(thrown);
        setErrorFor({ id, error: mapped });
        patchAssistant({ streaming: false, error: mapped.message });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (pendingIdRef.current === id) pendingIdRef.current = null;
        setPendingFor((current) => (current === id ? null : current));
      }
    },
    [loadSessions, mode, modelOverride, patch, profile?.model, profile?.provider, providerOverride, reasoning],
  );

  const send = useCallback(
    ({ text, attachments }: { text: string; attachments: ChatAttachment[] }) => {
      const trimmed = text.trim();
      const id = profileId;
      if (!id || !trimmed || pendingIdRef.current !== null) return;

      pendingIdRef.current = id;
      setPendingFor(id);
      setErrorFor(null);

      const userMessage: ChatMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
        createdAt: Date.now(),
        attachments: attachments.length ? [...attachments] : undefined,
      };
      const assistantId = nextId("assistant");
      patch(id, (current) => ({
        ...current,
        messages: [
          ...current.messages,
          userMessage,
          { id: assistantId, role: "assistant", content: "", createdAt: Date.now(), streaming: true },
        ],
      }));

      void (async () => {
        const outbound = await composeOutbound(trimmed, attachments, fileRef.current);
        for (const file of attachments) fileRef.current.delete(file.id);
        lastTurnRef.current = { outbound, userId: userMessage.id };
        const sessionId = byProfile[id]?.sessionId ?? null;
        await runTurn(id, outbound, assistantId, sessionId === null, sessionId);
      })();
    },
    [byProfile, patch, profileId, runTurn],
  );

  const retryLast = useCallback(() => {
    const id = profileId;
    if (!id || pendingIdRef.current !== null) return;
    const last = lastTurnRef.current;
    if (!last) {
      // Geladener Chat: die letzte Nachricht noch einmal stellen.
      const shown = byProfile[id]?.messages ?? [];
      const index = shown.map((message) => message.role).lastIndexOf("user");
      const question = shown[index]?.content;
      if (!question) return;
      patch(id, (current) => ({ ...current, messages: current.messages.slice(0, index) }));
      send({ text: question, attachments: [] });
      return;
    }
    pendingIdRef.current = id;
    setPendingFor(id);
    setErrorFor(null);
    const assistantId = nextId("assistant");
    // Trailingen Assistant-Platzhalter/Fehlerbubble ersetzen — KEINE neue
    // User-Bubble (Spec §3.5: Retry ersetzt die Antwort zum selben Turn).
    patch(id, (current) => {
      const msgs = [...current.messages];
      const lastMsg = msgs[msgs.length - 1];
      if (lastMsg && lastMsg.role === "assistant") msgs.pop();
      msgs.push({ id: assistantId, role: "assistant", content: "", createdAt: Date.now(), streaming: true });
      return { ...current, messages: msgs };
    });
    const sessionId = byProfile[id]?.sessionId ?? null;
    void runTurn(id, last.outbound, assistantId, sessionId === null, sessionId);
  }, [byProfile, patch, profileId, runTurn, send]);

  const resendMessage = useCallback(
    (message: ChatMessage) => {
      if (!message.content.trim()) return;
      send({ text: message.content, attachments: [] });
    },
    [send],
  );

  const beginEdit = useCallback((message: ChatMessage) => {
    setComposerInject({ text: message.content, nonce: Date.now() });
  }, []);

  const speakMessage = useCallback(
    (message: ChatMessage) => {
      if (toggleSpeech(message.content)) return;
      setErrorFor({
        id: profileId,
        error: { kind: "invalid", status: 0, message: "Vorlesen wird von diesem Browser nicht unterstützt." },
      });
    },
    [profileId],
  );

  /* ------------------------------------------- SOUL, Kontext und Kosten */

  const [soulOverride, setSoulOverride] = useState<{ id: string; mode: string } | null>(null);
  const [context, setContext] = useState<ChatContext | null>(null);
  const [priceMap, setPriceMap] = useState<Record<string, PriceEntry>>({});

  const note = useCallback(
    (text: string) =>
      patch(profileId, (current) => ({
        ...current,
        messages: [...current.messages, { id: nextId("sys"), role: "system", content: text, createdAt: Date.now() }],
      })),
    [patch, profileId],
  );

  const stored = profile?.soul_mode === "full" || profile?.soul_mode === "pro" ? profile.soul_mode : "standard";
  const soulMode = soulOverride?.id === profileId ? soulOverride.mode : stored;

  const selectSoul = useCallback(
    async (value: string) => {
      setSoulOverride({ id: profileId, mode: value });
      try {
        await apiFetch(profileSoulModeApi(profileId), { method: "POST", body: { soul_mode: value }, timeoutMs: 20_000 });
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
      } catch (thrown) {
        setSoulOverride(null);
        note(`SOUL-Stufe nicht gespeichert: ${toChatError(thrown).message}`);
      }
    },
    [note, profileId],
  );

  const pending = pendingFor === profileId;
  const loadContext = useCallback(async () => {
    const next = await fetchContext(activeSessionId);
    if (aliveRef.current && next) setContext(next);
  }, [activeSessionId]);

  // Nach jeder Antwort neu messen.
  useEffect(() => {
    if (!pending) void loadContext();
  }, [loadContext, pending]);

  useEffect(() => {
    void fetchPrices().then((map) => {
      if (aliveRef.current && map) setPriceMap(map);
    });
  }, []);

  const compactContext = useCallback(async () => {
    note(await compactSession(activeSessionId));
    await loadContext();
  }, [activeSessionId, loadContext, note]);

  const refreshCosts = useCallback(async () => {
    const [map] = await Promise.all([fetchPrices(true), loadSessions(profileId), loadContext()]);
    if (map) setPriceMap(map);
    else note("Die Preisliste ist gerade nicht erreichbar.");
  }, [loadContext, loadSessions, note, profileId]);

  const modelId = modelOverride ?? profile?.model ?? "";

  const optimizePrompt = useCallback(
    async (text: string): Promise<{ text: string; fallback?: boolean }> => {
      const res = await apiFetch<{ optimized_prompt?: string }>("/api/prompts/optimize", {
        method: "POST",
        body: { prompt: text, agent_id: profileId || undefined },
        timeoutMs: 60_000,
      });
      const optimized = (res?.optimized_prompt ?? "").trim();
      if (!optimized) return { text, fallback: true };
      // Backend-Fallback-Vorlage bettet den Rohtext als ZIEL ein (prompts.py) —
      // heuristisch als Fallback kennzeichnen statt als Optimizer-Ergebnis.
      const fallback = optimized.includes(`# ZIEL:\n${text.trim()}`);
      return { text: optimized, fallback };
    },
    [profileId],
  );

  const clear = useCallback(() => {
    if (!profileId) return;
    abort();
    setErrorFor(null);
    lastTurnRef.current = null;
    patch(profileId, (current) => ({ ...current, messages: [], sessionId: null }));
  }, [abort, patch, profileId]);

  const dismissError = useCallback(() => setErrorFor(null), []);

  const dismissNotice = useCallback(() => {
    if (!profileId) return;
    patch(profileId, (current) => ({ ...current, noticeDismissed: true }));
  }, [patch, profileId]);

  /**
   * Upload goes through the shared `/api/chat/upload` endpoint; the SSE
   * payload inlines textual attachments itself (see `composeOutbound`).
   */
  const upload = useCallback(
    async (file: File): Promise<ChatAttachment | null> => {
      if (!profileId) return null;
      setUploading(true);
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await apiFetch<{
          original_name?: string;
          path?: string;
          filename?: string;
          size?: number;
        }>(CHAT_UPLOAD_API, { method: "POST", body: form, timeoutMs: 180_000 });
        const attachment: ChatAttachment = {
          id: nextId("att"),
          name: res?.original_name || file.name,
          size: typeof res?.size === "number" ? res.size : file.size,
          path: res?.path,
          filename: res?.filename,
        };
        fileRef.current.set(attachment.id, file);
        return attachment;
      } catch (thrown) {
        const mapped = toChatError(thrown);
        setErrorFor({ id: profileId, error: mapped });
        throw mapped;
      } finally {
        setUploading(false);
      }
    },
    [profileId],
  );

  return {
    messages: conversation.messages,
    noticeDismissed: conversation.noticeDismissed,
    pending,
    uploading,
    error,
    sessions,
    activeSessionId,
    mode,
    providers,
    providerOverride,
    models: providerOverride
      ? allModels.filter((m) => inferProviderFromModel(m) === providerOverride)
      : allModels,
    modelOverride,
    reasoning,
    composerInject,
    send,
    abort,
    clear,
    dismissError,
    dismissNotice,
    upload,
    selectSession,
    startNewSession: () => {
      if (!profileId) return;
      abort();
      lastTurnRef.current = null;
      setErrorFor(null);
      patch(profileId, (c) => ({ ...c, sessionId: null, messages: [] }));
    },
    renameSession,
    setMode,
    selectProvider: (p: string) => {
      setProviderOverride(p || null);
      const passend = p ? allModels.find((m) => inferProviderFromModel(m) === p) : undefined;
      if (passend) setModelOverride(passend);
    },
    selectModel: (m: string) => setModelOverride(m || null),
    setReasoning,
    retryLast,
    resendMessage,
    beginEdit,
    speakMessage,
    optimizePrompt,
    profileOption,
    modelId,
    providerId: providerOverride ?? profile?.provider ?? "omniroute",
    soulMode,
    selectSoul,
    context,
    compactContext,
    prices: lookupPrice(priceMap, modelId) ?? {},
    sessionCost: sessions.find((session) => session.id === activeSessionId)?.estimated_cost_usd ?? null,
    refreshCosts,
  };
}
