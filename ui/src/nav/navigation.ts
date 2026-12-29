import {
  Activity,
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  ContactRound,
  FolderKanban,
  Gauge,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  Lightbulb,
  Microscope,
  Package,
  Puzzle,
  Radar,
  Receipt,
  ShieldAlert,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Verbindliche Navigation: 4 Säulen.
 * Titel und Untertitel sind woertlich aus static/index.html uebernommen
 * (i18n-Schluessel nav.* der klassischen UI) — keine Erfindungen.
 */

export interface NavItem {
  /** Stabiler Schluessel, entspricht dem historischen setTab()-Ziel. */
  id: string;
  path: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}

export interface NavPillar {
  id: string;
  title: string;
  badge?: string;
  moduleId?: string;
  items: NavItem[];
}

export const NAV_PILLARS: NavPillar[] = [
  {
    id: "operative",
    title: "Operative Steuerung",
    items: [
      {
        id: "operations",
        path: "/operations",
        title: "Operations",
        subtitle: "Projekte, Chat & Kanban",
        icon: FolderKanban,
      },
      {
        id: "inbox",
        path: "/eingang",
        title: "Eingang",
        subtitle: "Triage & Intake",
        icon: Inbox,
      },
      {
        id: "agent-profiles",
        path: "/agenten-kader",
        title: "Agenten-Kader",
        subtitle: "Profile & Disposition",
        icon: Users,
      },
      {
        id: "showroom",
        path: "/showroom",
        title: "Showroom",
        subtitle: "Artefakte & Apps",
        icon: LayoutTemplate,
      },
    ],
  },
  {
    id: "kognition",
    title: "Kognition & Wissen",
    items: [
      {
        id: "watchdog",
        path: "/internet-watchdog",
        title: "Internet-Watchdog",
        subtitle: "Web-Radar & Monitoring",
        icon: Radar,
      },
      {
        id: "research",
        path: "/research-lab",
        title: "Research Lab",
        subtitle: "Deep Search & Wissensbeschaffung",
        icon: Microscope,
      },
      {
        id: "library",
        path: "/zentralbibliothek",
        title: "Zentralbibliothek",
        subtitle: "AnythingLLM, Erfasser & Vault",
        icon: BookOpen,
      },
      {
        id: "ai-mastermind",
        path: "/ai-boardroom",
        title: "AI-Boardroom",
        subtitle: "C-Level Debatten & Beschlüsse",
        icon: BrainCircuit,
      },
      {
        id: "usecases",
        path: "/usecases",
        title: "Usecases",
        subtitle: "Ideen & Radar",
        icon: Lightbulb,
      },
    ],
  },
  {
    id: "wirtschaft",
    title: "Wirtschaft & ERP",
    badge: "ALPHA",
    moduleId: "erp_alpha",
    items: [
      {
        id: "addresses",
        path: "/crm",
        title: "Adressen & CRM",
        subtitle: "Kunden, Lieferanten & Netz",
        icon: ContactRound,
      },
      {
        id: "items",
        path: "/artikel",
        title: "Artikel & Leistungen",
        subtitle: "Katalog, Preise & Marge",
        icon: Package,
      },
      {
        id: "operations-erp",
        path: "/vorgaenge",
        title: "Vorgänge & Verträge",
        subtitle: "Angebote, Pipeline & SLA",
        icon: BriefcaseBusiness,
      },
      {
        id: "finance",
        path: "/rechnungswesen",
        title: "Rechnungswesen",
        subtitle: "Belege, OCR & Mahnwesen",
        icon: Receipt,
      },
    ],
  },
  {
    id: "infrastruktur",
    title: "Infrastruktur & Governance",
    items: [
      {
        id: "plugins",
        path: "/plugins",
        title: "Plugins",
        subtitle: "Katalog & Fachbereiche",
        icon: Puzzle,
      },
      {
        id: "approval-policies",
        path: "/autonomie",
        title: "Autonomie & Freigaben",
        subtitle: "Schwellen, Regeln & Module",
        icon: ShieldAlert,
      },
      {
        id: "guardian",
        path: "/token-guard",
        title: "Token Guard",
        subtitle: "Raten- & Budgetwächter",
        icon: Gauge,
      },
      {
        id: "log-stream",
        path: "/telemetrie",
        title: "Telemetrie & Logs",
        subtitle: "Live-Audit",
        icon: Activity,
      },
    ],
  },
];

/** Das Dashboard ist kein Navigationspunkt — es oeffnet sich ueber das Logo. */
export const DASHBOARD = {
  id: "dashboard",
  path: "/dashboard",
  title: "Dashboard",
  subtitle: "Mission Control & Cockpit",
  icon: LayoutDashboard,
} as const;

/** Unter dieser Adresse liefert der Server die Oberfläche aus. */
export const BASE_PATH = "/app";

/** Vollständige Adresse einer Ansicht für Links (neuer Tab, neues Fenster, Lesezeichen). */
export function appHref(path: string): string {
  return `${BASE_PATH}${path.startsWith("/") ? path : `/${path}`}`;
}

export const NAV_ITEMS: NavItem[] = NAV_PILLARS.flatMap((p) => p.items);

export function findNavItemByPath(pathname: string): NavItem | undefined {
  const normalized = stripTrailingSlash(pathname);
  return NAV_ITEMS.find((item) => item.path === normalized);
}

/** Seitentitel wie im Menü, damit Menüpunkt und Seitenkopf immer gleich heißen. */
export function menuTitle(path: string): string {
  return findNavItemByPath(path)?.title ?? "";
}

export function stripTrailingSlash(p: string): string {
  if (p.length > 1 && p.endsWith("/")) return p.replace(/\/+$/, "");
  return p;
}
