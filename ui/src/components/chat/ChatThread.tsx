import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, MessagesSquare } from "lucide-react";

import { Button, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

import { ChatMessageBubble } from "./ChatMessageBubble";
import type { ChatMessage } from "./types";

/**
 * Scrollable message list with intent-aware auto-scroll.
 *
 * Auto-scroll follows the stream only while the user is already at the bottom.
 * Scrolling up pins the view and surfaces a jump-to-latest button, so a long
 * answer never yanks the reader away from what they were reading.
 */

/** Distance in px from the bottom still treated as "at the bottom". */
const PIN_THRESHOLD_PX = 96;

export interface ChatThreadProps {
  messages: ReadonlyArray<ChatMessage>;
  counterpartName?: string;
  counterpartAvatar?: string | null;
  compact?: boolean;
  onRetry?: () => void;
  onSpeakMessage?: (message: ChatMessage) => void;
  onEditMessage?: (message: ChatMessage) => void;
  onResendMessage?: (message: ChatMessage) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}

export function ChatThread({
  messages,
  counterpartName,
  counterpartAvatar,
  compact = false,
  onRetry,
  onSpeakMessage,
  onEditMessage,
  onResendMessage,
  emptyTitle,
  emptyDescription,
  className,
}: ChatThreadProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pinned, setPinned] = useState(true);
  const [showJump, setShowJump] = useState(false);

  // `pinned` in a ref as well: the scroll listener must read the *current*
  // value without being re-registered on every state change.
  const pinnedRef = useRef(true);
  pinnedRef.current = pinned;

  const isNearBottom = useCallback((node: HTMLDivElement): boolean => {
    return node.scrollHeight - node.scrollTop - node.clientHeight <= PIN_THRESHOLD_PX;
  }, []);

  const onScroll = useCallback(() => {
    const node = scrollRef.current;
    if (!node) return;
    const near = isNearBottom(node);
    setPinned(near);
    setShowJump(!near);
  }, [isNearBottom]);

  const scrollToBottom = useCallback((smooth: boolean) => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTo({
      top: node.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  }, []);

  // The last message's length is the stream pulse: every appended delta
  // changes it, which is exactly when a pinned thread should follow.
  const lastMessage = messages[messages.length - 1];
  const pulse = `${messages.length}:${lastMessage?.content.length ?? 0}:${lastMessage?.streaming ? 1 : 0}`;

  useEffect(() => {
    if (!pinnedRef.current) return;
    scrollToBottom(false);
  }, [pulse, scrollToBottom]);

  // A new conversation starts at the top of the thread, not wherever the
  // previous one was scrolled to.
  useEffect(() => {
    setPinned(true);
    setShowJump(false);
    scrollToBottom(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length === 0]);

  const isEmpty = messages.length === 0;

  return (
    <div className={cn("relative flex-1 min-h-0 flex flex-col", className)}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className={cn(
          "flex-1 min-h-0 overflow-y-auto overflow-x-hidden",
          compact ? "px-2.5 py-2 space-y-3" : "px-4 py-3.5 space-y-4",
        )}
      >
        {isEmpty ? (
          <EmptyState
            icon={<MessagesSquare className="w-5 h-5" />}
            title={emptyTitle ?? t("ui.chat_engine.ready_title", "Bereit für Instruktionen")}
            description={
              emptyDescription ??
              t(
                "ui.chat_engine.ready_hint",
                "Bereit für Instruktionen im Direkt-Dialog oder strukturierte Aufträge im Missions-Modus.",
              )
            }
          />
        ) : (
          messages.map((message) => (
            <ChatMessageBubble
              key={message.id}
              message={message}
              counterpartName={counterpartName}
              counterpartAvatar={counterpartAvatar}
              compact={compact}
              onRetry={onRetry}
              onSpeak={onSpeakMessage}
              onEdit={onEditMessage}
              onResend={onResendMessage}
            />
          ))
        )}
      </div>

      {showJump && !isEmpty && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2">
          <Button
            variant="secondary"
            size="xs"
            className="pointer-events-auto shadow-[var(--shadow-md)]"
            onClick={() => {
              setPinned(true);
              setShowJump(false);
              scrollToBottom(true);
            }}
          >
            <ArrowDown className="w-3 h-3" />
            {t("ui.chat_engine.jump_latest", "Zuletzt")}
          </Button>
        </div>
      )}
    </div>
  );
}
