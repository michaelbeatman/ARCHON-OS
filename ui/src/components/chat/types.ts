/* Shared chat contract — no React, no HTTP.
 *
 * This module is the single public surface of the chat kit. Views that only
 * *render* a conversation (Agenten-Kader, Hilfe, Boardroom) import from here
 * and from `ChatPanel`, and never need the transport internals.
 */

import type { ChatError } from "./errors";

export type ChatRole = "user" | "assistant" | "system";

/** A file the user attached to the outgoing turn. */
export interface ChatAttachment {
  /** Stable key for React lists and removal. */
  id: string;
  /** Original client-side filename, shown in the chip. */
  name: string;
  /** Bytes, as reported by `POST /api/chat/upload`. */
  size?: number;
  /** Vault-relative/absolute path returned by the upload endpoint. */
  path?: string;
  /** Server-side filename (timestamp-prefixed), when already uploaded. */
  filename?: string;
}

/** Badges rendered under a bubble. Every field is optional so a partially
 *  known turn still renders honestly instead of inventing model metadata. */
export interface ChatMessageMeta {
  model?: string;
  provider?: string;
  /** Completion tokens as reported by the `done` SSE frame. */
  tokens?: number;
  /** Provenance of the answer, e.g. the Zero-Egress local route. */
  note?: string;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  /** Agent, der diese Antwort geschrieben hat; unabhängig von der Auswahl oben. */
  agentId?: string;
  /** Plain text or markdown. Rendered by `MarkdownView`, never as HTML. */
  content: string;
  /** Epoch milliseconds. */
  createdAt?: number;
  attachments?: ChatAttachment[];
  meta?: ChatMessageMeta;
  /** `true` while the assistant turn is still being appended to. */
  streaming?: boolean;
  /** Server error string attached to a failed turn. */
  error?: string;
  /** Compaction marker (`[COMPACTION_MARKER | …]`) shown as a system note. */
  marker?: string;
  /** Grouped mission receipts / host-state notices. */
  notices?: string[];
}

/** One selectable agent profile. `id` is the value posted as `agent_id`. */
export interface ChatProfileOption {
  id: string;
  name?: string;
  personName?: string;
  category?: string;
  provider?: string;
  model?: string;
  avatarUrl?: string | null;
}

export interface ChatComposerChange {
  text: string;
  attachments: ChatAttachment[];
}

/**
 * Props of `<ChatPanel />`.
 *
 * The panel is deliberately *controlled*: it owns no conversation state and
 * performs no requests. Every view supplies its own hook, so the same markup
 * can serve the master chat, an agent card drawer or an embedded help widget.
 */
export interface ChatPanelProps {
  messages: ReadonlyArray<ChatMessage>;
  /** Called with the composed turn when the user submits. */
  onSend: (payload: ChatComposerChange) => void;
  /** Vorlesen einer Assistant-Nachricht (TTS, Paket 5b). */
  onSpeakMessage?: (message: ChatMessage) => void;
  /** User-Nachricht in den Composer laden (Edit, Paket 5b). */
  onEditMessage?: (message: ChatMessage) => void;
  /** User-Nachricht erneut senden (Resend, Paket 5b). */
  onResendMessage?: (message: ChatMessage) => void;
  /** Mikrofon-Diktat im Composer anzeigen (SpeechRecognition, Paket 5b). */
  allowDictation?: boolean;
  /** Prompt-Vorlagen-Chips über dem Composer (Paket 5b). */
  promptChips?: ReadonlyArray<{ label: string; text: string }>;
  /** Prompt-Optimierung für den Composer-Text (Paket 5b). */
  onOptimizePrompt?: (text: string) => Promise<{ text: string; fallback?: boolean } | string>;
  /** Externe Texteingabe in den Composer (Edit/Recall, Paket 5b). */
  composerTextInject?: { text: string; nonce: number } | null;
  /** Called by the stop button while `streaming` is true. */
  onAbort?: () => void;
  /** While true the composer is locked and the stop button is offered. */
  streaming?: boolean;
  /** Classified transport error; rendered as a banner above the thread. */
  error?: ChatError | null;
  /** Dismisses `error`. Omit to hide the banner's close button. */
  onDismissError?: () => void;
  /** Retry hook for the last failed turn. */
  onRetry?: () => void;

  /** Dense layout for drawers/embedded use (smaller avatars, no header). */
  compact?: boolean;
  /** Locks the profile picker to one agent (agent-card chat). */
  lockedProfileId?: string;
  /** Shows the upload button. Defaults to `false`. */
  allowUpload?: boolean;
  placeholder?: string;
  /** Text shown when `messages` is empty. */
  emptyTitle?: string;
  emptyDescription?: string;
  /** Upload handler. When omitted the upload button is hidden. */
  onUpload?: (file: File) => Promise<ChatAttachment | null>;
  /** Currently uploading file name, used to disable the composer. */
  uploading?: boolean;
  /** File input accept filter. */
  uploadAccept?: string;

  /** Profile options for the picker. */
  profiles?: ReadonlyArray<ChatProfileOption>;
  profileId?: string;

  /** „Aufgabe daraus machen“ an jeder Antwort. */
  onCreateTask?: (message: ChatMessage) => void;
  /** Name und Bild zu einer Agenten-ID, für Übergabe-Karten. */
  resolvePerson?: (id: string) => { name: string; avatarUrl?: string | null } | null;
  onPromptStudio?: () => void;
  /** Modell-Knopf im Eingabefeld. */
  modelControl?: React.ReactNode;
  /** Zeile unter dem Eingabefeld, z. B. Kosten. */
  footer?: React.ReactNode;
  /** Ersetzt den Standardhinweis im leeren Chat. */
  emptyState?: React.ReactNode;

  /** Extra content rendered between banner and thread (e.g. KPI strip). */
  header?: React.ReactNode;
  className?: string;
}
