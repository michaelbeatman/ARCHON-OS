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
          className="px-1 py-0.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-bg-subtle)] border border-[var(--ds-border)] font-mono text-[0.9em] text-[var(--ds-text-primary)]"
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
  1: "text-[1.18em] font-bold tracking-tight text-[var(--ds-text-primary)] mt-1",
  2: "text-[1.1em] font-bold tracking-tight text-[var(--ds-text-primary)] mt-1",
  3: "text-[1.04em] font-bold text-[var(--ds-text-primary)]",
  4: "text-[1em] font-semibold text-inherit",
  5: "text-[0.96em] font-semibold text-inherit",
  6: "text-[0.9em] font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]",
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
        <p className="text-[length:inherit] leading-relaxed text-inherit">
          <InlineText text={block.text} />
        </p>
      );
    case "bullet":
      return (
        <ul className="space-y-1 pl-4 list-disc marker:text-[var(--ds-text-muted)]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[length:inherit] leading-relaxed text-inherit">
              <InlineText text={item} />
            </li>
          ))}
        </ul>
      );
    case "ordered":
      return (
        <ol className="space-y-1 pl-4 list-decimal marker:text-[var(--ds-text-muted)] marker:text-[0.9em]">
          {block.items.map((item, index) => (
            <li key={index} className="text-[length:inherit] leading-relaxed text-inherit">
              <InlineText text={item} />
            </li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-[color-mix(in_srgb,var(--ds-accent)_40%,transparent)] pl-3 py-0.5 text-[length:inherit] leading-relaxed italic text-inherit">
          <InlineText text={block.text} />
        </blockquote>
      );
    case "rule":
      return <hr className="border-t border-[var(--ds-border)] my-1" />;
    case "code":
      return (
        <pre className="select-text whitespace-pre-wrap break-words rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 font-mono text-[0.9em] leading-relaxed text-inherit">
          {block.text}
        </pre>
      );
    case "table":
      return (
        <div className="max-w-full overflow-x-auto rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[var(--ds-bg-subtle)]">
              <tr>
                {block.headers.map((header, idx) => (
                  <th
                    key={idx}
                    className="border-b border-[var(--ds-border)] px-2.5 py-1.5 font-semibold text-[var(--ds-text-primary)] align-top break-words"
                  >
                    <InlineText text={header} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[var(--ds-border)] last:border-b-0">
                  {block.headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-2.5 py-1.5 align-top leading-relaxed text-inherit break-words"
                    >
                      <InlineText text={row[cIdx] ?? ""} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
    <div data-testid="ui.markdown" className={cn("os-markdown text-[14px] space-y-2 select-text", className)}>
      {resolved.map((block, index) => (
        <MarkdownBlock key={index} block={block} />
      ))}
    </div>
  );
}
