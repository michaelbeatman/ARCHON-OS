import { useCallback, useState } from "react";

import { cn } from "@/lib/cn";

import { ChatComposer } from "./ChatComposer";
import { ChatErrorBanner } from "./ChatMessageBubble";
import { ChatThread } from "./ChatThread";
import { toChatError } from "./errors";
import type { ChatAttachment, ChatPanelProps } from "./types";

/**
 * The assembled chat surface: banner → thread → composer.
 *
 * Fully controlled — it owns only the draft attachment list, because that is
 * purely presentational state. All conversation state and every request live in
 * the calling view's hook.
 */
export function ChatPanel({
  messages,
  onSend,
  onAbort,
  streaming = false,
  error,
  onDismissError,
  onRetry,
  compact = false,
  lockedProfileId,
  allowUpload = false,
  allowModelPicker = false,
  placeholder,
  emptyTitle,
  emptyDescription,
  onUpload,
  uploading = false,
  uploadAccept = ".pdf,.txt,.csv,.md,.json,.png,.jpg,.jpeg,.webp",
  profiles,
  models,
  profileId,
  modelId,
  onProfileChange,
  onModelChange,
  onSpeakMessage,
  onEditMessage,
  onResendMessage,
  allowDictation,
  promptChips,
  onOptimizePrompt,
  composerTextInject,
  header,
  className,
}: ChatPanelProps) {
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((current) => current.filter((file) => file.id !== id));
  }, []);

  const handleUpload = useCallback(
    async (file: File): Promise<ChatAttachment | null> => {
      if (!onUpload) return null;
      setLocalError(null);
      try {
        const attachment = await onUpload(file);
        if (attachment) {
          setAttachments((current) => [...current, attachment]);
        }
        return attachment;
      } catch (uploadError) {
        // 413/403 surface here instead of vanishing into the console.
        setLocalError(toChatError(uploadError).message);
        return null;
      }
    },
    [onUpload],
  );

  const handleSend = useCallback(
    (text: string, pending: ChatAttachment[]) => {
      setLocalError(null);
      onSend({ text, attachments: pending });
      setAttachments([]);
    },
    [onSend],
  );

  const activeError = localError
    ? { kind: "invalid" as const, status: 0, message: localError }
    : error;

  // Identity of the assistant side: the locked profile wins, otherwise the
  // selected profile, so the bubble header and avatar stay in sync with the
  // picker without a second prop.
  const activeProfile =
    profiles?.find((profile) => profile.id === (lockedProfileId ?? profileId)) ?? null;

  return (
    <div
      className={cn(
        "flex flex-col min-h-0 min-w-0 flex-1 bg-[var(--surface-canvas)]",
        className,
      )}
    >
      {header}

      {(activeError || onDismissError) && activeError && (
        <div className={compact ? "px-2.5 pt-2" : "px-4 pt-3"}>
          <ChatErrorBanner
            error={activeError}
            onDismiss={() => {
              setLocalError(null);
              onDismissError?.();
            }}
            onRetry={onRetry}
          />
        </div>
      )}

      <ChatThread
        messages={messages}
        counterpartName={activeProfile?.personName || activeProfile?.name}
        counterpartAvatar={activeProfile?.avatarUrl}
        compact={compact}
        onRetry={onRetry}
        onSpeakMessage={onSpeakMessage}
        onEditMessage={onEditMessage}
        onResendMessage={onResendMessage}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      />

      <ChatComposer
        onSend={handleSend}
        onAbort={onAbort}
        streaming={streaming}
        placeholder={placeholder}
        compact={compact}
        allowUpload={allowUpload && Boolean(onUpload)}
        onUpload={handleUpload}
        uploading={uploading}
        uploadAccept={uploadAccept}
        attachments={attachments}
        onRemoveAttachment={removeAttachment}
        allowModelPicker={allowModelPicker}
        lockedProfileId={lockedProfileId}
        profiles={profiles}
        models={models}
        profileId={profileId}
        modelId={modelId}
        onProfileChange={onProfileChange}
        onModelChange={onModelChange}
        allowDictation={allowDictation}
        promptChips={promptChips}
        onOptimizePrompt={onOptimizePrompt}
        composerTextInject={composerTextInject}
      />
    </div>
  );
}
