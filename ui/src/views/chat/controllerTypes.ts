import type { ChatProfile } from "@/views/ChatCore";
import type {
  ChatAttachment,
  ChatError,
  ChatMessage,
} from "@/components/chat";

import type { ChatMode, ChatSessionItem } from "./shared";

/** Kontext-Status der aktiven Sitzung (`GET /api/chat/context-status`). */
export interface ChatContextState {
  percent: number | null;
  usedTokens?: number | null;
  maxTokens?: number | null;
  messageCount?: number | null;
  error?: string | null;
}

/**
 * The controller surface handed to the view (Paket 4b: volle Parität mit
 * dem früheren `MasterChatCore` — Provider-/Modell-Overrides mit Preisen,
 * SOUL pro Profil, Quarantäne, Kontext/Kompakt, Prompt-Optimize,
 * Anhang-Queue, Inbox-Brücke).
 */
export interface MasterChatController {
  sessions: ChatSessionItem[];
  messages: ChatMessage[];
  profiles: ChatProfile[];
  /** Modelle, gefiltert nach aktivem Provider-Override. */
  models: string[];
  allModels: string[];
  providers: string[];

  sessionsLoading: boolean;
  messagesLoading: boolean;
  streaming: boolean;
  uploading: boolean;

  activeSessionId: string | null;
  profileId: string;
  /** Effektives Modell (Override ?? Profil-Modell). */
  modelId: string;
  providerOverride: string | null;
  modelOverride: string | null;
  prices: { input?: number; output?: number };
  soulMode: string;
  quarantined: boolean;
  ctx: ChatContextState | null;
  pendingAttachments: ChatAttachment[];
  reasoning: string;

  error: ChatError | null;
  sessionError: ChatError | null;

  selectSession: (sessionId: string) => void;
  startNewSession: () => void;
  renameSession: (sessionId: string, title: string) => Promise<boolean>;
  sendMessage: (text: string, attachments?: ChatAttachment[]) => Promise<void>;
  abort: () => void;
  uploadFile: (file: File) => Promise<ChatAttachment | null>;
  attachFile: (file: File) => Promise<void>;
  setProfileId: (id: string) => void;
  setModelId: (id: string) => void;
  selectProvider: (provider: string) => void;
  selectModel: (model: string) => void;
  selectSoul: (mode: string) => Promise<void>;
  toggleQuarantine: () => Promise<void>;
  compactContext: () => Promise<void>;
  optimizePrompt: (text: string) => Promise<string>;
  refreshPrices: () => Promise<void>;
  reloadSessions: () => Promise<void>;
  dismissError: () => void;
  retryLast: () => void;
  mode: ChatMode;
  setMode: (mode: ChatMode) => void;
  setReasoning: (value: string) => void;
}
