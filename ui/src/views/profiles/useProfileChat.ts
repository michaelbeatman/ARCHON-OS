import { useCallback, useMemo, useRef, useState } from "react";

import { apiFetch, ApiError, type AgentProfile } from "@/lib/api";
import {
  toChatError,
  type ChatAttachment,
  type ChatError,
  type ChatMessage,
  type ChatProfileOption,
} from "@/components/chat";
import { profileAvatarUrl } from "@/views/profiles/shared";

/**
 * Direct agent chat against a single Hermes profile.
 *
 * Contract (verified in `archon/routers/agent_chat.py:220-331`):
 *
 *   POST /api/v1/agent/chat
 *   {
 *     agent_id:            string            // profile.id, 404 UNKNOWN_AGENT_PROFILE
 *     message:             string            // required, non-empty
 *     attachment_name?:    string | null     // optional label
 *     attachment_content?: string | null     // raw text, server truncates at 6000
 *     history?:            {role: "user"|"assistant", content: string}[]
 *   }
 *   -> {
 *     status: "success", agent_id, agent_name, reply, model,
 *     duration: number, timestamp: "HH:MM:SS", trace_id?, session_id?,
 *     correlation_id?, effective_prompt_info?, prompt_version_info?
 *   }
 *
 * Unlike `POST /api/chat/stream` this endpoint is **not** streaming: it answers
 * one JSON body once the dispatcher returns. The panel therefore shows a
 * "streaming" state only as a pending indicator, and the assistant bubble is
 * filled in one step.
 *
 * Failure modes that must not be rendered as an answer
 * (`D12/HIGH` — error text is never an assistant reply):
 *   403 → `status === "blocked"` (guard), 502 → DISPATCH_FAILED / EMPTY_RESPONSE,
 *   404 → UNKNOWN_AGENT_PROFILE.
 */

export const AGENT_CHAT_API = "/api/v1/agent/chat";

/** The dispatcher allows itself 30 s; the wrapper needs headroom for queueing. */
export const AGENT_CHAT_TIMEOUT_MS = 120_000;

/**
 * Domains where an answer can be acted on with real-world consequences.
 * Matched against `profile.category`, which is stored as the numbered value
 * from `DOMAINS` (e.g. "3. Legal, Tax & Compliance"). Matching is intentionally
 * keyword-based so a renamed/re-numbered category still triggers the notice.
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
  // Only the category is matched, never the profile name: names produced false
  // positives ("Taxonomy" matched `tax`, "Growth Engineering" matched
  // `engineering`). Verified against all 72 profiles in `agent_profiles.json`
  // — exactly the regulated categories 3, 4 and 8 are flagged.
  const category = (profile.category ?? "").toLowerCase();
  return REGULATED_MARKERS.some((marker) => category.includes(marker));
}

/** Wire shape of a single stored turn, as `history` expects it. */
interface HistoryTurn {
  role: "user" | "assistant";
  content: string;
}

/** Per-profile conversation, keyed by `profile.id` in the hook state. */
export interface ProfileConversation {
  messages: ChatMessage[];
  /** The user dismissed the liability banner for this profile. */
  noticeDismissed: boolean;
}

interface AgentChatResponse {
  status?: string;
  agent_id?: string;
  agent_name?: string;
  reply?: string;
  model?: string;
  duration?: number;
  timestamp?: string;
  trace_id?: string | null;
  session_id?: string | null;
}

export interface ProfileChatController {
  /** Conversation for the currently selected profile. */
  messages: ChatMessage[];
  noticeDismissed: boolean;
  pending: boolean;
  uploading: boolean;
  error: ChatError | null;

  send: (payload: { text: string; attachments: ChatAttachment[] }) => void;
  abort: () => void;
  clear: () => void;
  dismissError: () => void;
  dismissNotice: () => void;
  upload: (file: File) => Promise<ChatAttachment | null>;
  profileOption: ChatProfileOption | null;
}

const EMPTY_CONVERSATION: ProfileConversation = { messages: [], noticeDismissed: false };

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

/** Only plain user/assistant text goes into `history` — no markers, no errors. */
function toHistory(messages: ReadonlyArray<ChatMessage>): HistoryTurn[] {
  return messages
    .filter((message) => message.role !== "system" && message.content.trim() && !message.error)
    .map((message) => ({
      role: message.role === "assistant" ? "assistant" : "user",
      content: message.content,
    }));
}

/**
 * Attachments reach the endpoint as `attachment_name` + `attachment_content`.
 *
 * `POST /api/chat/upload` only stores the file and returns its path — it does
 * not return the text, and there is no download route to read it back. So the
 * browser reads the text itself at send time and sends it along. Binary or
 * oversized files cannot be inlined; they are listed by name instead of being
 * silently dropped, and the endpoint truncates at 6000 characters on its side.
 */
const MAX_INLINE_ATTACHMENT_BYTES = 200_000;
const TEXTUAL_FILE = /^(text\/|application\/(json|xml|csv|x-yaml|yaml))/i;

async function readAttachment(
  attachments: readonly ChatAttachment[],
  files: readonly File[],
): Promise<{ name?: string; content?: string; rest: string[] }> {
  const [first, ...rest] = attachments;
  if (!first) return { rest: [] };
  const restNames = rest.map((file) => file.name);

  const raw = files[0];
  const textual = raw && raw.size <= MAX_INLINE_ATTACHMENT_BYTES && TEXTUAL_FILE.test(raw.type || "text/plain");
  if (raw && textual) {
    try {
      const text = await raw.text();
      if (text.trim()) return { name: first.name, content: text, rest: restNames };
    } catch {
      // Fall through: report the file by name rather than failing the turn.
    }
  }
  return { rest: restNames, name: first.name };
}

export function useProfileChat(profile: AgentProfile | null): ProfileChatController {
  const [byProfile, setByProfile] = useState<Record<string, ProfileConversation>>({});
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<{ id: string; error: ChatError } | null>(null);
  const [uploading, setUploading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  /** The profile whose turn is currently in flight, if any. */
  const pendingIdRef = useRef<string | null>(null);
  /**
   * Attachment id → original `File`. `ChatAttachment` only carries metadata, but
   * the endpoint needs the text, so the blob is kept here from upload time until
   * the turn is sent. Entries are dropped after use.
   */
  const fileRef = useRef<Map<string, File>>(new Map());

  const profileId = profile?.id ?? "";
  const conversation = byProfile[profileId] ?? EMPTY_CONVERSATION;
  const error = errorFor && errorFor.id === profileId ? errorFor.error : null;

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

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    pendingIdRef.current = null;
    setPendingFor(null);
  }, []);

  const send = useCallback(
    ({ text, attachments }: { text: string; attachments: ChatAttachment[] }) => {
      const trimmed = text.trim();
      const id = profileId;
      // Exactly one turn in flight at a time — `abortRef` holds a single
      // controller, so a second concurrent turn could not be stopped.
      if (!id || !trimmed || pendingIdRef.current !== null) return;

      pendingIdRef.current = id;
      setPendingFor(id);
      setErrorFor(null);

      const controller = new AbortController();
      abortRef.current = controller;

      const history = toHistory(byProfile[id]?.messages ?? []);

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
        try {
          const files = attachments
            .map((file) => fileRef.current.get(file.id))
            .filter((file): file is File => file !== undefined);
          const attachment = await readAttachment(attachments, files);
          for (const file of attachments) fileRef.current.delete(file.id);
          const composed = attachment.rest.length
            ? `${trimmed}\n\n[Weitere Dateien: ${attachment.rest.join(", ")}]`
            : trimmed;

          const body = {
            agent_id: id,
            message: composed,
            ...(attachment.name ? { attachment_name: attachment.name } : {}),
            ...(attachment.content ? { attachment_content: attachment.content } : {}),
            history,
          };

          const res = await apiFetch<AgentChatResponse>(AGENT_CHAT_API, {
            method: "POST",
            body,
            timeoutMs: AGENT_CHAT_TIMEOUT_MS,
            signal: controller.signal,
          });

          const reply = typeof res?.reply === "string" ? res.reply : "";
          if (!reply.trim()) {
            throw new ApiError("Leere Antwort", {
              status: 502,
              url: AGENT_CHAT_API,
              detail: { code: "EMPTY_RESPONSE" },
            });
          }

          patch(id, (current) => ({
            ...current,
            messages: current.messages.map((message) =>
              message.id === assistantId
                ? {
                    ...message,
                    streaming: false,
                    content: reply,
                    meta: {
                      ...(res?.model ? { model: res.model } : {}),
                      ...(profile?.provider ? { provider: profile.provider } : {}),
                      ...(res?.trace_id ? { note: res.trace_id } : {}),
                    },
                  }
                : message,
            ),
          }));
        } catch (thrown) {
          if (controller.signal.aborted) {
            // An aborted turn has no answer: drop the placeholder instead of
            // leaving an empty assistant bubble behind.
            patch(id, (current) => ({
              ...current,
              messages: current.messages.filter((message) => message.id !== assistantId),
            }));
            return;
          }
          const mapped = toChatError(thrown);
          setErrorFor({ id, error: mapped });
          // The failed turn stays visible with its reason, never as an answer.
          patch(id, (current) => ({
            ...current,
            messages: current.messages
              .filter((message) => message.id !== assistantId)
              .map((message) =>
                message.id === userMessage.id ? { ...message, error: mapped.message } : message,
              ),
          }));
        } finally {
          if (abortRef.current === controller) abortRef.current = null;
          if (pendingIdRef.current === id) pendingIdRef.current = null;
          setPendingFor((current) => (current === id ? null : current));
        }
      })();
    },
    [byProfile, patch, profile?.provider, profileId],
  );

  const clear = useCallback(() => {
    if (!profileId) return;
    abort();
    setErrorFor(null);
    patch(profileId, (current) => ({ ...current, messages: [] }));
  }, [abort, patch, profileId]);

  const dismissError = useCallback(() => setErrorFor(null), []);

  const dismissNotice = useCallback(() => {
    if (!profileId) return;
    patch(profileId, (current) => ({ ...current, noticeDismissed: true }));
  }, [patch, profileId]);

  /**
   * Upload goes through the shared `/api/chat/upload` endpoint; this router has
   * no upload of its own. The file is only referenced later, when the turn is
   * composed — `readAttachment` fetches its text.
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
        }>("/api/chat/upload", { method: "POST", body: form, timeoutMs: 180_000 });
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
    pending: pendingFor === profileId,
    uploading,
    error,
    send,
    abort,
    clear,
    dismissError,
    dismissNotice,
    upload,
    profileOption,
  };
}
