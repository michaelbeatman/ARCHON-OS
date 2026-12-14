// Zuordnung Route-Kennung -> generierte React-Komponente.
// Die Komponenten sind echte JSX-Nachbauten des klassischen Markups
// (siehe scripts/html_to_tsx.py), keine Einbettung.
import { lazy, type ComponentType } from "react";

export const GENERATED_VIEWS: Record<string, React.LazyExoticComponent<ComponentType>> = {
  dashboard: lazy(() => import("@/views/dashboard/DashboardView").then((m) => ({ default: m.DashboardView }))),
  operations: lazy(() => import("./OperationsView").then((m) => ({ default: m.OperationsView }))),
  "master-chat": lazy(() => import("./MasterChatView").then((m) => ({ default: m.MasterChatView }))),
  inbox: lazy(() => import("@/views/inbox/InboxView").then((m) => ({ default: m.InboxView }))),
  "agent-profiles": lazy(() => import("./AgentProfilesView").then((m) => ({ default: m.AgentProfilesView }))),
  automation: lazy(() => import("./AutomationView").then((m) => ({ default: m.AutomationView }))),
  showroom: lazy(() => import("@/views/showroom/ShowroomView")),
  watchdog: lazy(() => import("@/views/watchdog/WatchdogView").then((m) => ({ default: m.WatchdogView }))),
  research: lazy(() => import("@/views/research/ResearchLabView").then((m) => ({ default: m.ResearchLabView }))),
  library: lazy(() => import("@/views/library/LibraryView")),
  "ai-mastermind": lazy(() => import("@/views/boardroom/BoardroomView").then((m) => ({ default: m.BoardroomView }))),
  addresses: lazy(() => import("@/views/crm/AddressesView").then((m) => ({ default: m.AddressesView }))),
  items: lazy(() => import("@/views/erp/ItemsView").then((m) => ({ default: m.ItemsView }))),
  "operations-erp": lazy(() => import("@/views/erp/OperationsErpView").then((m) => ({ default: m.OperationsErpView }))),
  finance: lazy(() => import("@/views/finance/FinanceView").then((m) => ({ default: m.FinanceView }))),
  plugins: lazy(() => import("@/views/plugins/PluginsView").then((m) => ({ default: m.PluginsView }))),
  "approval-policies": lazy(() => import("@/views/approvals/ApprovalPoliciesView").then((m) => ({ default: m.ApprovalPoliciesView }))),
  guardian: lazy(() => import("@/views/guardian/GuardianView").then((m) => ({ default: m.GuardianView }))),
  "log-stream": lazy(() => import("@/views/logs/LogStreamView").then((m) => ({ default: m.LogStreamView }))),
};
