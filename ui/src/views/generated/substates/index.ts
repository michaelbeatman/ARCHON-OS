// AUTOMATISCH ERZEUGT von scripts/build_substates.py
// Zuordnung: viewId -> tabSlug -> Komponente (echtes JSX, keine Einbettung).
import { type ComponentType } from "react";

// Addresses-Substates entfernt (native CRM-Ansicht, P3).
// AgentProfiles-Substates entfernt (native AgentProfilesView, Paket 5a).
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
  // "agent-profiles": native AgentProfilesView (Paket 5a) — keine Substates mehr.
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
