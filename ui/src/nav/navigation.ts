import {
  Activity,
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  ContactRound,
  FolderKanban,
  Gauge,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  MessageSquare,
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
 * Verbindliche Navigation: 4 Saeulen, 18 Punkte.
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
    title: "Arbeit",
    items: [
      {
        id: "dashboard",
        path: "/dashboard",
        title: "Übersicht",
        subtitle: "Was wartet auf mich, Laufendes & Kosten",
        icon: LayoutDashboard,
      },
      {
        id: "operations",
        path: "/operations",
        title: "Projekte & Kanban",
        subtitle: "Aufgaben, Projekte & Status",
        icon: FolderKanban,
      },
      {
        id: "chat",
        path: "/master-chat",
        title: "Chat",
        subtitle: "Direkter Dialog mit deinen Agenten",
        icon: MessageSquare,
      },
      {
        id: "workflows",
        path: "/workflow-engine",
        title: "Workflows",
        subtitle: "Abläufe & Automation",
        icon: GitBranch,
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
        title: "Ergebnisse",
        subtitle: "Artefakte & Apps",
        icon: LayoutTemplate,
      },
    ],
  },
  {
    id: "kognition",
    title: "Wissen",
    items: [
      {
        id: "watchdog",
        path: "/internet-watchdog",
        title: "Web-Radar",
        subtitle: "Beobachtung & Monitoring",
        icon: Radar,
      },
      {
        id: "research",
        path: "/research-lab",
        title: "Recherche",
        subtitle: "Tiefensuche & Wissensbeschaffung",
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
        title: "Boardroom",
        subtitle: "Debatten & Beschlüsse",
        icon: BrainCircuit,
      },
    ],
  },
  {
    id: "wirtschaft",
    title: "Wirtschaft",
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
    title: "System",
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
        title: "Budgets",
        subtitle: "Raten- & Budgetwächter",
        icon: Gauge,
      },
      {
        id: "log-stream",
        path: "/telemetrie",
        title: "Protokolle",
        subtitle: "Live-Audit & Systemwerte",
        icon: Activity,
      },
    ],
  },
];

/** Übersicht (Dashboard) — sowohl direkt über das Logo als auch ganz oben im Menü erreichbar. */
export const DASHBOARD = {
  id: "dashboard",
  path: "/dashboard",
  title: "Übersicht",
  subtitle: "Was wartet auf mich, Laufendes & Kosten",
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

export function stripTrailingSlash(p: string): string {
  if (p.length > 1 && p.endsWith("/")) return p.replace(/\/+$/, "");
  return p;
}
