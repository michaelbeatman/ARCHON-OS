import { AudioLines, BookOpen, Briefcase, CalendarDays, Film, Image, Puzzle, Receipt, ScanText, Search, Shield, Terminal, Workflow, type LucideIcon } from "lucide-react";

const BY_CATEGORY: Record<string, LucideIcon> = {
  security: Shield,
  core: Shield,
  tool: Terminal,
  coding: Terminal,
  automation: Workflow,
  mcp: Workflow,
  media: Film,
  video: Film,
  audio: AudioLines,
  image: Image,
  design: Image,
  knowledge: BookOpen,
  documents: ScanText,
  ocr: ScanText,
  erp: Receipt,
  finance: Receipt,
  business: Briefcase,
  publishing: Briefcase,
  calendar: CalendarDays,
  research: Search,
};

export function iconFor(category?: string): LucideIcon {
  return BY_CATEGORY[(category || "").toLowerCase()] ?? Puzzle;
}
