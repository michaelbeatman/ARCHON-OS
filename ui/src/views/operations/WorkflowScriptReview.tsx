import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, Clock, Copy, ExternalLink } from "lucide-react";
import { MarkdownView } from "@/components/ui/MarkdownView";
import type { WorkflowGateContext } from "@/lib/api/kanban";
import { safeExternalUrl } from "@/views/research/format";

interface ScriptScene {
  zeit: string;
  sprechtext: string;
  untertitel: string;
  flow_prompt: string;
}

interface StructuredScript {
  titel: string;
  dauer_sekunden: number;
  einstiege: string[];
  szenen: ScriptScene[];
}

interface SourceItem {
  title: string;
  url: string;
  domain: string;
}

export function CopyButton({ text, label = "Kopieren" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback fuer Kontexte ohne Clipboard-API
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(el);
      }
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1 text-xs font-medium text-[var(--ds-text-primary)] transition hover:bg-[var(--ds-bg-subtle)]"
    >
      {copied ? <Check className="h-3 w-3 text-[var(--ds-success)]" /> : <Copy className="h-3 w-3" />}
      {copied ? "Kopiert" : label}
    </button>
  );
}

function tryParseStructuredScript(nodeOut: Record<string, unknown> | undefined): StructuredScript | null {
  if (!nodeOut) return null;
  let candidate: unknown = nodeOut.parsed_output;
  if (!candidate || typeof candidate !== "object") {
    const raw = String(nodeOut.content ?? "").trim();
    if (!raw) return null;
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    if (!cleaned.startsWith("{")) return null;
    try {
      candidate = JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
  const obj = candidate as Record<string, unknown>;
  const titel = typeof obj.titel === "string" ? obj.titel.trim() : "";
  const dauer = typeof obj.dauer_sekunden === "number" ? obj.dauer_sekunden : Number(obj.dauer_sekunden);
  const rawEinstiege = Array.isArray(obj.einstiege) ? obj.einstiege : [];
  const rawSzenen = Array.isArray(obj.szenen) ? obj.szenen : [];
  if (!titel || !Number.isFinite(dauer) || rawSzenen.length === 0) return null;

  const einstiege = rawEinstiege
    .map((e) => (typeof e === "string" ? e.trim() : ""))
    .filter(Boolean);
  const szenen: ScriptScene[] = rawSzenen
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .map((s) => ({
      zeit: String(s.zeit ?? "").trim(),
      sprechtext: String(s.sprechtext ?? "").trim(),
      untertitel: String(s.untertitel ?? "").trim(),
      flow_prompt: String(s.flow_prompt ?? "").trim(),
    }))
    .filter((s) => s.sprechtext || s.untertitel || s.flow_prompt);

  if (szenen.length === 0) return null;
  return { titel, dauer_sekunden: Math.round(dauer), einstiege, szenen };
}

function extractSources(upstream: Record<string, Record<string, unknown>>): SourceItem[] {
  const seen = new Set<string>();
  const out: SourceItem[] = [];
  for (const nodeOut of Object.values(upstream)) {
    const list = Array.isArray(nodeOut?.sources) ? nodeOut.sources : [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const safe = safeExternalUrl(String(rec.url ?? rec.link ?? "").trim());
      if (!safe || seen.has(safe)) continue;
      seen.add(safe);
      out.push({
        title: String(rec.title ?? rec.name ?? safe).trim() || safe,
        url: safe,
        domain: String(rec.domain ?? "").trim(),
      });
    }
  }
  return out;
}

function ScriptBody({
  script,
  sources,
  hideHooks = false,
}: {
  script: StructuredScript;
  sources: SourceItem[];
  hideHooks?: boolean;
}) {
  const fullSpeech = script.szenen
    .map((s) => s.sprechtext)
    .filter(Boolean)
    .join(" ");

  return (
    <div className="min-w-0 space-y-4" data-testid="workflow-script-review">
      {/* Titel & Dauer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
        <h3 className="min-w-0 flex-1 break-words text-sm font-bold text-[var(--ds-text-primary)]">
          {script.titel}
        </h3>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono font-sans! text-xs font-semibold text-[var(--ds-accent)]">
          <Clock className="h-3 w-3" />
          {script.dauer_sekunden} Sek.
        </span>
      </div>

      {/* Gesamter Sprechtext als Fliestext */}
      <div className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-success)] dark:text-[var(--ds-success)]">
            Gesamter Sprechtext
          </span>
          <CopyButton text={fullSpeech} label="Sprechtext kopieren" />
        </div>
        <p className="select-text break-words text-sm leading-relaxed text-[var(--ds-text-primary)]">
          {fullSpeech}
        </p>
      </div>

      {/* Drei Einstiege */}
      {!hideHooks && script.einstiege.length > 0 && (
        <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
          <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
            Einstiege (1 = Start, 2 &amp; 3 = Alternativen)
          </div>
          <div className="space-y-2">
            {script.einstiege.map((hook, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <span className="inline-block font-mono font-sans! text-xs font-semibold uppercase text-[var(--ds-accent)]">
                    {idx === 0 ? "Start-Einstieg" : `Alternative ${idx}`}
                  </span>
                  <p className="select-text break-words text-xs leading-relaxed text-[var(--ds-text-primary)]">
                    {hook}
                  </p>
                </div>
                <CopyButton text={hook} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Szenen mit Zeit, Untertitel und eingeklapptem Google-Flow-Prompt */}
      <div className="space-y-2">
        <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
          Szenen ({script.szenen.length})
        </div>
        <div className="space-y-2.5">
          {script.szenen.map((szene, idx) => (
            <div
              key={idx}
              className="min-w-0 space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-semibold text-[var(--ds-text-primary)]">
                  {szene.zeit || `Szene ${idx + 1}`}
                </span>
                {szene.untertitel && (
                  <span className="min-w-0 break-words text-xs font-semibold text-[var(--ds-accent)]">
                    Untertitel: {szene.untertitel}
                  </span>
                )}
              </div>
              {szene.sprechtext && (
                <p className="select-text break-words text-xs leading-relaxed text-[var(--ds-text-primary)]">
                  {szene.sprechtext}
                </p>
              )}
              {szene.flow_prompt && (
                <details className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/50 px-2.5 py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--ds-text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <ChevronDown className="h-3.5 w-3.5" />
                      Google-Flow-Prompt anzeigen
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2 border-t border-[var(--ds-border)] pt-2">
                    <p className="select-text break-words font-mono font-sans! text-xs leading-relaxed text-[var(--ds-text-primary)]">
                      {szene.flow_prompt}
                    </p>
                    <CopyButton text={szene.flow_prompt} label="Prompt kopieren" />
                  </div>
                </details>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Quellen als anklickbare Adressen */}
      {sources.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
          <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
            Quellen ({sources.length})
          </div>
          <ul className="space-y-1.5">
            {sources.map((src, idx) => (
              <li key={idx} className="min-w-0 text-xs leading-snug">
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full flex-wrap items-center gap-1 break-all text-[var(--ds-accent)] underline decoration-dotted underline-offset-2 hover:decoration-solid"
                >
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  <span className="font-medium">{src.title}</span>
                  {src.domain && (
                    <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      ({src.domain})
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function WorkflowScriptReview({
  gateContext,
  hideHooks = false,
  hidePackage = false,
}: {
  gateContext: WorkflowGateContext;
  /** Einstiege weglassen, wenn sie schon als Auswahl darüber stehen. */
  hideHooks?: boolean;
  /** Upload-Paket weglassen, wenn es schon als Eingabefelder darüber steht. */
  hidePackage?: boolean;
}) {
  const upstream = gateContext.upstream ?? {};
  const warnings = Array.isArray(gateContext.warnings) ? gateContext.warnings : [];
  const missingNotice = String(gateContext.missing_notice ?? "").trim();
  const isFinalGate = gateContext.node_id === "kv_final_gate";

  const scriptNode = upstream.kv_script;
  const parsedScript = tryParseStructuredScript(scriptNode);
  const scriptRawText = String(scriptNode?.content ?? "").trim();
  const packageText = hidePackage ? "" : String(upstream.kv_package?.content ?? "").trim();
  const sources = extractSources(upstream);

  const otherNodes = Object.entries(upstream).filter(
    ([nid]) => nid !== "kv_script" && nid !== "kv_package" && nid !== "kv_cut" && !(nid === "kv_research" && parsedScript),
  );

  return (
    <div className="min-w-0 space-y-4" data-testid="workflow-gate-context">
      {warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ds-warning)]" />
          <div className="min-w-0 space-y-1">
            {warnings.map((w, idx) => (
              <p key={idx} className="break-words font-medium light:text-black">
                {w}
              </p>
            ))}
          </div>
        </div>
      )}

      {missingNotice && (
        <div className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-xs text-[var(--ds-warning)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-warning)]">
          {missingNotice}
        </div>
      )}

      {/* Haltepunkt 4: Titel, Beschreibung und Hashtags oben */}
      {isFinalGate && packageText && (
        <div className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              Titel, Beschreibung und Hashtags
            </span>
            <CopyButton text={packageText} label="Paket kopieren" />
          </div>
          <MarkdownView text={packageText} className="text-xs text-[var(--ds-text-primary)]" />
        </div>
      )}

      {/* Skript-Ansicht: an Haltepunkt 4 eingeklappt darunter, sonst direkt offen */}
      {parsedScript ? (
        isFinalGate ? (
          <details className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 p-3">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-[var(--ds-text-primary)]">
              <ChevronDown className="h-4 w-4" />
              Skript anzeigen ({parsedScript.titel})
            </summary>
            <div className="mt-3">
              <ScriptBody script={parsedScript} sources={sources} />
            </div>
          </details>
        ) : (
          <ScriptBody script={parsedScript} sources={sources} hideHooks={hideHooks} />
        )
      ) : scriptRawText ? (
        isFinalGate ? (
          <details className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 p-3">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-[var(--ds-text-primary)]">
              <ChevronDown className="h-4 w-4" />
              Skript anzeigen
            </summary>
            <div className="mt-3">
              <MarkdownView text={scriptRawText} className="text-xs text-[var(--ds-text-primary)]" />
            </div>
          </details>
        ) : (
          <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
            <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              Skript
            </div>
            <MarkdownView text={scriptRawText} className="text-xs text-[var(--ds-text-primary)]" />
          </div>
        )
      ) : null}

      {/* Weitere Vorgaengerergebnisse (z. B. aeltere Laeufe oder andere Vorlagen) */}
      {!isFinalGate && packageText && (
        <div className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
          <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
            Upload-Paket
          </div>
          <MarkdownView text={packageText} className="text-xs text-[var(--ds-text-primary)]" />
        </div>
      )}

      {otherNodes.map(([nid, nodeOut]) => {
        const txt = String(nodeOut?.content ?? nodeOut?.summary ?? nodeOut?.result ?? "").trim();
        if (!txt) return null;
        return (
          <div
            key={nid}
            className="space-y-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3"
          >
            <div className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
              Ergebnis: {nid}
            </div>
            <MarkdownView text={txt} className="text-xs text-[var(--ds-text-primary)]" />
          </div>
        );
      })}
    </div>
  );
}
