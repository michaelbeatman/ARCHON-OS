import { parseInline, parseMarkdownBlocks, type InlineToken, type MdBlock } from "@/views/research/markdown";
import { cn } from "@/lib/cn";

/**
 * MarkdownView — Markdown als React-Elemente (nie als HTML-String, daher
 * kein dangerouslySetInnerHTML). Zentralisiert aus views/research/
 * MarkdownView.tsx (dort bleibt bis DS-3 ein Re-Export).
 *
 * Nutzung: entweder vorparste Blöcke (<MarkdownView blocks={...} />) oder
 * Rohtext (<MarkdownView text={...} />).
 */

function InlineText({ text }: { text: string }) {
  return <>{renderInline(parseInline(text))}</>;
}

export function renderInline(tokens: ReadonlyArray<InlineToken>): React.ReactNode[] {
  return tokens.map((token, index) => {
    if (token.kind === "bold") {
      return (
        <strong key={index} className="font-semibold text-[var(--ds-text-primary)]">
          {token.text}
        </strong>
      );
    }
    if (token.kind === "code") {
      return (
        <code
          key={index}
          className="px-1 py-0.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-bg-subtle)] border border-[var(--ds-border)] font-mono text-[11px] text-[var(--ds-text-primary)]"
        >
          {token.text}
        </code>
      );
    }
    if (token.kind === "link") {
      return (
        <a
          key={index}
          href={token.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--ds-accent)] underline decoration-dotted underline-offset-2 hover:decoration-solid break-all"
        >
          {token.text}
        </a>
      );
    }
    return <span key={index}>{token.text}</span>;
  });
}

const HEADING_CLASSES: Record<number, string> = {
  1: "text-sm font-bold tracking-tight text-[var(--ds-text-primary)] mt-1",
  2: "text-[13px] font-bold tracking-tight text-[var(--ds-text-primary)] mt-1",
  3: "text-xs font-bold text-[var(--ds-text-primary)]",
  4: "text-xs font-semibold text-[var(--ds-text-secondary)]",
  5: "text-[11.5px] font-semibold text-[var(--ds-text-secondary)]",
  6: "text-[11px] font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]",
};

function MarkdownBlock({ block }: { block: MdBlock }) {
  switch (block.kind) {
    case "heading": {
      const className = HEADING_CLASSES[block.level] ?? HEADING_CLASSES[6];
      return (
        <p className={className}>
          <InlineText text={block.text} />
        </p>
      );
    }
    case "paragraph":
      return (
        <p className="text-[11.5px] leading-relaxed text-[var(--ds-text-secondary)]">
          <InlineText text={block.text} />
        </p>
      );
    case "bullet":
      return (
        <ul className="space-y-1 pl-4 list-disc marker:text-[var(--ds-text-muted)]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[11.5px] leading-relaxed text-[var(--ds-text-secondary)]">
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );
    case "ordered":
      return (
        <ol className="space-y-1 pl-4 list-decimal marker:text-[var(--ds-text-muted)] marker:text-[10.5px]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[11.5px] leading-relaxed text-[var(--ds-text-secondary)]">
              <InlineText text={item} />
            </li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-[color-mix(in_srgb,var(--ds-accent)_40%,transparent)] pl-3 py-0.5 text-[11.5px] leading-relaxed italic text-[var(--ds-text-secondary)]">
          <InlineText text={block.text} />
        </blockquote>
      );
    case "rule":
      return <hr className="border-t border-[var(--ds-border)] my-1" />;
    case "code":
      return (
        <pre className="select-text whitespace-pre-wrap break-words rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--ds-text-secondary)]">
          {block.text}
        </pre>
      );
    default:
      return null;
  }
}

export interface MarkdownViewProps {
  /** Vorparste Blöcke (Parser: parseMarkdownBlocks aus views/research/markdown). */
  blocks?: ReadonlyArray<MdBlock>;
  /** Oder Roh-Markdowntext — wird intern geparst. */
  text?: string;
  className?: string;
}

export function MarkdownView({ blocks, text, className }: MarkdownViewProps) {
  const resolved = blocks ?? (text ? parseMarkdownBlocks(text) : []);
  return (
    <div data-testid="ui.markdown" className={cn("os-markdown space-y-2 select-text", className)}>
      {resolved.map((block, index) => (
        <MarkdownBlock key={index} block={block} />
      ))}
    </div>
  );
}
