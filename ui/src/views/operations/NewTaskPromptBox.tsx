/**
 * Master-Chat-Eingabemodul für das „Neue autonome Aufgabe“-Modal:
 * - Trusted-Modus [T] & SOUL-Tiefe (Standard / Pro / Full-SOUL)
 * - Textarea mit Clipboard-Bild-Paste + Anhang-Vorschauleiste
 * - Icon-Leiste: Datei anhängen, Spracheingabe (Diktat), Prompt Studio, KI Prompt-Optimierer
 * - Provider-, Modell-, Preis-Katalog- und Reasoning-Leiste darunter
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CircleDollarSign,
  Flame,
  Layers,
  Mic,
  Paperclip,
  RefreshCw,
  Sparkles,
  Target,
  X,
  Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  TASK_PROVIDERS,
  TASK_REASONING_OPTIONS,
  type NewTaskDraft,
  type SoulMode,
} from "./newTaskModel";

export interface CatalogModelEntry {
  id: string;
  name?: string;
  provider?: string;
  input_cost_per_1m?: number;
  output_cost_per_1m?: number;
  prompt_price?: number;
  completion_price?: number;
}

export interface AttachedTaskFile {
  file: File;
  name: string;
  sizeLabel: string;
}

export interface NewTaskPromptBoxProps {
  draft: NewTaskDraft;
  onPatch: (patch: Partial<NewTaskDraft>) => void;
  attachment: AttachedTaskFile | null;
  onAttachmentChange: (next: AttachedTaskFile | null) => void;
  onSubmitShortcut: () => void;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function NewTaskPromptBox({
  draft,
  onPatch,
  attachment,
  onAttachmentChange,
  onSubmitShortcut,
}: NewTaskPromptBoxProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const [dictating, setDictating] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [promptHint, setPromptHint] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogModelEntry[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const res = await apiFetch<{ models?: CatalogModelEntry[]; data?: CatalogModelEntry[] }>("/api/v1/models/catalog");
      const list = Array.isArray(res?.models) ? res.models : Array.isArray(res?.data) ? res.data : [];
      setCatalog(list);
    } catch {
      /* Katalog optional; Dropdown bleibt mit Default nutzbar */
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // SurePrompts-Einfügen direkt in das Aufgaben-Promptfeld übernehmen
  useEffect(() => {
    const onSurePrompt = (ev: Event) => {
      const text = (ev as CustomEvent<{ text?: string }>).detail?.text;
      if (typeof text === "string" && text.trim()) {
        onPatch({ body: text });
      }
    };
    window.addEventListener("archon:sureprompt-applied", onSurePrompt as EventListener);
    return () => window.removeEventListener("archon:sureprompt-applied", onSurePrompt as EventListener);
  }, [onPatch]);

  // Diktat beim Unmount sauber stoppen
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const filteredModels = useMemo(() => {
    const prov = draft.provider_override.toLowerCase();
    if (!prov || prov === "omniroute") return catalog.slice(0, 120);
    const matching = catalog.filter(
      (m) => (m.provider || "").toLowerCase().includes(prov) || m.id.toLowerCase().includes(prov),
    );
    return (matching.length > 0 ? matching : catalog).slice(0, 120);
  }, [catalog, draft.provider_override]);

  const selectedModelMeta = useMemo(
    () => catalog.find((m) => m.id === draft.model_override) ?? null,
    [catalog, draft.model_override],
  );

  const costEstimate = useMemo(() => {
    if (!selectedModelMeta) return "≈ Input: $0.00 | Output: $0.00 /1M";
    const inp = Number(selectedModelMeta.input_cost_per_1m ?? selectedModelMeta.prompt_price ?? 0);
    const out = Number(selectedModelMeta.output_cost_per_1m ?? selectedModelMeta.completion_price ?? 0);
    return `≈ Input: $${inp.toFixed(2)} | Output: $${out.toFixed(2)} /1M`;
  }, [selectedModelMeta]);

  const attachFile = useCallback(
    (file: File | undefined | null) => {
      if (!file) return;
      onAttachmentChange({
        file,
        name: file.name || "datei",
        sizeLabel: `${(file.size / 1024).toFixed(1)} KB`,
      });
    },
    [onAttachmentChange],
  );

  const handlePaste = useCallback(
    (ev: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = ev.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && item.kind === "file" && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            ev.preventDefault();
            const ts = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
            attachFile(new File([blob], `screenshot_${ts}.png`, { type: blob.type || "image/png" }));
            return;
          }
        }
      }
    },
    [attachFile],
  );

  const toggleDictation = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setPromptHint("Spracherkennung wird in diesem Browser nicht unterstützt (Chrome/Edge empfohlen).");
      return;
    }
    if (dictating) {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setDictating(false);
      return;
    }
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "de-DE";
    const baseText = draft.body.trim() ? `${draft.body.trim()} ` : "";
    rec.onresult = (ev) => {
      let spoken = "";
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        spoken += ev.results[i]?.[0]?.transcript ?? "";
      }
      onPatch({ body: `${baseText}${spoken}` });
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    recognitionRef.current = rec;
    setPromptHint(null);
    setDictating(true);
    rec.start();
  }, [dictating, draft.body, onPatch]);

  const handleOptimizePrompt = useCallback(async () => {
    const raw = draft.body.trim() || draft.title.trim();
    if (!raw || optimizing) return;
    setOptimizing(true);
    setPromptHint(null);
    try {
      const res = await apiFetch<{ optimized_prompt?: string; content?: string }>("/api/prompts/optimize", {
        method: "POST",
        body: { prompt: raw, agent_id: draft.assignee || undefined },
      });
      const improved = (res?.optimized_prompt || res?.content || "").trim();
      if (improved) {
        onPatch({ body: improved });
        setPromptHint("Prompt im 5-Felder-SOP-Format optimiert.");
      }
    } catch {
      setPromptHint("Prompt-Optimierer derzeit nicht erreichbar.");
    } finally {
      setOptimizing(false);
    }
  }, [draft.assignee, draft.body, draft.title, onPatch, optimizing]);

  const soulButtons: ReadonlyArray<{ id: SoulMode; label: string; icon: React.ReactNode }> = [
    { id: "compact", label: "Standard (~3k)", icon: <Zap className="w-3 h-3 shrink-0" /> },
    { id: "pro", label: "Pro (~6.8k)", icon: <Target className="w-3 h-3 shrink-0" /> },
    { id: "full", label: "Full-SOUL", icon: <Flame className="w-3 h-3 shrink-0" /> },
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label
          htmlFor="ops-task-body"
          className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)]"
        >
          Beschreibung / Prompt / Ziel
        </label>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onPatch({ trusted_input: !draft.trusted_input })}
            title="Dual-LLM Quarantäne: Klick aktiviert/deaktiviert den Trusted-Modus [T]."
            className={cn(
              "px-2 py-1 rounded-lg border font-mono text-xs font-bold flex items-center gap-1.5 transition cursor-pointer select-none",
              draft.trusted_input
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                : "border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                draft.trusted_input ? "bg-emerald-500" : "bg-zinc-400",
              )}
            />
            <span>T</span>
          </button>

          <div
            className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-0.5 text-xs font-mono gap-0.5"
            title="SOUL.md Experten-Tiefe für diese Aufgabe"
          >
            {soulButtons.map((btn) => {
              const active = draft.soul_mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onPatch({ soul_mode: btn.id })}
                  className={cn(
                    "inline-flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
                  )}
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {attachment && (
        <div className="px-3 py-2 bg-[var(--surface-muted)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 font-mono truncate">
            <Paperclip className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[var(--text-muted)]">Anhang:</span>
            <span className="truncate font-semibold text-[var(--text-primary)]">{attachment.name}</span>
            <span className="text-[var(--text-muted)]">({attachment.sizeLabel})</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onAttachmentChange(null);
              if (fileInputRef.current) fileInputRef.current.value = "";
            }}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Anhang entfernen"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="border border-[var(--border-default)] rounded-xl p-2 bg-[var(--surface-base)] focus-within:border-[var(--ds-accent)] transition">
        <textarea
          id="ops-task-body"
          rows={6}
          value={draft.body}
          onChange={(e) => onPatch({ body: e.target.value })}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmitShortcut();
          }}
          placeholder="Detaillierte Aufgabenstellung, Kriterien, Kontext oder Screenshot per Strg+V einfügen..."
          className="w-full px-2 py-1.5 text-xs bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none leading-relaxed resize-y select-text"
        />

        <div className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={fileInputRef}
              type="file"
              onChange={(e) => attachFile(e.target.files?.[0])}
              className="hidden"
              accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--surface-muted)] text-[var(--text-primary)] transition cursor-pointer"
              title="Datei anhängen (PDF, TXT, CSV, MD, Bild, Code)"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleDictation}
              className={cn(
                "p-2 rounded-lg border transition cursor-pointer flex items-center gap-1",
                dictating
                  ? "border-red-500 text-red-500 bg-red-500/10 animate-pulse"
                  : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--surface-muted)] text-[var(--text-primary)]",
              )}
              title={dictating ? "Diktat läuft — klicken zum Stoppen" : "Spracheingabe / Diktat starten"}
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSurePromptsModal" } }))
              }
              className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--ds-accent)] hover:text-white text-[var(--text-primary)] transition cursor-pointer"
              title="Archon Prompt Studio (Vorlagen-Bibliothek)"
            >
              <Layers className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleOptimizePrompt()}
              disabled={optimizing || (!draft.body.trim() && !draft.title.trim())}
              className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--ds-accent)] hover:text-white disabled:opacity-40 text-[var(--text-primary)] transition cursor-pointer"
              title="KI Prompt-Optimierer (5-Felder SOP-Format)"
            >
              <Sparkles className={cn("w-4 h-4", optimizing && "animate-spin")} />
            </button>
          </div>

          {promptHint && <span className="text-xs text-[var(--text-muted)] font-mono">{promptHint}</span>}
        </div>
      </div>

      {/* Provider / Modell / Preis-Katalog / Reasoning-Leiste */}
      <div className="px-1 flex items-center justify-between gap-2 flex-wrap text-xs font-mono">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-[var(--text-secondary)] uppercase">PROVIDER:</span>
          <select
            value={draft.provider_override}
            onChange={(e) => onPatch({ provider_override: e.target.value, model_override: "" })}
            className="bg-[var(--surface-base)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs font-mono text-[var(--text-primary)] cursor-pointer"
          >
            {TASK_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }))
            }
            className="p-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-emerald-600 cursor-pointer"
            title="Preise & Modell-Katalog öffnen"
          >
            <CircleDollarSign className="w-3.5 h-3.5" />
          </button>
          <span className="font-semibold text-[var(--text-secondary)] uppercase">MODELL:</span>
          <select
            value={draft.model_override}
            onChange={(e) => onPatch({ model_override: e.target.value })}
            className="bg-[var(--surface-base)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs font-mono text-[var(--text-primary)] max-w-[240px] cursor-pointer"
          >
            <option value="">OmniRoute Default (Auto)</option>
            {draft.model_override && !filteredModels.some((m) => m.id === draft.model_override) && (
              <option value={draft.model_override}>{draft.model_override}</option>
            )}
            {filteredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name || m.id}
              </option>
            ))}
          </select>
          <span className="text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--surface-muted)]">
            {costEstimate}
          </span>
          <button
            type="button"
            onClick={() => void loadCatalog()}
            className="p-1 rounded-md hover:bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Modell-Katalog aktualisieren"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loadingCatalog && "animate-spin")} />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-semibold text-[var(--text-secondary)] uppercase">REASONING:</span>
          <select
            value={draft.reasoning_effort}
            onChange={(e) => onPatch({ reasoning_effort: e.target.value })}
            className="bg-[var(--surface-base)] border border-[var(--border-subtle)] rounded-md px-2 py-1 text-xs font-mono text-[var(--text-primary)] cursor-pointer"
            title="Reasoning-Grad"
          >
            {TASK_REASONING_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
