import type {
  ChatAttachment,
  ChatError,
  ChatMessage,
  ChatModelOption,
  ChatProfileOption,
} from "@/components/chat";

import type { ChatMode, ChatSessionItem } from "./shared";

/**
 * The controller surface handed to the view.
 *
 * Declared apart from `useMasterChat` so the view imports one contract instead
 * of relying on an inferred return type, and so the hook file stays under the
 * size limit.
 */
export interface MasterChatController {
  sessions: ChatSessionItem[];
  messages: ChatMessage[];
  profiles: ChatProfileOption[];
  models: ChatModelOption[];

  sessionsLoading: boolean;
  messagesLoading: boolean;
  streaming: boolean;
  uploading: boolean;

  activeSessionId: string | null;
  profileId: string;
  modelId: string;

  error: ChatError | null;
  sessionError: ChatError | null;

  selectSession: (sessionId: string) => void;
  startNewSession: () => void;
  renameSession: (sessionId: string, title: string) => Promise<boolean>;
  sendMessage: (text: string, attachments: ChatAttachment[]) => Promise<void>;
  abort: () => void;
  uploadFile: (file: File) => Promise<ChatAttachment | null>;
  setProfileId: (id: string) => void;
  setModelId: (id: string) => void;
  reloadSessions: () => Promise<void>;
  dismissError: () => void;
  retryLast: () => void;
  mode: ChatMode;
  setMode: (mode: ChatMode) => void;
}
