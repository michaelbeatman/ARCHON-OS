// AUTOMATISCH ERZEUGT von scripts/build_substates.py
// Zuordnung: viewId -> tabSlug -> Komponente (echtes JSX, keine Einbettung).
import { lazy, type ComponentType } from "react";

// Addresses-Substates entfernt (native CRM-Ansicht, P3).
export const AgentProfilesBersichtSubView = lazy(() => import("./AgentProfilesBersichtSubView").then((m) => ({ default: m.AgentProfilesBersichtSubView })));
export const AgentProfilesChatSubView = lazy(() => import("./AgentProfilesChatSubView").then((m) => ({ default: m.AgentProfilesChatSubView })));
export const AgentProfilesFHigkeitenSubView = lazy(() => import("./AgentProfilesFHigkeitenSubView").then((m) => ({ default: m.AgentProfilesFHigkeitenSubView })));
export const AgentProfilesMarktplatzSubView = lazy(() => import("./AgentProfilesMarktplatzSubView").then((m) => ({ default: m.AgentProfilesMarktplatzSubView })));
export const AgentProfilesOperationsSubView = lazy(() => import("./AgentProfilesOperationsSubView").then((m) => ({ default: m.AgentProfilesOperationsSubView })));
export const AgentProfilesPersonalakteSubView = lazy(() => import("./AgentProfilesPersonalakteSubView").then((m) => ({ default: m.AgentProfilesPersonalakteSubView })));
export const AgentProfilesScreenSubView = lazy(() => import("./AgentProfilesScreenSubView").then((m) => ({ default: m.AgentProfilesScreenSubView })));
export const AgentProfilesSoulSubView = lazy(() => import("./AgentProfilesSoulSubView").then((m) => ({ default: m.AgentProfilesSoulSubView })));
// AiMastermind-Substates entfernt (native BoardroomView, Paket 3).
// Automation-Substates entfernt (native Operations-Shell, Paket 4a).
// Finance-Substates entfernt (native Finance-Ansicht, P4).
// Guardian-Substates entfernt (native GuardianView, Paket 2).
// Inbox-Substates entfernt (native Inbox-Ansicht, P5b).
// Items-Substates entfernt (native ItemsView, P2).
// Library-Substates entfernt (native LibraryView, Paket 2).
// LogStream-Substates entfernt (native LogStreamView, Paket 3).
// MasterChat-Substates entfernt (native Operations-Shell, Paket 4a).
// Operations-Substates entfernt (native Operations-Shell, Paket 4a).
// OperationsErp-Substates entfernt (native OperationsErpView, P2b).
// Research-Substates entfernt (native ResearchLabView, Paket 2).
// Showroom-Substates entfernt (native ShowroomView, Paket 3).
// Watchdog-Substates entfernt (native WatchdogView, Paket 2).

export type SubStateMap = Record<string, Record<string, React.LazyExoticComponent<ComponentType>>>;
export const SUBSTATES: SubStateMap = {
  // "addresses": native CRM-Ansicht (P3) — keine Substates mehr.
  "agent-profiles": {
    "bersicht": AgentProfilesBersichtSubView,
    "chat": AgentProfilesChatSubView,
    "f-higkeiten": AgentProfilesFHigkeitenSubView,
    "marktplatz": AgentProfilesMarktplatzSubView,
    "operations": AgentProfilesOperationsSubView,
    "personalakte": AgentProfilesPersonalakteSubView,
    "screen": AgentProfilesScreenSubView,
    "soul": AgentProfilesSoulSubView,
  },
  // "ai-mastermind": native BoardroomView (Paket 3) — keine Substates mehr.
  // "automation": native Operations-Shell per ?tab=automation (Paket 4a).
  // "finance": native Finance-Ansicht (P4) — keine Substates mehr.
  // "guardian": native GuardianView (Paket 2) — keine Substates mehr.
  // "inbox": native Inbox-Ansicht (P5b) — keine Substates mehr.
  // "items": native ItemsView (P2) — keine Substates mehr.
  // "library": native LibraryView (Paket 2) — keine Substates mehr.
  // "log-stream": native LogStreamView (Paket 3) — keine Substates mehr.
  // "master-chat"/"operations": native Operations-Shell (Paket 4a).
  // "operations-erp": native OperationsErpView (P2b) — keine Substates mehr.
  // "research": native ResearchLabView (Paket 2) — keine Substates mehr.
  // "showroom": native ShowroomView (Paket 3) — keine Substates mehr.
  // "watchdog": native WatchdogView (Paket 2) — keine Substates mehr.
};
