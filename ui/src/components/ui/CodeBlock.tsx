import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/cn";

export interface CodeBlockProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  code: string;
  /** Sprach-Label in der Kopfzeile (z. B. "json", "yaml", "bash"). */
  language?: string;
  /** Optionaler Titel der Kopfzeile. */
  title?: React.ReactNode;
}

/** CodeBlock — Monospace-Anzeige (Code/JSON/YAML) mit Kopfzeile + Copy-Knopf. */
export function CodeBlock({ code, language, title, className, ...props }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Zwischenablage nicht verfügbar */
    }
  };

  return (
    <div
      className={cn(
        "os-code-block overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]",
        className,
      )}
      {...props}
    >
      {(title || language) && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ds-border)] px-3 py-1.5">
          <span className="min-w-0 truncate font-mono text-[10.5px] font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">
            {title ?? language}
            {title && language ? <span className="ml-2 font-normal normal-case">· {language}</span> : null}
          </span>
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Code kopieren"
            title="Code kopieren"
            className="shrink-0 cursor-pointer rounded p-1 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-elevated)] hover:text-[var(--ds-text-primary)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--ds-success)]" aria-hidden />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        </div>
      )}
      <div className="flex items-start justify-between gap-2">
        <pre className="min-w-0 flex-1 overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-[var(--ds-text-secondary)] select-text">
          {code}
        </pre>
        {!title && !language ? (
          <button
            type="button"
            onClick={() => void copy()}
            aria-label="Code kopieren"
            title="Code kopieren"
            className="m-1.5 shrink-0 cursor-pointer rounded p-1 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-elevated)] hover:text-[var(--ds-text-primary)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--ds-success)]" aria-hidden />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        ) : null}
      </div>
    </div>
  );
}
