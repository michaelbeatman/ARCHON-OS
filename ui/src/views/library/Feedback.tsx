import { type ReactNode } from "react";
import { Banner as DsBanner, type BannerTone } from "@/components/ui";
import { gateReason, payloadTooLargeReason, type ActionError } from "./errors";

export type Tone = BannerTone;

/** DS-3: dünner Wrapper über dem zentralen Banner. */
function LibraryBanner({
  tone = "info",
  title,
  children,
  onDismiss,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {children}
    </DsBanner>
  );
}

/**
 * Renders 401/403/503 as an actionable hint and 413 as a size explanation —
 * everything else falls back to a plain danger banner.
 */
export function GateHint({ error }: { error: ActionError }) {
  if (error.status === 413) {
    return (
      <LibraryBanner tone="warning" title="Datei zu groß (HTTP 413)">
        {payloadTooLargeReason(error.maxBytes)}
      </LibraryBanner>
    );
  }

  if (error.status !== 401 && error.status !== 403 && error.status !== 503) {
    return (
      <LibraryBanner tone="danger" title="Fehler">
        {error.message}
      </LibraryBanner>
    );
  }

  return (
    <DsBanner
      tone="warning"
      title={`Zugriff eingeschränkt (HTTP ${error.status})`}
      description={gateReason(error.status)}
    >
      <p className="break-words font-mono font-sans! text-xs">{error.message}</p>
    </DsBanner>
  );
}
