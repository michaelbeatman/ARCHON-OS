/**
 * ReportTemplateDesigner (M96) — Visueller Drag-&-Drop-Nachrichten- & Rückfrage-Baukasten
 * für Telegram (zuerst), Desktop-Popup und zukünftige eigene App.
 *
 * 3-Spalten-Layout:
 *  1. Links: Fertige Elemente zum Ziehen (oder Klicken) in die Nachricht
 *  2. Mitte: Platzierte Elemente umsortieren, bearbeiten und mit Variablen füllen
 *  3. Rechts: Echte Live-Vorschau (Telegram-Nachricht mit Inline-Buttons / Popup)
 */
import { useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  FileText,
  GripVertical,
  Heading,
  Minus,
  MousePointerClick,
  Paperclip,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

type BlockKind = "header" | "summary" | "kpi" | "warning" | "buttons" | "attachment" | "divider";
type ChannelKind = "telegram" | "popup" | "app";

interface MessageBlock {
  id: string;
  kind: BlockKind;
  title: string;
  content: string;
  buttons?: string[];
}

interface PaletteDef {
  kind: BlockKind;
  label: string;
  desc: string;
  defaultTitle: string;
  defaultContent: string;
  defaultButtons?: string[];
}

const STORAGE_KEY = "archon_m96_message_template_v2";

const ELEMENT_PALETTE: ReadonlyArray<PaletteDef> = [
  {
    kind: "header",
    label: "Kopfzeile / Titel",
    desc: "Fetter Einstieg für die Nachricht",
    defaultTitle: "Kopfzeile",
    defaultContent: "Freigabe erforderlich: {{projekt_name}}",
  },
  {
    kind: "summary",
    label: "Zusammenfassung",
    desc: "Kerninhalt oder Frage des Agenten",
    defaultTitle: "Zusammenfassung",
    defaultContent: "{{fazit}}",
  },
  {
    kind: "kpi",
    label: "KPI- / Status-Zeile",
    desc: "Agent, Laufzeit und Kosten auf einen Blick",
    defaultTitle: "Kennzahlen",
    defaultContent: "Agent: {{agent_name}} · Kosten: {{kosten_eur}} · Status: {{status}}",
  },
  {
    kind: "warning",
    label: "Risiko- / Veto-Box",
    desc: "Hervorgehobene Warnung oder Skeptiker-Veto",
    defaultTitle: "Risikohinweis",
    defaultContent: "Achtung: {{risiko_hinweis}}",
  },
  {
    kind: "buttons",
    label: "Antwort- / Freigabe-Buttons",
    desc: "Klickbare Telegram-Inline-Buttons",
    defaultTitle: "Aktionen",
    defaultContent: "",
    defaultButtons: ["Freigeben", "Ablehnen", "Rückfrage"],
  },
  {
    kind: "attachment",
    label: "Dateianhang / Artefakt",
    desc: "Link oder Datei aus dem Projekt-Ordner",
    defaultTitle: "Anhang",
    defaultContent: "{{artefakt_datei}}",
  },
  {
    kind: "divider",
    label: "Trennlinie",
    desc: "Visuelle Abgrenzung zwischen Blöcken",
    defaultTitle: "Trennlinie",
    defaultContent: "────────────────",
  },
];

const QUICK_VARS = [
  "{{projekt_name}}",
  "{{task_titel}}",
  "{{agent_name}}",
  "{{fazit}}",
  "{{kosten_eur}}",
  "{{risiko_hinweis}}",
  "{{artefakt_datei}}",
  "{{status}}",
];

const SAMPLE_DATA: Record<string, string> = {
  "{{projekt_name}}": "Q4 Launch Kampagne",
  "{{task_titel}}": "LinkedIn-Carousel freigeben",
  "{{agent_name}}": "Dr. Robert Neumann",
  "{{fazit}}": "Der Entwurf ist geprüft (Score 94/100). Soll der Beitrag heute um 14:00 Uhr eingeplant werden?",
  "{{kosten_eur}}": "0,04 EUR",
  "{{risiko_hinweis}}": "Externer Versand erfordert deine Bestätigung (HITL).",
  "{{artefakt_datei}}": "launch_carousel_v2.pdf",
  "{{status}}": "Wartet auf Freigabe",
};

const DEFAULT_BLOCKS: MessageBlock[] = [
  {
    id: "blk_1",
    kind: "header",
    title: "Kopfzeile",
    content: "Freigabe erforderlich: {{projekt_name}}",
  },
  {
    id: "blk_2",
    kind: "summary",
    title: "Zusammenfassung",
    content: "{{fazit}}",
  },
  {
    id: "blk_3",
    kind: "kpi",
    title: "Kennzahlen",
    content: "Agent: {{agent_name}} · Kosten: {{kosten_eur}}",
  },
  {
    id: "blk_4",
    kind: "warning",
    title: "Risikohinweis",
    content: "{{risiko_hinweis}}",
  },
  {
    id: "blk_5",
    kind: "buttons",
    title: "Aktionen",
    content: "",
    buttons: ["Freigeben", "Ablehnen", "Rückfrage"],
  },
];

function renderSample(text: string): string {
  let out = text;
  for (const [k, v] of Object.entries(SAMPLE_DATA)) {
    out = out.split(k).join(v);
  }
  return out;
}

function blockIcon(kind: BlockKind) {
  switch (kind) {
    case "header":
      return <Heading className="h-3.5 w-3.5 text-[var(--ds-accent)]" />;
    case "summary":
      return <FileText className="h-3.5 w-3.5 text-[var(--ds-accent)]" />;
    case "kpi":
      return <BarChart3 className="h-3.5 w-3.5 text-[var(--ds-accent)]" />;
    case "warning":
      return <AlertTriangle className="h-3.5 w-3.5 text-[var(--ds-warning)]" />;
    case "buttons":
      return <MousePointerClick className="h-3.5 w-3.5 text-[var(--ds-success)]" />;
    case "attachment":
      return <Paperclip className="h-3.5 w-3.5 text-[var(--ds-accent)]" />;
    case "divider":
      return <Minus className="h-3.5 w-3.5 text-[var(--ds-text-muted)]" />;
  }
}

function loadSaved(): { name: string; channel: ChannelKind; blocks: MessageBlock[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.blocks) && parsed.blocks.length > 0) {
        return {
          name: String(parsed.name || "Standard Telegram-Rückfrage"),
          channel: (parsed.channel as ChannelKind) || "telegram",
          blocks: parsed.blocks as MessageBlock[],
        };
      }
    }
  } catch {
    /* ignore */
  }
  return { name: "Standard Telegram-Rückfrage", channel: "telegram", blocks: DEFAULT_BLOCKS };
}

export function ReportTemplateDesigner() {
  const initial = loadSaved();
  const [templateName, setTemplateName] = useState(initial.name);
  const [channel, setChannel] = useState<ChannelKind>(initial.channel);
  const [blocks, setBlocks] = useState<MessageBlock[]>(initial.blocks);
  const [selectedId, setSelectedId] = useState<string | null>(initial.blocks[0]?.id ?? null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const addBlockFromDef = (def: PaletteDef) => {
    const nb: MessageBlock = {
      id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      kind: def.kind,
      title: def.defaultTitle,
      content: def.defaultContent,
      buttons: def.defaultButtons ? [...def.defaultButtons] : undefined,
    };
    setBlocks((prev) => [...prev, nb]);
    setSelectedId(nb.id);
    setSavedNotice(null);
  };

  const moveBlock = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      if (item) next.splice(target, 0, item);
      return next;
    });
  };

  const updateBlock = (id: string, patch: Partial<MessageBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setSavedNotice(null);
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleSave = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: templateName, channel, blocks }));
      setSavedNotice(`Template „${templateName}“ (${channel.toUpperCase()}) gespeichert.`);
    } catch {
      setSavedNotice("Speichern im Browser-Speicher fehlgeschlagen.");
    }
  };

  const handleReset = () => {
    setTemplateName("Standard Telegram-Rückfrage");
    setChannel("telegram");
    setBlocks(DEFAULT_BLOCKS);
    setSelectedId(DEFAULT_BLOCKS[0]?.id ?? null);
    localStorage.removeItem(STORAGE_KEY);
    setSavedNotice("Auf Standard-Telegram-Vorlage zurückgesetzt.");
  };

  return (
    <div className="flex h-full flex-col gap-3" data-testid="report-template-designer">
      {/* Kopfzeile: Template-Name, Zielkanal & Speichern */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            className="w-60 text-xs font-semibold"
            aria-label="Template-Name"
          />
          <div className="inline-flex rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-0.5 text-xs">
            {(
              [
                { id: "telegram", label: "Telegram" },
                { id: "popup", label: "Desktop-Popup" },
                { id: "app", label: "Eigene App" },
              ] as const
            ).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannel(ch.id)}
                className={cn(
                  "cursor-pointer rounded px-2.5 py-1 font-medium transition",
                  channel === ch.id
                    ? "bg-[var(--ds-accent)] text-white"
                    : "text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)]",
                )}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Standard
          </Button>
          <Button size="sm" variant="primary" onClick={handleSave} data-testid="m96-save-btn">
            <Save className="h-3.5 w-3.5" aria-hidden />
            Speichern
          </Button>
        </div>
      </div>

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {savedNotice}
        </div>
      )}

      {/* 3-Spalten Baukasten */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-12">
        {/* 1. Links: Ziehelemente */}
        <div className="space-y-2 overflow-y-auto rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 lg:col-span-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
            1. Elemente ziehen oder klicken
          </div>
          <div className="space-y-1.5">
            {ELEMENT_PALETTE.map((def) => (
              <div
                key={def.kind}
                draggable
                onDragStart={(e) => e.dataTransfer.setData("application/x-archon-msg-block", def.kind)}
                onClick={() => addBlockFromDef(def)}
                data-testid={`m96-palette-${def.kind}`}
                className="flex cursor-grab items-start gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-2 transition hover:border-[var(--ds-accent)] active:cursor-grabbing"
              >
                <div className="mt-0.5 shrink-0">{blockIcon(def.kind)}</div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--ds-text-primary)]">{def.label}</div>
                  <div className="text-xs leading-tight text-[var(--ds-text-muted)]">{def.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Mitte: Drop-Zone & Block-Editor */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const kind = e.dataTransfer.getData("application/x-archon-msg-block") as BlockKind;
            const def = ELEMENT_PALETTE.find((d) => d.kind === kind);
            if (def) addBlockFromDef(def);
          }}
          data-testid="m96-drop-canvas"
          className="space-y-2 overflow-y-auto rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border-strong)] bg-[var(--ds-bg-page)] p-3 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
              2. Dein Nachrichten-Aufbau ({blocks.length} Elemente)
            </span>
            <span className="text-xs text-[var(--ds-text-muted)]">Hierher ziehen zum Hinzufügen</span>
          </div>

          {blocks.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--ds-text-muted)]">
              Ziehe Elemente von links hier hinein, um deine Telegram- oder Rückfrage-Nachricht aufzubauen.
            </div>
          ) : (
            <div className="space-y-2">
              {blocks.map((blk, idx) => {
                const isSel = selectedId === blk.id;
                return (
                  <div
                    key={blk.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-archon-msg-block-idx", String(idx));
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const rawIdx = e.dataTransfer.getData("application/x-archon-msg-block-idx");
                      if (!rawIdx) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const fromIdx = Number.parseInt(rawIdx, 10);
                      if (!Number.isFinite(fromIdx) || fromIdx === idx || fromIdx < 0 || fromIdx >= blocks.length) {
                        return;
                      }
                      setBlocks((prev) => {
                        const copy = [...prev];
                        const [moved] = copy.splice(fromIdx, 1);
                        if (!moved) return prev;
                        copy.splice(idx, 0, moved);
                        return copy;
                      });
                    }}
                    onClick={() => setSelectedId(blk.id)}
                    className={cn(
                      "space-y-2 rounded-[var(--ds-radius-md)] border bg-[var(--ds-bg-surface)] p-2.5 transition",
                      isSel ? "border-[var(--ds-accent)] ring-1 ring-[var(--ds-accent)]/30" : "border-[var(--ds-border)]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 cursor-grab active:cursor-grabbing" title="Zum Umsortieren ziehen">
                        <GripVertical className="h-3.5 w-3.5 text-[var(--ds-text-muted)]" />
                        {blockIcon(blk.kind)}
                        <span className="text-xs font-semibold text-[var(--ds-text-primary)]">{blk.title}</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(idx, -1);
                          }}
                          disabled={idx === 0}
                          className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)] disabled:opacity-30"
                          title="Nach oben"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveBlock(idx, 1);
                          }}
                          disabled={idx === blocks.length - 1}
                          className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)] disabled:opacity-30"
                          title="Nach unten"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeBlock(blk.id);
                          }}
                          className="cursor-pointer rounded p-1 text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]"
                          title="Entfernen"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    {blk.kind === "buttons" ? (
                      <div className="space-y-1">
                        <label className="block text-xs text-[var(--ds-text-muted)]">
                          Button-Beschriftungen (kommagetrennt):
                        </label>
                        <Input
                          value={(blk.buttons || []).join(", ")}
                          onChange={(e) =>
                            updateBlock(blk.id, {
                              buttons: e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="text-xs"
                        />
                      </div>
                    ) : blk.kind !== "divider" ? (
                      <div className="space-y-1.5">
                        <textarea
                          rows={blk.kind === "summary" ? 3 : 2}
                          value={blk.content}
                          onChange={(e) => updateBlock(blk.id, { content: e.target.value })}
                          className="w-full rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-1.5 font-mono font-sans! text-xs text-[var(--ds-text-primary)] focus:border-[var(--ds-accent)] focus:outline-none"
                        />
                        {isSel && (
                          <div className="flex flex-wrap gap-1">
                            {QUICK_VARS.map((v) => (
                              <button
                                key={v}
                                type="button"
                                onClick={() => updateBlock(blk.id, { content: `${blk.content}${blk.content ? " " : ""}${v}` })}
                                className="cursor-pointer rounded border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-text-secondary)] hover:border-[var(--ds-accent)] hover:text-[var(--ds-accent)]"
                              >
                                +{v}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Rechts: Echte Live-Vorschau (Telegram / Popup / App) */}
        <div className="flex flex-col gap-2 overflow-y-auto rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
              3. Live-Vorschau ({channel.toUpperCase()})
            </span>
            <Badge tone="success" className="text-xs">
              Beispieldaten aktiv
            </Badge>
          </div>

          <div
            className={cn(
              "flex flex-1 flex-col justify-between rounded-xl border p-3",
              channel === "telegram"
                ? "border-[var(--ds-border)] bg-[#e6eef8] dark:bg-slate-900"
                : "border-[var(--ds-border)] bg-[var(--ds-bg-page)]",
            )}
          >
            <div className="space-y-2">
              {/* Bot-Header */}
              <div className="flex items-center gap-2 border-b border-black/10 pb-2 dark:border-white/10">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ds-accent)] text-white">
                  <Send className="h-3 w-3" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ds-text-primary)]">Archon OS Bot</div>
                  <div className="text-xs text-[var(--ds-text-muted)]">
                    {channel === "telegram" ? "Telegram-Rückfrage" : channel === "popup" ? "Desktop-Benachrichtigung" : "Mobile App Push"}
                  </div>
                </div>
              </div>

              {/* Nachrichten-Bubble */}
              <div className="space-y-2 rounded-xl bg-[var(--ds-bg-surface)] p-3 text-xs shadow-sm">
                {blocks.map((blk) => {
                  if (blk.kind === "buttons") return null;
                  if (blk.kind === "divider") {
                    return <hr key={blk.id} className="border-[var(--ds-border)]" />;
                  }
                  const txt = renderSample(blk.content);
                  if (blk.kind === "header") {
                    return (
                      <div key={blk.id} className="text-xs font-bold text-[var(--ds-text-primary)]">
                        {txt}
                      </div>
                    );
                  }
                  if (blk.kind === "warning") {
                    return (
                      <div
                        key={blk.id}
                        className="rounded-md border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-1.5 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]"
                      >
                        {txt}
                      </div>
                    );
                  }
                  if (blk.kind === "kpi") {
                    return (
                      <div
                        key={blk.id}
                        className="rounded-md bg-[var(--ds-bg-subtle)] px-2 py-1 font-mono font-sans! text-xs text-[var(--ds-text-secondary)]"
                      >
                        {txt}
                      </div>
                    );
                  }
                  if (blk.kind === "attachment") {
                    return (
                      <div key={blk.id} className="inline-flex items-center gap-1.5 font-mono font-sans! text-xs text-[var(--ds-accent)]">
                        <Paperclip className="h-3 w-3" />
                        {txt}
                      </div>
                    );
                  }
                  return (
                    <p key={blk.id} className="whitespace-pre-wrap text-xs leading-snug text-[var(--ds-text-secondary)]">
                      {txt}
                    </p>
                  );
                })}
                <div className="text-right font-mono font-sans! text-xs text-[var(--ds-text-muted)]">20:30 ✓✓</div>
              </div>

              {/* Telegram-Inline-Buttons unter der Bubble */}
              {blocks
                .filter((b) => b.kind === "buttons" && (b.buttons?.length ?? 0) > 0)
                .map((blk) => (
                  <div key={blk.id} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {(blk.buttons || []).map((label, i) => (
                      <button
                        key={i}
                        type="button"
                        className="cursor-default rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]/90 px-2 py-1.5 text-center text-xs font-semibold text-[var(--ds-accent)] shadow-xs"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ReportTemplateDesigner;
