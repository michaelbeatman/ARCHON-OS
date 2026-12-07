import React, { lazy } from "react";
import {
  Activity,
  BookOpen,
  BookOpenText,
  FolderTree,
  Gavel,
  Inbox as InboxIcon,
  CalendarDays,
  KanbanSquare,
  KeyRound,
  LibraryBig,
  MessageSquare,
  Microscope,
  Network,
  Radar,
  Scale,
  Settings,
  ShieldCheck,
  ShieldHalf,
  Terminal,
  Users,
  Workflow,
} from "lucide-react";

const LogStreamView = lazy(() => import("@/views/logs/LogStreamView"));
const WatchdogView = lazy(() =>
  import("@/views/watchdog/WatchdogView").then((m) => ({ default: m.WatchdogView })),
);
const UsecaseCatalogView = lazy(() =>
  import("@/views/usecases/UsecaseCatalogView").then((m) => ({ default: m.UsecaseCatalogView })),
);
const ApprovalPoliciesView = lazy(() =>
  import("@/views/approvals/ApprovalPoliciesView").then((m) => ({ default: m.ApprovalPoliciesView })),
);
const GuardianView = lazy(() =>
  import("@/views/guardian/GuardianView").then((m) => ({ default: m.GuardianView })),
);
const ApiCredentialsView = lazy(() =>
  import("@/views/credentials/ApiCredentialsView").then((m) => ({ default: m.ApiCredentialsView })),
);
const ResearchLabView = lazy(() =>
  import("@/views/research/ResearchLabView").then((m) => ({ default: m.ResearchLabView })),
);
const InboxView = lazy(() =>
  import("@/views/inbox/InboxView").then((m) => ({ default: m.InboxView })),
);
const ShowroomView = lazy(() => import("@/views/showroom/ShowroomView"));
const LibraryView = lazy(() => import("@/views/library/LibraryView"));
const AgentProfilesView = lazy(() => import("@/views/profiles/AgentProfilesView"));
const CalendarView = lazy(() => import("@/views/calendar/CalendarView"));
const OperationsKanbanView = lazy(() => import("@/views/operations/OperationsKanbanView"));
const OrgOperationsView = lazy(() => import("@/views/org/OrgOperationsView"));
const MasterChatView = lazy(() => import("@/views/chat/MasterChatView"));
const BoardroomView = lazy(() => import("@/views/boardroom/BoardroomView"));
const SystemSettingsView = lazy(() => import("@/views/settings/SystemSettingsView"));
const WorkflowsView = lazy(() => import("@/views/workflows/WorkflowsView"));
const MissionControlView = lazy(() => import("@/views/dashboard/MissionControlView"));
const N8nAutomationView = lazy(() => import("@/views/automation/N8nAutomationView"));
const PlaybooksView = lazy(() => import("@/views/playbooks/PlaybooksView"));
const EuAiActView = lazy(() => import("@/views/compliance/EuAiActView"));

export interface AppRouteDefinition {
  id: string;
  path: string;
  labelKey: string;
  fallbackLabel: string;
  icon: React.ReactNode;
  component: React.ComponentType;
}

export const APP_ROUTES: ReadonlyArray<AppRouteDefinition> = [
  {
    id: "logs",
    path: "/logs",
    labelKey: "nav.log_stream",
    fallbackLabel: "Log-Stream",
    icon: <Terminal className="w-4 h-4" />,
    component: LogStreamView,
  },
  {
    id: "watchdog",
    path: "/watchdog",
    labelKey: "nav.watchdog",
    fallbackLabel: "Internet Watchdog",
    icon: <Radar className="w-4 h-4" />,
    component: WatchdogView,
  },
  {
    id: "usecases",
    path: "/usecases",
    labelKey: "ui.ops.tab_title_usecase",
    fallbackLabel: "Usecase-Katalog",
    icon: <LibraryBig className="w-4 h-4" />,
    component: UsecaseCatalogView,
  },
  {
    id: "approvals",
    path: "/approvals",
    labelKey: "nav.approval_policies",
    fallbackLabel: "Autonomie & Freigaben",
    icon: <ShieldCheck className="w-4 h-4" />,
    component: ApprovalPoliciesView,
  },
  {
    id: "guardian",
    path: "/guardian",
    labelKey: "nav.guardian",
    fallbackLabel: "Token Guard",
    icon: <ShieldHalf className="w-4 h-4" />,
    component: GuardianView,
  },
  {
    id: "credentials",
    path: "/credentials",
    labelKey: "nav.api_credentials",
    fallbackLabel: "API-Credentials",
    icon: <KeyRound className="w-4 h-4" />,
    component: ApiCredentialsView,
  },
  {
    id: "research",
    path: "/research",
    labelKey: "nav.research",
    fallbackLabel: "Forschungslabor",
    icon: <Microscope className="w-4 h-4" />,
    component: ResearchLabView,
  },
  {
    id: "inbox",
    path: "/inbox",
    labelKey: "nav.inbox",
    fallbackLabel: "Posteingang & Triage",
    icon: <InboxIcon className="w-4 h-4" />,
    component: InboxView,
  },
  {
    id: "showroom",
    path: "/showroom",
    labelKey: "nav.showroom",
    fallbackLabel: "Showroom",
    icon: <FolderTree className="w-4 h-4" />,
    component: ShowroomView,
  },
  {
    id: "library",
    path: "/library",
    labelKey: "nav.library",
    fallbackLabel: "Wissensbibliothek",
    icon: <BookOpenText className="w-4 h-4" />,
    component: LibraryView,
  },
  {
    id: "profiles",
    path: "/profiles",
    labelKey: "view.agent_profiles.agentenkader",
    fallbackLabel: "Agenten-Kader",
    icon: <Users className="w-4 h-4" />,
    component: AgentProfilesView,
  },
  {
    id: "operations",
    path: "/operations",
    labelKey: "view.operations.title",
    fallbackLabel: "Operations-Kanban",
    icon: <KanbanSquare className="w-4 h-4" />,
    component: OperationsKanbanView,
  },
  {
    id: "calendar",
    path: "/calendar",
    labelKey: "view.calendar.title",
    fallbackLabel: "Operations-Kalender",
    icon: <CalendarDays className="w-4 h-4" />,
    component: CalendarView,
  },
  {
    id: "org",
    path: "/org",
    labelKey: "nav.org",
    fallbackLabel: "Organigramm",
    icon: <Network className="w-4 h-4" />,
    component: OrgOperationsView,
  },
  {
    id: "chat",
    path: "/chat",
    labelKey: "ui.topbar_tabs.master_chat",
    fallbackLabel: "Master Chat",
    icon: <MessageSquare className="w-4 h-4" />,
    component: MasterChatView,
  },
  {
    id: "boardroom",
    path: "/boardroom",
    labelKey: "nav.boardroom",
    fallbackLabel: "AI-Boardroom",
    icon: <Gavel className="w-4 h-4" />,
    component: BoardroomView,
  },
  {
    id: "settings",
    path: "/settings",
    labelKey: "nav.settings",
    fallbackLabel: "Einstellungen",
    icon: <Settings className="w-4 h-4" />,
    component: SystemSettingsView,
  },
  {
    id: "workflows",
    path: "/workflows",
    labelKey: "view.workflows.title",
    fallbackLabel: "Workflows & Automationen",
    icon: <Workflow className="w-4 h-4" />,
    component: WorkflowsView,
  },
  {
    id: "dashboard",
    path: "/dashboard",
    labelKey: "nav.dashboard",
    fallbackLabel: "Mission Control",
    icon: <Activity className="w-4 h-4" />,
    component: MissionControlView,
  },
  {
    id: "automation",
    path: "/automation",
    labelKey: "nav.automation",
    fallbackLabel: "n8n Automation",
    icon: <Workflow className="w-4 h-4" />,
    component: N8nAutomationView,
  },
  {
    id: "playbooks",
    path: "/playbooks",
    labelKey: "nav.playbooks",
    fallbackLabel: "Playbooks-Studio",
    icon: <BookOpen className="w-4 h-4" />,
    component: PlaybooksView,
  },
  {
    id: "compliance",
    path: "/compliance",
    labelKey: "nav.compliance",
    fallbackLabel: "EU AI Act & GoBD",
    icon: <Scale className="w-4 h-4" />,
    component: EuAiActView,
  },
];

export const DEFAULT_ROUTE_PATH = "/logs";
