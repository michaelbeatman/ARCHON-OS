import { ViewHeader } from "../shell/ViewHeader";
import { MigrationPlaceholder } from "./MigrationPlaceholder";
import type { NavItem } from "../nav/navigation";

/**
 * Generische, noch nicht migrierte View: Header mit Titel/Untertitel aus der
 * verbindlichen Navigation, darunter nur der Platzhalter.
 */
export function PlaceholderView({ item }: { item: NavItem }) {
  return (
    <section className="archon-ui-view" aria-label={item.title}>
      <ViewHeader title={item.title} subtitle={item.subtitle} />
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }} className="archon-ui-scroll">
        <MigrationPlaceholder title={item.title} subtitle={item.subtitle} />
      </div>
    </section>
  );
}
