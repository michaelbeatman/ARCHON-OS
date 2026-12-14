import { PageHeader, PageShell } from "@/components/ui";
import { MigrationPlaceholder } from "./MigrationPlaceholder";
import type { NavItem } from "../nav/navigation";

/**
 * Generische, noch nicht migrierte View: zentraler PageHeader mit Titel/
 * Untertitel aus der verbindlichen Navigation, darunter nur der Platzhalter.
 */
export function PlaceholderView({ item }: { item: NavItem }) {
  return (
    <PageShell
      noScroll
      padded={false}
      aria-label={item.title}
      header={<PageHeader title={item.title} subtitle={item.subtitle} />}
    >
      <div className="flex-1 min-h-0 overflow-auto">
        <MigrationPlaceholder title={item.title} subtitle={item.subtitle} />
      </div>
    </PageShell>
  );
}
