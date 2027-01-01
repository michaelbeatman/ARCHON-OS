import type { AgentProfile, ChatStoredMessage } from "@/lib/api";
import type { ChatMessage, ChatProfileOption } from "@/components/chat";
import { profileAvatarUrl } from "@/views/profiles/shared";

import { toEpochMs, type ChatSessionItem } from "./shared";
import { splitTransparency } from "./streamParser";

/**
 * Mapping helpers between the backend wire shapes and the chat-kit shapes.
 *
 * Kept apart from the controller so the conversions stay pure and testable —
 * nothing in here touches React state or `fetch`.
 */

/** `GET /api/hermes/profiles` → picker option. */
export function toProfileOption(profile: AgentProfile): ChatProfileOption {
  return {
    id: profile.id,
    name: profile.name,
    personName: profile.person_name,
    category: profile.category,
    provider: profile.provider,
    model: profile.model,
    avatarUrl: profileAvatarUrl(profile),
  };
}

/**
 * `GET /api/chat/sessions/{id}/messages` row → `ChatMessage`.
 *
 * Stored turns keep the transparency footer inside `content`; it is lifted into
 * `meta` here so a reloaded session looks identical to a streamed one.
 */
export function mapStoredMessages(rows: ReadonlyArray<ChatStoredMessage>): ChatMessage[] {
  return rows.map((row, index) => {
    const role = row.role === "assistant" || row.role === "system" ? row.role : "user";
    const split = splitTransparency(row.content ?? "");
    return {
      id: row.id !== undefined ? `stored-${row.id}` : `stored-${index}-${role}`,
      role,
      agentId: split.agentId,
      content: split.body,
      createdAt: toEpochMs(row.timestamp),
      meta: split.model ? { model: split.model } : undefined,
    };
  });
}

/** Applies a local title change without refetching the whole list. */
export function applySessionTitle(
  sessions: ReadonlyArray<ChatSessionItem>,
  sessionId: string,
  title: string,
): ChatSessionItem[] {
  return sessions.map((session) =>
    session.id === sessionId ? { ...session, title, display_name: title } : session,
  );
}
