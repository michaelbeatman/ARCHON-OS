import { isAutomaticRun, type ChatSessionItem } from "./shared.ts";

/* Welcher Chat gehört zu welchem Agenten, und welcher öffnet sich beim Start? Ohne React. */

/** Zuletzt offener Chat; `sessionId: null` ist ein neuer, noch leerer Chat. */
export interface OpenChat {
  sessionId: string | null;
  agentId: string;
}

/** Wer zuletzt geantwortet hat; ohne Antwort der Agent, mit dem der Chat begann. */
export function sessionAgent(session: ChatSessionItem): string {
  return session.last_agent_id || session.profile_name || "";
}

const isOpenTalk = (session: ChatSessionItem) => !session.archived && !isAutomaticRun(session);

/** Jüngstes Gespräch mit einem Agenten. Die Liste kommt nach Aktivität sortiert. */
export function latestChatOf(sessions: ReadonlyArray<ChatSessionItem>, agentId: string): ChatSessionItem | null {
  return sessions.find((session) => isOpenTalk(session) && sessionAgent(session) === agentId) ?? null;
}

/** Startzustand: gewünschter Agent, sonst der zuletzt offene Chat, sonst das jüngste Gespräch. */
export function startChat(
  sessions: ReadonlyArray<ChatSessionItem>,
  requestedAgent: string | null,
  remembered: OpenChat | null,
): OpenChat {
  if (requestedAgent) {
    return { sessionId: latestChatOf(sessions, requestedAgent)?.id ?? null, agentId: requestedAgent };
  }
  if (remembered && remembered.sessionId === null) return remembered;
  const open = sessions.filter((session) => !session.archived);
  const chat =
    open.find((session) => session.id === remembered?.sessionId) ?? open.find(isOpenTalk) ?? open[0];
  return { sessionId: chat?.id ?? null, agentId: chat ? sessionAgent(chat) : "" };
}

const OPEN_KEY = "archon:master-chat-open";
const REQUEST_KEY = "archon:master-chat-request";

function read(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    /* Ohne Speicher startet der Chat mit dem jüngsten Gespräch. */
  }
}

export function rememberOpenChat(chat: OpenChat): void {
  write(OPEN_KEY, JSON.stringify(chat));
}

export function rememberedChat(): OpenChat | null {
  try {
    const value = JSON.parse(read(OPEN_KEY) ?? "null") as Partial<OpenChat> | null;
    if (!value || typeof value.agentId !== "string") return null;
    return { sessionId: typeof value.sessionId === "string" ? value.sessionId : null, agentId: value.agentId };
  } catch {
    return null;
  }
}

/** Aus Kader oder Organigramm: der Master Chat ist dann oft noch nicht geladen, daher gemerkt und gemeldet. */
export function requestMasterChatAgent(agentId: string): void {
  write(REQUEST_KEY, agentId);
  window.dispatchEvent(new CustomEvent("archon:master-chat-profile", { detail: { profileId: agentId, agentId } }));
}

export const requestedAgent = (): string | null => read(REQUEST_KEY);
export const clearRequestedAgent = (): void => write(REQUEST_KEY, null);
