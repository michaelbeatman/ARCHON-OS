/* Public surface of the reusable chat kit.
 *
 * Views that need a conversation import from here only:
 *   import { ChatPanel } from "@/components/chat";
 */

export { ChatPanel } from "./ChatPanel";
export { ChatThread } from "./ChatThread";
export { ChatComposer } from "./ChatComposer";
export { ChatMessageBubble, ChatErrorBanner } from "./ChatMessageBubble";

export { ChatCostLine, ContextBar, ModelMenu, ModeSwitch, SoulSwitch, type ChatContext, type ChatRunMode } from "./ChatChrome";
export { toggleSpeech } from "./speak";

export {
  isAbort,
  toChatError,
  unpackDetail,
  kindForStreamError,
  errorTitle,
  errorHint,
  errorTone,
  type ChatError,
  type ChatErrorKind,
  type ChatBannerTone,
} from "./errors";

export {
  formatClock,
  formatDay,
  formatBytes,
  formatTokens,
  initialsOf,
  intlLocale,
  clipLength,
  hasContent,
} from "./format";

export type {
  ChatAttachment,
  ChatComposerChange,
  ChatMessage,
  ChatMessageMeta,
  ChatPanelProps,
  ChatProfileOption,
  ChatRole,
} from "./types";
