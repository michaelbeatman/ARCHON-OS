import { useMemo, useRef, useState } from "react";
import {
  Paperclip,
  Mic,
  Sparkles,
  Layers,
  Send,
  HelpCircle,
  RefreshCw,
  ChevronDown,
  DollarSign,
  History,
} from "lucide-react";

export type ChatMessage = { id?: string | number; role: "user" | "agent" | "system"; text: string; ts?: string };
export type ChatProfile = {
  id: string;
  person_name?: string;
  name?: string;
  category?: string;
  description?: string;
  avatar_url?: string;
  avatar?: string;
  provider?: string;
  model?: string;
  soul_mode?: string;
};
export type ChatSession = { id: string; title?: string; updated_at?: string };
export type ChatContext = {
  percent?: number | null;
  usedTokens?: number | null;
  maxTokens?: number | null;
  messageCount?: number | null;
  error?: string | null;
};

type Props = {
  profile: ChatProfile | null;
  profiles?: ChatProfile[];
  sessions?: ChatSession[];
  activeSessionId?: string | null;
  messages: ChatMessage[] | null;
  soulMode?: string;
  quarantined?: boolean;
  mode?: "direct" | "mission";
  reasoning?: string;
  context?: ChatContext | null;
  prices?: { input?: number; output?: number };
  models?: string[];
  providers?: string[];
  onSelectProvider?: (provider: string) => void;
  onSelectModel?: (model: string) => void;
  onOpenPriceCatalog?: () => void;
  onOptimizePrompt?: (text: string) => Promise<string>;
  onCompactContext?: () => void;
  onSend?: (text: string) => void;
  onSelectProfile?: (id: string) => void;
  onSelectSession?: (id: string) => void;
  onNewSession?: () => void;
  onSelectSoul?: (id: string) => void;
  onToggleMode?: (mode: "direct" | "mission") => void;
  onSelectReasoning?: (v: string) => void;
  onAttach?: (file: File) => void;
  onPromptStudio?: () => void;
  onQuarantine?: () => void;
  onRefreshCosts?: () => void;
  sessionsPulldown?: boolean;
  compactFooter?: boolean;
  className?: string;
};

const SOUL_MODES: { id: string; label: string }[] = [
  { id: "standard", label: "\u26a1 Standard (~3k)" },
  { id: "pro", label: "\u25ce Pro (~6.8k)" },
  { id: "full", label: "\ud83d\udd25 Full-SOUL" },
];

function formatTokens(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "\u2013";
  return n.toLocaleString("de-DE");
}

function formatMoney(n: number | null | undefined): string {
  // Ehrlich: ohne Preiseintrag "–", nie ein erfundenes $0.00.
  if (typeof n !== "number" || !Number.isFinite(n)) return "–";
  return `$${n.toFixed(2)}`;
}

export function ChatCore({
  profile,
  profiles = [],
  sessions = [],
  activeSessionId = null,
  messages,
  soulMode = "standard",
  quarantined = false,
  mode = "direct",
  reasoning = "mittel",
  context = null,
  prices,
  models,
  providers,
  onSelectProvider,
  onSelectModel,
  onOpenPriceCatalog,
  onOptimizePrompt,
  onCompactContext,
  onSend,
  onSelectProfile,
  onSelectSession,
  onNewSession,
  onSelectSoul,
  onToggleMode,
  onSelectReasoning,
  onAttach,
  onPromptStudio,
  onQuarantine,
  onRefreshCosts,
  sessionsPulldown = true,
  compactFooter = false,
  className,
}: Props) {
  const [input, setInput] = useState("");
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const displayName = profile?.person_name || profile?.name || "Agent";
  const avatarSrc = profile?.avatar_url || profile?.avatar || "/static/avatars/avatar_001.jpg";
  const category = profile?.category ?? "";
  const description = profile?.description ?? "";
  const providerText = profile?.provider || "OmniRoute";
  const modelText = profile?.model || "strict-free-tier-combo-Reasonin\u2026";

  const ctxPercent = typeof context?.percent === "number" ? Math.max(0, Math.min(100, context.percent)) : null;
  const ctxOver = ctxPercent !== null && ctxPercent > 80;

  const footer = useMemo(
    () => ({ provider: providerText, model: modelText }),
    [providerText, modelText],
  );

  const send = () => {
    const text = input.trim();
    if (!text || !onSend) return;
    onSend(text);
    setInput("");
    inputRef.current?.focus();
  };

  const toggleMic = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      window.alert("Sprachaufnahme wird von diesem Browser nicht unterstützt (HTTPS/localhost erforderlich).");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const file = new File(chunks, `diktat_${Date.now()}.webm`, { type: "audio/webm" });
        onAttach?.(file);
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch {
      window.alert("Mikrofon-Zugriff verweigert.");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const activeProfileId = profile?.id ?? "";

  return (
    <div className={`flex h-full flex-col bg-[var(--card)] text-[var(--foreground)] ${className ?? ""}`}>
      {/* Kopfzeile 1: Avatar + Profil-Pulldown + Sessions-Pulldown + Hilfe + SOUL-Umschalter */}
      <div className="flex items-start gap-3 px-4 pt-3">
        <img
          src={avatarSrc}
          alt={displayName}
          className="h-10 w-10 shrink-0 rounded-full border border-[var(--border)] object-cover bg-[var(--secondary)]"
        />
        <div className="relative min-w-0">
          <select
            value={activeProfileId}
            onChange={(e) => onSelectProfile?.(e.target.value)}
            className="h-10 w-72 appearance-none rounded-lg border border-[var(--border)] bg-[var(--card)] pl-3 pr-8 text-base font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          >
            {profiles.length === 0 && activeProfileId && <option value={activeProfileId}>{displayName}</option>}
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {(p.person_name || p.name || p.id)}{p.name ? ` (${p.name})` : ""}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
        </div>
        {sessionsPulldown && (
        <div className="relative shrink-0">
          <select
            value={activeSessionId ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "__new__") {
                onNewSession?.();
                return;
              }
              if (v) onSelectSession?.(v);
            }}
            className="h-10 w-56 appearance-none rounded-lg border border-[var(--border)] bg-[var(--card)] pl-8 pr-8 text-[13px] font-semibold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          >
            <option value="__new__">\uff0b Neue Session</option>
            {sessions.length === 0 && <option value="">Keine Session</option>}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title || s.id}
              </option>
            ))}
            {activeSessionId && !sessions.some((s) => s.id === activeSessionId) && (
              <option value={activeSessionId}>{activeSessionId}</option>
            )}
          </select>
          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]">
            <History className="h-4 w-4" />
          </span>
        </div>
        )}
        <button
          type="button"
          title="Hilfe"
          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onPromptStudio}
          title="Archon Prompt Studio öffnen"
          className="flex h-8 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2 text-[11px] font-semibold hover:bg-[var(--secondary)] transition"
        >
          <Layers className="h-3.5 w-3.5" /> Prompt Studio
        </button>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-[var(--muted-foreground)]">SOUL:</span>
          {SOUL_MODES.map((m) => {
            const active = soulMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectSoul?.(m.id)}
                title={`SOUL-Modus: ${m.label}`}
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                  active
                    ? "border-emerald-500/40 bg-emerald-100 text-emerald-700"
                    : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Kopfzeile 2: Kategorie-Pill + Beschreibung + Badges + Toggle (kompakt) */}
      <div className="flex items-center gap-2 px-4 pb-1 pt-0.5">
        {category && (
          <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
            {category}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--muted-foreground)]">{description}</span>
        <button
          type="button"
          onClick={() => onQuarantine?.()}
          title="Agent in Quarantäne stellen / zurückholen"
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[10px] transition ${
            quarantined
              ? "border-amber-500/50 bg-amber-100 text-amber-700"
              : "border-[var(--border)] bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          }`}
        >
          {quarantined ? "\u26a0 In Quarantäne" : "T Quarantäne"}
        </button>
        <span className="shrink-0 text-[11px] font-bold">Direkt</span>
        <button
          type="button"
          onClick={() => onToggleMode?.(mode === "direct" ? "mission" : "direct")}
          role="switch"
          aria-checked={mode === "mission"}
          title={mode === "mission" ? "In Mission-Modus umschalten" : "In Direkt-Modus umschalten"}
          className="inline-flex h-4 w-8 shrink-0 items-center rounded-full bg-[var(--foreground)] px-0.5"
        >
          <span className={`h-3 w-3 rounded-full bg-[var(--card)] transition-transform ${mode === "mission" ? "translate-x-4" : "translate-x-0"}`} />
        </button>
        <span className={`shrink-0 text-[11px] ${mode === "mission" ? "font-bold text-[var(--foreground)]" : "text-[var(--muted-foreground)]"}`}>Mission</span>
      </div>

      {/* Kontext-Zone — sitzt wie im Legacy-Chat OBEN (unter dem Kopf), kompakt
          in einer Zeile: Meter + Status links, Komprimieren rechts daneben. */}
      {context !== null && (
        <div className="mx-4 mb-1 flex items-center gap-3">
          <div className="h-1.5 w-40 shrink-0 overflow-hidden rounded-full bg-[var(--border)]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${ctxPercent ?? 0}%`,
                background: ctxOver ? "#dc2626" : "var(--accent)",
              }}
            />
          </div>
          <span className="min-w-0 truncate font-mono text-[11px] text-[var(--muted-foreground)]">
            {context.error
              ? context.error
              : ctxPercent === null
                ? "Kontext wird geladen …"
                : `Kontext ${ctxPercent} % · ${formatTokens(context.usedTokens)} / ${formatTokens(context.maxTokens)} Tokens · ${context.messageCount ?? 0} Nachrichten`}
          </span>
          <button
            type="button"
            onClick={onCompactContext}
            disabled={!onCompactContext}
            className="ml-auto shrink-0 rounded-md border border-[var(--border)] bg-transparent px-2 py-0.5 text-[11px] hover:bg-[var(--secondary)] transition disabled:opacity-50"
          >
            Kontext komprimieren
          </button>
        </div>
      )}

      {/* Chat-Fläche */}
      <div className="flex-1 min-h-0 rounded-2xl border border-[var(--border)] bg-[var(--secondary)]/40 shadow-inner mx-3 mb-1 overflow-y-auto">
        {messages === null ? (
          <div className="flex h-full items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--card)] p-8 text-center shadow-sm">
              <img
                src={avatarSrc}
                alt={displayName}
                className="mx-auto h-20 w-20 rounded-xl border border-[var(--border)] object-cover bg-[var(--secondary)]"
              />
              <div className="mt-4 text-2xl font-bold">{displayName}</div>
              <div className="mt-1 font-mono text-sm text-[var(--muted-foreground)]">Spezialist</div>
              {description && (
                <p className="mt-4 text-sm leading-relaxed text-[var(--muted-foreground)]">{description}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 p-4">
            {messages.map((m, i) => {
              if (m.role === "system") {
                return (
                  <div key={m.id ?? i} className="text-center text-xs text-[var(--muted-foreground)]">
                    {m.text}
                  </div>
                );
              }
              if (m.role === "user") {
                return (
                  <div key={m.id ?? i} className="flex justify-end">
                    <div className="max-w-[75%] rounded-2xl rounded-br-sm bg-[var(--accent)] px-4 py-2 text-sm text-white whitespace-pre-wrap">
                      {m.text}
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id ?? i} className="flex items-start gap-2">
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    className="mt-0.5 h-7 w-7 shrink-0 rounded-full border border-[var(--border)] object-cover bg-[var(--secondary)]"
                  />
                  <div className="max-w-[75%] rounded-2xl rounded-bl-sm border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm whitespace-pre-wrap">
                    {m.text}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Eingabeleiste */}
      <div className="mx-3 mb-2 flex items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && onAttach) onAttach(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="Datei anhängen"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition"
        >
          <Paperclip className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => void toggleMic()}
          title={recording ? "Aufnahme stoppen" : "Sprachnachricht aufnehmen"}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${recording ? "border-rose-500 bg-rose-100 text-rose-600" : "border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"}`}
        >
          <Mic className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onPromptStudio}
          title="Werkzeuge / Prompt Studio"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition"
        >
          <Layers className="h-4 w-4" />
        </button>
        <textarea
          ref={inputRef}
          value={input}
          rows={1}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Nachricht an den Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)..."
          className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
        />
        <button
          type="button"
          title="Prompt mit KI optimieren"
          onClick={async () => {
            if (!input.trim() || !onOptimizePrompt) return;
            const optimiert = await onOptimizePrompt(input);
            if (optimiert) setInput(optimiert);
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] transition"
        >
          <Sparkles className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={send}
          className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-[var(--foreground)] px-4 text-sm font-bold text-white hover:opacity-90 transition"
        >
          <span className="text-white">Senden</span> <Send className="h-4 w-4 text-white" />
        </button>
      </div>

      {/* Fußzeile */}
      {!compactFooter && (
        <div className="mx-3 mb-3 flex flex-wrap items-center gap-3 text-xs">
          <span className="font-mono text-[var(--muted-foreground)]">Provider:</span>
          <span className="relative">
            <select
              value={footer.provider}
              onChange={(e) => onSelectProvider?.(e.target.value)}
              className="h-7 appearance-none rounded-md border border-[var(--border)] bg-[var(--card)] pl-2 pr-6 font-mono cursor-pointer focus:outline-none"
            >
              {footer.provider && !(providers ?? []).includes(footer.provider) && (
                <option value={footer.provider}>{footer.provider}</option>
              )}
              {(providers ?? []).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-1 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--muted-foreground)]" />
          </span>
          <button
            type="button"
            onClick={onOpenPriceCatalog ?? onRefreshCosts}
            title="Preis-Katalog öffnen"
            className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-100 px-1.5 py-0.5 text-emerald-700 hover:bg-emerald-200 transition"
          >
            <DollarSign className="h-3 w-3" />
          </button>
          <span className="font-mono text-[var(--muted-foreground)]">Modell:</span>
          <span className="relative">
            <select
              value={footer.model}
              onChange={(e) => onSelectModel?.(e.target.value)}
              className="h-7 appearance-none rounded-md border border-[var(--border)] bg-[var(--card)] pl-2 pr-6 font-mono cursor-pointer focus:outline-none"
            >
              {footer.model && !(models ?? []).includes(footer.model) && (
                <option value={footer.model}>{footer.model}</option>
              )}
              {(models ?? []).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-1 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--muted-foreground)]" />
          </span>
          <button
            type="button"
            onClick={onRefreshCosts}
            title="Preise für dieses Modell aktualisieren"
            className="font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition"
          >
            ≈ Input: <span className="font-bold text-amber-500">{formatMoney(prices?.input)}</span> | Output:{" "}
            <span className="font-bold text-amber-500">{formatMoney(prices?.output)}</span> /1M
          </button>
          <button
            type="button"
            onClick={onRefreshCosts}
            title="Kosten aktualisieren"
            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-[var(--muted-foreground)]">REASONING:</span>
          <span className="relative">
            <select
              value={reasoning}
              onChange={(e) => onSelectReasoning?.(e.target.value)}
              className="h-7 appearance-none rounded-md border border-[var(--border)] bg-[var(--card)] pl-2 pr-6 font-mono cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            >
              <option value="aus">Aus</option>
              <option value="mittel">Mittel</option>
              <option value="hoch">Hoch</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-1 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--muted-foreground)]" />
          </span>
        </div>
      )}
    </div>
  );
}

export default ChatCore;
