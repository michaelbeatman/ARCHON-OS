/** Bausteine des Ablauf-Editors: Namen, Symbole und Gruppen. */

import {
  AudioLines, BookOpen, Bot, CalendarDays, Clapperboard, FileText, Globe, Hand, Image, Mail, MessageSquareShare,
  Microscope, PenLine, Puzzle, Scale, Search, SplitSquareHorizontal, Upload, Users, Wallet, type LucideIcon,
} from "lucide-react";
import type { TemplateNode } from "./contracts";

export interface PluginField {
  key?: string;
  name?: string;
  label?: string;
  type?: string;
  required?: boolean;
  description?: string;
  placeholder?: string;
  default?: unknown;
  options?: Array<string | { value?: string; label?: string }>;
}

export interface Block {
  label?: string;
  category?: string;
  description?: string;
  adapter?: string;
  outputs_schema?: string[];
  plugin_id: string;
  aex?: boolean;
  params_schema?: PluginField[];
}

/** Was in den Ablauf gelegt wird, wenn ein Baustein gewählt ist. */
export interface BlockChoice {
  type: string;
  label: string;
  icon: LucideIcon;
  description: string;
  /** Vorgaben der neuen Station. */
  preset?: Partial<TemplateNode>;
}

/** Drei Stimmen für ein Streitgespräch, danach fasst die nächste Station zusammen. */
const BOARD = ["ceo", "red_team_challenger", "finance_lead"];

export const COMMON_BLOCKS: ReadonlyArray<BlockChoice> = [
  { type: "agent", label: "Agent", icon: Bot, description: "Eine Person erledigt eine Aufgabe" },
  { type: "fanout", label: "Parallel", icon: SplitSquareHorizontal, description: "Mehrere Personen arbeiten gleichzeitig an derselben Aufgabe", preset: { branches: [] } },
  { type: "gate", label: "Freigabe", icon: Hand, description: "Wartet, bis du zustimmst", preset: { require_hitl: true } },
  { type: "fanout", label: "Boardroom", icon: Users, description: "Geschäftsführung, Kritiker und Finanzen geben je ihre Einschätzung ab", preset: { branches: BOARD } },
  { type: "research", label: "Research Lab", icon: Microscope, description: "Recherche im Netz mit Quellen", preset: { agent_id: "research", tool_preset: "research" } },
];

export const BLOCK_GROUPS: ReadonlyArray<{ id: string; label: string; categories: string[] }> = [
  { id: "audio", label: "Musik & Audio", categories: ["audio"] },
  { id: "video", label: "Video & Schnitt", categories: ["video", "media"] },
  { id: "design", label: "Bild & Design", categories: ["design"] },
  { id: "docs", label: "Dokumente", categories: ["docs", "core"] },
  { id: "research", label: "Recherche", categories: ["research"] },
  { id: "business", label: "Veröffentlichen & Büro", categories: ["business", "automation", "erp"] },
  { id: "arcx", label: "ARCX", categories: ["coding", "security"] },
];

export function groupOf(block: Block): string {
  return BLOCK_GROUPS.find((g) => g.categories.includes(block.category ?? ""))?.id ?? "arcx";
}

const ICONS: ReadonlyArray<[RegExp, LucideIcon]> = [
  [/obsidian|vault|notiz|wissen/, BookOpen],
  [/price|preis|vergleich/, Scale],
  [/pay|rechnung|invoice|lexoffice/, Wallet],
  [/calendar|kalender/, CalendarDays],
  [/mail/, Mail],
  [/linkedin|publish|social/, MessageSquareShare],
  [/upload/, Upload],
  [/tts|suno|audio|musik|music/, AudioLines],
  [/image|bild|design/, Image],
  [/video|ffmpeg|clip|kinocut|media|remotion/, Clapperboard],
  [/pdf|doc|slide|office/, FileText],
  [/scrap|crawl|browser|web/, Globe],
  [/research|search/, Search],
];

/** Symbol einer Station; Freigaben erkennt man an der Hand. */
export function iconOf(node: Pick<TemplateNode, "type"> & { branches?: unknown }): LucideIcon {
  const type = node.type ?? "agent";
  if (type === "gate" || type === "quality_gate") return Hand;
  if (type === "fanout") return Array.isArray(node.branches) && node.branches.length > 2 ? Users : SplitSquareHorizontal;
  if (type === "research") return Microscope;
  if (type === "agent") return PenLine;
  return ICONS.find(([pattern]) => pattern.test(type.toLowerCase()))?.[1] ?? Puzzle;
}

export const BLOCK_NAMES: Record<string, string> = {
  agent: "Agent",
  gate: "Freigabe",
  quality_gate: "Qualitätsprüfung",
  fanout: "Parallel",
  research: "Research Lab",
  short_video_cut: "Videoschnitt",
  short_video_upload: "Upload",
  media_render: "Medien erzeugen",
  clip_matrix: "Clips",
  price_check: "Preisprüfung",
  email_draft: "E-Mail-Entwurf",
  tts: "Sprachausgabe",
};

export function blockName(type: string, blocks: ReadonlyArray<Block>): string {
  return BLOCK_NAMES[type] ?? blocks.find((b) => b.plugin_id === type)?.label ?? type.replace(/^aex:/, "").replace(/[-_]/g, " ");
}
