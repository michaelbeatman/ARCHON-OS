import { Check, Copy, ExternalLink } from "lucide-react";
import type { FreeTierModel } from "@/lib/api";
import type { I18nParams } from "@/lib/i18n";
import { Badge, Button } from "@/components/ui";
import {
  formatAgeBadge,
  formatContextLabel,
  tierBadgeLabel,
  tierBadgeTone,
} from "@/views/watchdog/shared";

export interface FreeTierModelDetailProps {
  model: FreeTierModel;
  copiedField: string | null;
  onCopy: (field: string, text: string) => Promise<void>;
  t: (key: string, fallback?: string, params?: I18nParams) => string;
}

export function FreeTierModelDetail({
  model,
  copiedField,
  onCopy,
  t,
}: FreeTierModelDetailProps) {
  const isPromo = model.tier === "curated_promo";
  const ageLabel = formatAgeBadge(model.days_since_release);
  const snippetJson = JSON.stringify(
    {
      provider: model.provider_label,
      base_url: model.base_url,
      model: model.model_id,
      opencode_ref: model.opencode_ref,
    },
    null,
    2,
  );

  const copyButton = (field: string, label: string, value: string, primary = false) => (
    <Button
      size="xs"
      variant={primary ? "primary" : "secondary"}
      onClick={() => void onCopy(field, value)}
    >
      {copiedField === field ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      {copiedField === field ? "Kopiert!" : label}
    </Button>
  );

  return (
    <div className="space-y-3 select-text">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge tone={tierBadgeTone(model.tier)}>{tierBadgeLabel(model.tier)}</Badge>
          {model.is_codename && <Badge tone="warning">Codename</Badge>}
        </div>
        <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{model.provider_label ?? ""}</span>
      </div>

      <div>
        <h4 className="text-sm font-bold text-[var(--text-primary)] leading-snug">
          {model.name ?? model.model_id}
        </h4>
        <div className="text-xs font-mono font-sans! text-[var(--text-muted)] break-all mt-0.5">
          {model.model_id}
        </div>
      </div>

      {model.description && (
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{model.description}</p>
      )}

      <div className="grid grid-cols-2 gap-2 text-xs font-mono font-sans!">
        <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <div className="text-xs uppercase text-[var(--text-muted)]">
            {isPromo ? "Ablaufdatum" : "Kontext"}
          </div>
          <div className="font-bold text-[var(--text-primary)]">
            {isPromo ? model.expires_at ?? "Befristet" : formatContextLabel(model.context_length)}
          </div>
        </div>
        <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <div className="text-xs uppercase text-[var(--text-muted)]">
            {isPromo ? "Kontext" : "Max Output"}
          </div>
          <div className="font-bold text-[var(--text-primary)]">
            {isPromo
              ? formatContextLabel(model.context_length)
              : model.max_output
                ? `${Math.round(model.max_output / 1000)}k Tok.`
                : "—"}
          </div>
        </div>
        <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <div className="text-xs uppercase text-[var(--text-muted)]">Release / Start</div>
          <div className="font-bold text-[var(--text-primary)]">
            {model.release_date ?? "unbekannt"}
            {ageLabel ? ` (${ageLabel})` : ""}
          </div>
        </div>
        <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          <div className="text-xs uppercase text-[var(--text-muted)]">Im Radar seit</div>
          <div className="font-bold text-[var(--text-primary)]">{model.days_tracked ?? 0} Tag(en)</div>
        </div>
      </div>

      {(model.rate_limit_hint || model.privacy_note) && (
        <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1">
          <div className="text-xs font-mono font-sans! font-bold uppercase text-[var(--text-muted)]">
            Konditionen &amp; Datenschutz
          </div>
          {model.rate_limit_hint && (
            <div className="text-xs text-[var(--text-secondary)]">{model.rate_limit_hint}</div>
          )}
          {model.privacy_note && (
            <div className="text-xs text-[var(--text-secondary)]">{model.privacy_note}</div>
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        <Badge tone={model.tools_supported ? "success" : "neutral"}>
          {model.tools_supported ? "Tool-Calling" : "kein Tool-Calling"}
        </Badge>
        {model.reasoning_supported && <Badge tone="info">Reasoning</Badge>}
        {model.vision_supported && <Badge tone="info">Vision</Badge>}
        {model.open_weights && <Badge tone="accent">Open Weights</Badge>}
        {model.context_length ? (
          <Badge tone="neutral">{formatContextLabel(model.context_length)}</Badge>
        ) : null}
      </div>

      <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
        <div className="text-xs font-mono font-sans! font-bold uppercase text-[var(--text-muted)] pt-2">
          {t("view.watchdog.ft_copy_heading", "1-Klick-Integration")}
        </div>

        {model.opencode_ref && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-sans! text-[var(--text-secondary)]">OpenCode</span>
              {copyButton("opencode", "OpenCode-Ref kopieren", model.opencode_ref, true)}
            </div>
            <pre className="archon-scroll overflow-x-auto p-2 rounded-[var(--radius-sm)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-xs font-mono font-sans! text-[var(--text-primary)] whitespace-pre-wrap break-all">
              {model.opencode_ref}
            </pre>
          </div>
        )}

        {model.base_url && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-sans! text-[var(--text-secondary)]">
                OmniRoute / Base-URL
              </span>
              {copyButton("base_url", "Base-URL kopieren", model.base_url)}
            </div>
            <pre className="archon-scroll overflow-x-auto p-2 rounded-[var(--radius-sm)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-xs font-mono font-sans! text-[var(--text-primary)] whitespace-pre-wrap break-all">
              {model.base_url}
            </pre>
          </div>
        )}

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-sans! text-[var(--text-secondary)]">JSON-Snippet</span>
            {copyButton("snippet", "JSON kopieren", snippetJson)}
          </div>
          <pre className="archon-scroll max-h-40 overflow-auto p-2 rounded-[var(--radius-sm)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-xs font-mono font-sans! text-[var(--text-primary)] whitespace-pre">
            {snippetJson}
          </pre>
        </div>

        {model.source_url && (
          <a
            href={model.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[var(--accent-primary)] hover:underline"
          >
            <ExternalLink className="w-3 h-3" />
            {t("view.watchdog.ft_open_source", "Quelle öffnen")}
          </a>
        )}
      </div>
    </div>
  );
}
