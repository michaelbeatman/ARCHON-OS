import { useState } from "react";
import { ViewHeader } from "../../shell/ViewHeader";
import { OPS_TABS, DEFAULT_OPS_TAB } from "./opsTabs";
import { OpsTabStrip } from "./OpsTabStrip";
import { MigrationPlaceholder } from "../MigrationPlaceholder";

/**
 * Operations-Header + Tab-Streifen. Der Inhalt unterhalb des Headers ist
 * bewusst nur ein Platzhalter: diese Welle baut die App-Shell, keine Views.
 */
export function OperationsView() {
  const [activeTab, setActiveTab] = useState<string>(DEFAULT_OPS_TAB);
  const activeLabel = OPS_TABS.find((t) => t.id === activeTab)?.label ?? "";

  return (
    <section
      className="archon-ui-view"
      style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden" }}
      aria-label="Operations"
    >
      <ViewHeader
        title="Operations"
        subtitle="Alle Projekte, Master Chat, Kanban & Workflows"
        right={<OpsTabStrip tabs={OPS_TABS} activeTab={activeTab} onSelect={setActiveTab} />}
      />
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }} className="archon-ui-scroll">
        <MigrationPlaceholder
          title={`Operations — ${activeLabel}`}
          subtitle="Projekte, Chat & Kanban"
        />
      </div>
    </section>
  );
}
