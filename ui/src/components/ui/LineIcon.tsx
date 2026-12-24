import {
  Activity, BadgeCheck, BarChart3, BellRing, BookOpen, Bot, Building2, CalendarDays, ClipboardList, Coins, Contact,
  Database, FileSignature, FileText, Fingerprint, FolderSearch, Gauge, IdCard, Inbox, LayoutDashboard, LayoutGrid,
  Library, Mail, MessageSquare, MessagesSquare, Monitor, Network, Package, Radar, Radio, Receipt, RefreshCw,
  Settings, Share2, ShieldCheck, ShoppingBasket, SquareKanban, Store, Users, Webhook, Workflow, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

/** Linien-Icons zu den früheren Bild-Icons; die Bilder bleiben unter static/img liegen. */
const ICONS: Record<string, LucideIcon> = {
  approval_autonomy: Bot, approval_email: Mail, approval_finance: Coins, approval_system: Settings,
  approvals: BadgeCheck, berichte: FileText, calendar: CalendarDays, chat: MessageSquare,
  contact_ansprechpartner: Users, contact_belege: Receipt, contact_dsgvo: ShieldCheck,
  contact_kaufmaennisch: Coins, contact_nachrichten: Mail, contact_uebersicht: Contact,
  contact_vorgaenge: ClipboardList, debate: MessagesSquare, endprodukte: Package, explorer: FolderSearch,
  finance_analytics: BarChart3, finance_contracts: FileSignature, finance_dunning: BellRing,
  finance_receipts: Receipt, guardian_limits: Gauge, guardian_overview: ShieldCheck, guardian_sessions: Activity,
  inbox_email: Mail, inbox_intern: Inbox, inbox_messenger: MessagesSquare, inbox_webhooks: Webhook,
  kanban: SquareKanban, library_erfasser: ClipboardList, library_rag: Database, library_vault: Library,
  live: Monitor, marketplace: Store, medien: BookOpen, n8n: Share2, operations: Workflow,
  organisation: Network, overview: LayoutDashboard, personalakte: IdCard, research_dossiers: FileText,
  research_labor: Zap, research_quellen: BookOpen, showroom: LayoutGrid, skills: Wrench, soul: Fingerprint,
  sync_icon: RefreshCw, telemetry_agents: Bot, telemetry_audit: ShieldCheck, telemetry_comm: Radio,
  telemetry_containers: Building2, telemetry_eventbus: Zap, watchdog_basket: ShoppingBasket,
  watchdog_radar: Radar, watchdog_settings: Settings, watchdog_sources: Database, workflows: Workflow,
};

export function LineIcon({ src, alt = "", className }: { src: string; alt?: string; className?: string }) {
  const name = /\/([a-z0-9_]+)\.png/.exec(src)?.[1] ?? "";
  const Icon = ICONS[name];
  if (!Icon) return <img src={src} alt={alt} className={className} />;
  return (
    <Icon
      className={cn("shrink-0", /\bh-(4|5)\b/.test(className ?? "") ? "h-4 w-4" : "h-6 w-6", /animate-spin/.test(className ?? "") && "animate-spin")}
      strokeWidth={1.75}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    />
  );
}
