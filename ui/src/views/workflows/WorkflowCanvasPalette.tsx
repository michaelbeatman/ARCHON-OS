/**
 * Untere Baustein-Palette des 1:1 Workflow-Matrix-Editors.
 * 7 Original-Kategorien aus `workflow_templates_studio.js` + dynamische Node-Plugins.
 */

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";

export interface PaletteItem {
  type: string;
  label: string;
  icon: string;
  desc: string;
  adapter?: string;
}

export interface NodePluginParamField {
  key?: string;
  name?: string;
  label?: string;
  type?: string;
  port_type?: string;
  required?: boolean;
  description?: string;
  default?: unknown;
}

export interface NodePluginEntry {
  plugin_id: string;
  label: string;
  category?: string;
  icon?: string;
  description?: string;
  adapter?: string;
  aex?: boolean;
  params_schema?: NodePluginParamField[];
}

export const PALETTE_CATEGORIES = [
  { id: "standard", label: "Standard", icon: "⚙️" },
  { id: "aex", label: "ARCX & Tools", icon: "🧩" },
  { id: "audio", label: "Musik & Audio", icon: "🎵" },
  { id: "video", label: "Video & Schnitt", icon: "🎬" },
  { id: "design", label: "Bild & Design", icon: "🖼️" },
  { id: "docs", label: "Dokumente & Slides", icon: "📑" },
  { id: "research", label: "Research & Scraping", icon: "🔍" },
  { id: "business", label: "Publishing & Business", icon: "📅" },
] as const;

export const STANDARD_PALETTE_ITEMS: ReadonlyArray<PaletteItem> = [
  { type: "agent", label: "Agent", icon: "🤖", desc: "Einzelner KI-Spezialist mit Prompt & Tools" },
  { type: "fanout", label: "Parallel / Fanout", icon: "⚡", desc: "Parallele Zweige mit Quorum-Zusammenführung" },
  { type: "gate", label: "HITL-Gate", icon: "🛡️", desc: "Menschliche Freigabe vor dem nächsten Schritt" },
  { type: "boardroom", label: "Boardroom", icon: "🏛️", desc: "Multi-Rollen-Debatte im AI Boardroom" },
  { type: "research", label: "Research Lab", icon: "🧪", desc: "Tiefenrecherche mit Quellenbeleg" },
];

export interface WorkflowCanvasPaletteProps {
  plugins: ReadonlyArray<NodePluginEntry>;
  onAddStation: (item: PaletteItem) => void;
  onOpenImport: () => void;
}

export function WorkflowCanvasPalette({
  plugins,
  onAddStation,
  onOpenImport,
}: WorkflowCanvasPaletteProps) {
  const [cat, setCat] = useState<string>("standard");

  const items = useMemo<PaletteItem[]>(() => {
    if (cat === "standard") return [...STANDARD_PALETTE_ITEMS];
    const filtered =
      cat === "aex"
        ? plugins.filter((p) => p.aex || p.plugin_id.startsWith("aex:") || ["coding", "automation", "security"].includes(p.category || ""))
        : plugins.filter((p) => {
            const pcat = p.category || "business";
            if (cat === "video" && pcat === "media") return true;
            if (cat === "business" && pcat === "automation") return true;
            return pcat === cat;
          });
    return filtered.map((p) => ({
      type: p.plugin_id,
      label: p.label,
      icon: p.icon || "🔌",
      desc: p.description || "",
      adapter: p.adapter || "local",
    }));
  }, [cat, plugins]);

  return (
    <section className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] flex flex-col">
      <div className="px-3 pt-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-end gap-1">
          {PALETTE_CATEGORIES.map((c) => {
            const active = cat === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`px-2.5 py-1.5 rounded-t-lg text-xs whitespace-nowrap flex items-center gap-1.5 transition cursor-pointer border border-b-0 ${
                  active
                    ? "bg-[var(--surface-base)] border-[var(--border-subtle)] border-b-2 border-b-[var(--ds-accent)] text-[var(--text-primary)] font-semibold"
                    : "bg-transparent border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <span>{c.icon}</span>
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs font-mono font-sans! text-[var(--text-muted)] whitespace-nowrap pb-1 hidden lg:inline">
          Baustein auf Matrix ziehen oder klicken
        </span>
      </div>

      <div className="p-2.5 bg-[var(--surface-base)] flex items-stretch gap-2 overflow-x-auto">
        {items.length === 0 ? (
          <div className="text-xs font-mono font-sans! text-[var(--text-muted)] px-3 py-2">
            Keine Plugins in dieser Kategorie registriert.
          </div>
        ) : (
          items.map((it) => (
            <div
              key={`${cat}-${it.type}`}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData("application/x-archon-wf-node", JSON.stringify(it));
                ev.dataTransfer.setData("text/plain", it.type);
              }}
              onClick={() => onAddStation(it)}
              title="Auf Matrix ziehen oder klicken"
              className="min-w-[188px] max-w-[220px] shrink-0 p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--ds-accent)]/60 hover:bg-[var(--ds-accent)]/5 cursor-grab active:cursor-grabbing transition select-none space-y-0.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {it.icon} {it.label}
                </span>
                {it.adapter && (
                  <span className="text-xs font-mono font-sans! px-1 rounded bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    {it.adapter}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-snug">{it.desc}</p>
            </div>
          ))
        )}

        <button
          type="button"
          onClick={onOpenImport}
          title="n8n-Workflow oder Baustein importieren"
          className="min-w-[56px] shrink-0 px-3 py-2 rounded-xl border border-dashed border-[var(--ds-accent)]/50 hover:border-[var(--ds-accent)] bg-[var(--ds-accent)]/5 hover:bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] flex items-center justify-center transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
}
