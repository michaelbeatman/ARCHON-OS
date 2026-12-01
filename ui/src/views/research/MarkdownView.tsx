import { parseInline, type InlineToken, type MdBlock } from "@/views/research/markdown";

/**
 * Markdown is rendered as React elements — never as an HTML string. That keeps
 * the dossier reader free of `dangerouslySetInnerHTML` while still showing
 * headings, lists, quotes and inline emphasis.
 */

function InlineText({ text }: { text: string }) {
  return <>{renderInline(parseInline(text))}</>;
}

export function renderInline(tokens: ReadonlyArray<InlineToken>): React.ReactNode[] {
  return tokens.map((token, index) => {
    if (token.kind === "bold") {
      return (
        <strong key={index} className="font-semibold text-[var(--text-primary)]">
          {token.text}
        </strong>
      );
    }
    if (token.kind === "code") {
      return (
        <code
          key={index}
          className="px-1 py-0.5 rounded-[var(--radius-xs)] bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)]"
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
          className="text-[var(--accent-primary)] underline decoration-dotted underline-offset-2 hover:decoration-solid break-all"
        >
          {token.text}
        </a>
      );
    }
    return <span key={index}>{token.text}</span>;
  });
}

const HEADING_CLASSES: Record<number, string> = {
  1: "text-sm font-bold tracking-tight text-[var(--text-primary)] mt-1",
  2: "text-[13px] font-bold tracking-tight text-[var(--text-primary)] mt-1",
  3: "text-xs font-bold text-[var(--text-primary)]",
  4: "text-xs font-semibold text-[var(--text-secondary)]",
  5: "text-[11.5px] font-semibold text-[var(--text-secondary)]",
  6: "text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]",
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
        <p className="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
          <InlineText text={block.text} />
        </p>
      );
    case "bullet":
      return (
        <ul className="space-y-1 pl-4 list-disc marker:text-[var(--text-muted)]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );
    case "ordered":
      return (
        <ol className="space-y-1 pl-4 list-decimal marker:text-[var(--text-muted)] marker:text-[10.5px]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
              <InlineText text={item} />
            </li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-[var(--accent-primary)]/40 pl-3 py-0.5 text-[11.5px] leading-relaxed italic text-[var(--text-secondary)]">
          <InlineText text={block.text} />
        </blockquote>
      );
    case "rule":
      return <hr className="border-t border-[var(--border-subtle)] my-1" />;
    case "code":
      return (
        <pre className="select-text whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
          {block.text}
        </pre>
      );
    default:
      return null;
  }
}

export function MarkdownView({ blocks }: { blocks: ReadonlyArray<MdBlock> }) {
  return (
    <div className="space-y-2 select-text">
      {blocks.map((block, index) => (
        <MarkdownBlock key={index} block={block} />
      ))}
    </div>
  );
}
