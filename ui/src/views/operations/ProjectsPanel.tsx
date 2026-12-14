/**
 * ProjectsPanel — Projekte-Tab der Operations-Shell (Paket 4a).
 *
 * Standalone-Mount der nativen `ProjectsOverviewPanel` (Projekt-Zentrale
 * aus der Org-View) mit denselben Datenquellen (`useOrgOperations`:
 * `/api/operations/projects/overview` + Output-Economics). Berichts-Viewer
 * und „Im Chat öffnen" (Callback der Shell statt DOM-Klick) sind im Panel
 * verdrahtet. **Kein Archiv-Button**: `POST /projects/{id}/archive`
 * existiert im Backend nicht (der frühere Live-Button postete ins Leere).
 */
import { useI18n } from "@/lib/i18n";
import { ProjectsOverviewPanel } from "@/views/org/ProjectsOverviewPanel";
import { useOrgOperations } from "@/views/org/useOrgOperations";
import type { TFn } from "@/views/org/shared";

export function ProjectsPanel({ onOpenChat }: { onOpenChat?: () => void }) {
  const { t, lang } = useI18n();
  const typedT = t as unknown as TFn;
  const controller = useOrgOperations();

  return (
    <div className="h-full min-h-0 overflow-y-auto p-3">
      <ProjectsOverviewPanel
        t={typedT}
        lang={lang}
        projects={controller.data.projects}
        economics={controller.data.economics}
        loadingProjects={Boolean(controller.loading.projects || controller.loading.reload)}
        loadingEconomics={Boolean(controller.loading.economics)}
        projectsError={controller.data.errors.projects}
        economicsError={controller.data.errors.economics}
        onReloadProjects={() => void controller.reloadProjects()}
        onReloadEconomics={controller.reloadEconomics}
        onOpenChat={onOpenChat}
      />
    </div>
  );
}
