import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import {
  isAbort,
  toChatError,
  type ChatAttachment,
  type ChatError,
  type ChatMessage,
  type ChatModelOption,
  type ChatProfileOption,
} from "@/components/chat";
import type { AgentProfile } from "@/lib/api";

import {
  CHAT_SESSIONS_API,
  CHAT_UPLOAD_API,
  DEFAULT_UPLOAD_LIMIT_BYTES,
  HERMES_PROFILES_API,
  MODELS_API,
  MESSAGES_READ_TIMEOUT_MS,
  MODELS_READ_TIMEOUT_MS,
  PROFILES_READ_TIMEOUT_MS,
  RENAME_TIMEOUT_MS,
  SESSIONS_READ_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
  chatMessagesApi,
  chatRenameApi,
  type ChatMessagesResponse,
  type ChatMode,
  type ChatRenameResponse,
  type ChatSessionItem,
  type ChatSessionsResponse,
  type ChatUploadResponse,
} from "./shared";
import { runStreamTurn, toModelOptions, withAttachmentNotice } from "./chatStream";
import { applySessionTitle, mapStoredMessages, toProfileOption } from "./contracts";
import type { MasterChatController } from "./controllerTypes";
import { newSessionId, nextId } from "./ids";

/**
 * Master-chat controller: sessions, messages, rename, upload and the SSE turn.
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

export function useMasterChat(initialMode: ChatMode = "direct"): MasterChatController {
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [profiles, setProfiles] = useState<ChatProfileOption[]>([]);
  const [models, setModels] = useState<ChatModelOption[]>([]);

  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [profileId, setProfileId] = useState("");
  const [modelId, setModelId] = useState("");
  const [mode, setMode] = useState<ChatMode>(initialMode);

  const [error, setError] = useState<ChatError | null>(null);
  const [sessionError, setSessionError] = useState<ChatError | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const aliveRef = useRef(true);
  const messagesSeqRef = useRef(0);
  /** Guards double-submits without depending on a possibly stale render. */
  const streamingRef = useRef(false);
  const lastTurnRef = useRef<{ text: string; attachments: ChatAttachment[] } | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  /* ---------------------------------------------------------------- reads */

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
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
      setSessions([]);
    } finally {
      if (aliveRef.current) setSessionsLoading(false);
    }
  }, []);

  const loadProfiles = useCallback(async () => {
    try {
      const raw = await apiFetch<AgentProfile[] | { profiles?: AgentProfile[] }>(
        HERMES_PROFILES_API,
        { timeoutMs: PROFILES_READ_TIMEOUT_MS },
      );
      if (!aliveRef.current) return;
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.profiles) ? raw.profiles : [];
      const options = list.filter((p) => p && typeof p.id === "string").map(toProfileOption);
      setProfiles(options);
      setProfileId((current) => current || options[0]?.id || "");
    } catch (readError) {
      if (!aliveRef.current || isAbort(readError)) return;
      setProfiles([]);
    }
  }, []);

  const loadModels = useCallback(async () => {
    try {
      const raw = await apiFetch<string[] | null>(MODELS_API, { timeoutMs: MODELS_READ_TIMEOUT_MS });
      if (!aliveRef.current) return;
      const options = toModelOptions(raw);
      setModels(options);
      setModelId((current) => current || options[0]?.id || "");
    } catch (readError) {
      if (!aliveRef.current || isAbort(readError)) return;
      setModels([]);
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

  useEffect(() => {
    void loadSessions();
    void loadProfiles();
    void loadModels();
  }, [loadSessions, loadProfiles, loadModels]);

  /* ------------------------------------------------------------- selection */

  const selectSession = useCallback(
    (sessionId: string) => {
      if (!sessionId || sessionId === activeSessionId) return;
      abortRef.current?.abort();
      setActiveSessionId(sessionId);
      void loadMessages(sessionId);
    },
    [activeSessionId, loadMessages],
  );

  const startNewSession = useCallback(() => {
    abortRef.current?.abort();
    messagesSeqRef.current += 1;
    setActiveSessionId(null);
    setMessages([]);
    setError(null);
    lastTurnRef.current = null;
  }, []);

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

  /* ---------------------------------------------------------------- stream */

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    streamingRef.current = false;
  }, []);

  const sendMessage = useCallback(
    async (text: string, attachments: ChatAttachment[]) => {
      const trimmed = text.trim();
      // `streaming` from the closure can be one render stale; the ref cannot.
      if (!trimmed || streamingRef.current) return;
      streamingRef.current = true;

      lastTurnRef.current = { text: trimmed, attachments };

      const agentId = profileId || "default";
      const isNewSession = activeSessionId === null;
      const sessionId = activeSessionId ?? newSessionId(agentId);
      const outbound = withAttachmentNotice(trimmed, attachments);

      const userMessage: ChatMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
        createdAt: Date.now(),
        attachments: attachments.length ? attachments : undefined,
      };
      const assistantId = nextId("assistant");
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: "assistant",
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
          modelId,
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
        if (!result.sawDone && !accumulated.trim()) {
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
          void loadSessions();
        }
      }
    },
    [activeSessionId, loadSessions, mode, modelId, profileId],
  );

  const retryLast = useCallback(() => {
    const last = lastTurnRef.current;
    if (!last) return;
    setMessages((current) => current.slice(0, Math.max(0, current.length - 1)));
    void sendMessage(last.text, last.attachments);
  }, [sendMessage]);

  const dismissError = useCallback(() => setError(null), []);

  // A fresh object per render is correct here: every consumer re-renders on the
  // same state anyway, and the memoised value would never be stable because
  // each field identity is already part of the caller's render.
  return {
    sessions,
    messages,
    profiles,
    models,
    sessionsLoading,
    messagesLoading,
    streaming,
    uploading,
    activeSessionId,
    profileId,
    modelId,
    error,
    sessionError,
    selectSession,
    startNewSession,
    renameSession,
    sendMessage,
    abort,
    uploadFile,
    setProfileId,
    setModelId,
    reloadSessions: loadSessions,
    dismissError,
    retryLast,
    mode,
    setMode,
  };
}
