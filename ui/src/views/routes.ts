// Zuordnung Route-Kennung -> native React-Komponente.
// (Paket 6b: aus ui/src/views/generated/index.ts hierher verschoben —
// der generierte Ordner ist gelöscht, alle Views sind nativ gebaut.)
import { lazy, type ComponentType } from "react";

export const ROUTE_VIEWS: Record<string, React.LazyExoticComponent<ComponentType>> = {
  dashboard: lazy(() => import("@/views/dashboard/DashboardView").then((m) => ({ default: m.DashboardView }))),
  operations: lazy(() => import("@/views/operations/OperationsShellView").then((m) => ({ default: m.OperationsShellView }))),
  // "master-chat"/"automation": keine eigenen Routen mehr — App-Redirects
  // auf /operations?tab=chat|automation (Paket 4a).
  inbox: lazy(() => import("@/views/inbox/InboxView").then((m) => ({ default: m.InboxView }))),
  "agent-profiles": lazy(() => import("@/views/profiles/AgentProfilesView").then((m) => ({ default: m.AgentProfilesView }))),
  showroom: lazy(() => import("@/views/showroom/ShowroomView")),
  watchdog: lazy(() => import("@/views/watchdog/WatchdogView").then((m) => ({ default: m.WatchdogView }))),
  research: lazy(() => import("@/views/research/ResearchLabView").then((m) => ({ default: m.ResearchLabView }))),
  library: lazy(() => import("@/views/library/LibraryView")),
  "ai-mastermind": lazy(() => import("@/views/boardroom/BoardroomView").then((m) => ({ default: m.BoardroomView }))),
  usecases: lazy(() => import("@/views/usecases/UsecaseCatalogView").then((m) => ({ default: m.UsecaseCatalogView }))),
  addresses: lazy(() => import("@/views/crm/AddressesView").then((m) => ({ default: m.AddressesView }))),
  items: lazy(() => import("@/views/erp/ItemsView").then((m) => ({ default: m.ItemsView }))),
  "operations-erp": lazy(() => import("@/views/erp/OperationsErpView").then((m) => ({ default: m.OperationsErpView }))),
  finance: lazy(() => import("@/views/finance/FinanceView").then((m) => ({ default: m.FinanceView }))),
  plugins: lazy(() => import("@/views/plugins/PluginsView").then((m) => ({ default: m.PluginsView }))),
  "approval-policies": lazy(() => import("@/views/approvals/ApprovalPoliciesView").then((m) => ({ default: m.ApprovalPoliciesView }))),
  guardian: lazy(() => import("@/views/guardian/GuardianView").then((m) => ({ default: m.GuardianView }))),
  settings: lazy(() => import("@/views/settings/SettingsView").then((m) => ({ default: m.SettingsView }))),
  "log-stream": lazy(() => import("@/views/logs/LogStreamView").then((m) => ({ default: m.LogStreamView }))),
};
