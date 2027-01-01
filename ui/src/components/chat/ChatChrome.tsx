import { useEffect, useRef, useState } from "react";
import { ChevronDown, DollarSign, FoldVertical, RefreshCw } from "lucide-react";

import { Meter, ProviderModelPicker, Tabs, TextLink } from "@/components/ui";
import { openDialog } from "@/lib/navigate";

/* Bedienelemente rund um einen Chat, gleich im Master Chat und im Agenten-Kader. */

export interface ChatContext {
  percent?: number | null;
  usedTokens?: number | null;
  maxTokens?: number | null;
  messageCount?: number | null;
  error?: string | null;
}

export type ChatRunMode = "direct" | "mission";

export function SoulSwitch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[13px] font-semibold">SOUL</span>
      <Tabs
        aria-label="SOUL-Stufe"
        items={[
          { id: "standard", label: "Standard", title: "Kurzfassung, rund 3.000 Tokens" },
          { id: "pro", label: "Pro", title: "Ausführlich, rund 6.800 Tokens" },
          { id: "full", label: "Full", title: "Vollständige SOUL" },
        ]}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}

export function ModeSwitch({ value, onChange }: { value: ChatRunMode; onChange: (value: ChatRunMode) => void }) {
  return (
    <Tabs<ChatRunMode>
      aria-label="Arbeitsweise"
      items={[
        { id: "direct", label: "Direkt", title: "Der Agent antwortet selbst" },
        { id: "mission", label: "Mission", title: "Der Auftrag wird als Mission geplant und verteilt" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

const count = (value: number | null | undefined) => (typeof value === "number" ? value.toLocaleString("de-DE") : "0");

/** Füllstand des Kontexts in der Fußzeile, „Komprimieren“ ist immer erreichbar. */
function ContextStatus({ context, onCompact }: { context: ChatContext | null; onCompact: () => void }) {
  const percent = typeof context?.percent === "number" ? context.percent : null;
  const text =
    context?.error ??
    (percent === null
      ? "Wird geladen …"
      : `${percent.toLocaleString("de-DE")} % · ${count(context?.usedTokens)} von ${count(context?.maxTokens)} Tokens · ${count(context?.messageCount)} Nachrichten`);
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="text-[13px] font-semibold text-[var(--ds-text-primary)]">Kontext</span>
      <Meter percent={percent ?? 0} tone={percent !== null && percent > 80 ? "bad" : undefined} className="w-20 shrink-0 max-sm:w-12" />
      <span className="min-w-0 truncate text-[13px]" title={text}>
        {text}
      </span>
      <TextLink className="inline-flex shrink-0 items-center gap-1.5" onClick={onCompact} title="Kontext komprimieren">
        <FoldVertical className="h-3.5 w-3.5" />
        Komprimieren
      </TextLink>
    </span>
  );
}

const REASONING = [
  { id: "aus", label: "Aus" },
  { id: "mittel", label: "Mittel" },
  { id: "hoch", label: "Hoch" },
] as const;

export interface ModelMenuProps {
  provider: string;
  model: string;
  reasoning: string;
  onSelectProvider: (provider: string) => void;
  onSelectModel: (model: string) => void;
  onSelectReasoning: (value: string) => void;
  /** Direkt/Mission, wenn der Platz in der Kopfzeile fehlt. */
  mode?: ChatRunMode;
  onSelectMode?: (mode: ChatRunMode) => void;
}

/** Anbieter, Modell und Denkstufe hinter einem Knopf. Gilt nur für diesen Chat. */
export function ModelMenu({
  provider,
  model,
  reasoning,
  onSelectProvider,
  onSelectModel,
  onSelectReasoning,
  mode,
  onSelectMode,
}: ModelMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const shortModel = model.split("/").pop() || "Modell wählen";
  const level = REASONING.find((entry) => entry.id === reasoning)?.label ?? reasoning;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={`${provider} · ${model}`}
        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium hover:bg-[var(--ds-bg-subtle)]"
      >
        <span className="max-w-[220px] truncate max-sm:max-w-[110px]">{shortModel}</span>
        <span className="whitespace-nowrap">
          · {level}
          {mode === "mission" ? " · Mission" : ""}
        </span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open ? (
        <div className="absolute bottom-full right-0 z-50 mb-2 w-[min(460px,86vw)] space-y-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3.5 shadow-[var(--ds-shadow-lg)]">
          <ProviderModelPicker
            compact
            placement="top"
            provider={provider}
            model={model}
            onChange={(next) => {
              if (next.provider !== provider) onSelectProvider(next.provider);
              if (next.model !== model) onSelectModel(next.model);
            }}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-medium">Denkstufe</span>
            <Tabs aria-label="Denkstufe" items={REASONING} value={reasoning} onChange={onSelectReasoning} />
          </div>
          {mode && onSelectMode ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium">Arbeitsweise</span>
              <ModeSwitch value={mode} onChange={onSelectMode} />
            </div>
          ) : null}
          <p className="text-xs text-[var(--ds-text-muted)]">Gilt für diesen Chat. Der Standard im Profil bleibt.</p>
        </div>
      ) : null}
    </div>
  );
}

function dollars(value: number | null | undefined, digits: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "unbekannt";
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
}

/** Fußzeile: Kosten und Preis, Kontext, Aktualisieren und Preiskatalog. */
export function ChatCostLine({
  cost,
  prices,
  onRefresh,
  context,
  onCompact,
}: {
  /** `null`, solange der Chat noch nicht gespeichert ist. */
  cost: number | null;
  prices: { input?: number; output?: number };
  onRefresh: () => void;
  context: ChatContext | null;
  onCompact: () => void;
}) {
  const known = prices.input !== undefined || prices.output !== undefined;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-1.5 text-[12.5px] text-[var(--ds-text-muted)]">
      <span className="font-semibold text-[var(--ds-text-primary)]">Dieser Chat {dollars(cost ?? 0, 4)}</span>
      <span>
        {known ? `Preis je 1 Mio.: Ein ${dollars(prices.input, 2)} · Aus ${dollars(prices.output, 2)}` : "Kein Preis für dieses Modell hinterlegt"}
      </span>
      <ContextStatus context={context} onCompact={onCompact} />
      <span className="ml-auto flex items-center gap-4">
        <TextLink className="inline-flex items-center gap-1.5 font-normal! text-[var(--ds-text-muted)]!" onClick={onRefresh} title="Preise und Kosten neu laden">
          <RefreshCw className="h-3.5 w-3.5" />
          Aktualisieren
        </TextLink>
        <TextLink
          className="inline-flex items-center gap-1.5 font-normal! text-[var(--ds-text-muted)]!"
          onClick={() => openDialog("openLlmPriceCatalogModal")}
        >
          <DollarSign className="h-3.5 w-3.5" />
          Preiskatalog
        </TextLink>
      </span>
    </div>
  );
}
