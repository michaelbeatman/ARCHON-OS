const CADRE_ICON_BASE = "/static/img/cadre_icons";

export interface OpsTab {
  id: string;
  label: string;
  icon: string;
  title: string;
}

/**
 * Die 6 Icon-Tabs der Operations-View — exakt wie in static/index.html
 * (Abschnitt "OPERATIONS HEADER"), inklusive der dort verwendeten Bilddateien.
 */
export const OPS_TABS: OpsTab[] = [
  { id: "operations", label: "Operations", icon: `${CADRE_ICON_BASE}/overview.png`, title: "Operations (Projekt-Zentrale)" },
  { id: "master-chat", label: "Master Chat", icon: `${CADRE_ICON_BASE}/chat.png`, title: "Master Chat" },
  { id: "kanban", label: "KANBAN", icon: `${CADRE_ICON_BASE}/kanban.png`, title: "KANBAN" },
  { id: "organisation", label: "Organisation", icon: `${CADRE_ICON_BASE}/organisation.png`, title: "Organisation" },
  { id: "n8n", label: "n8n-Automation", icon: `${CADRE_ICON_BASE}/n8n.png`, title: "n8n-Automation" },
  { id: "usecase", label: "Usecase-Katalog", icon: `${CADRE_ICON_BASE}/marketplace.png`, title: "Usecase-Katalog" },
];

export const DEFAULT_OPS_TAB = OPS_TABS[0]?.id ?? "operations";
