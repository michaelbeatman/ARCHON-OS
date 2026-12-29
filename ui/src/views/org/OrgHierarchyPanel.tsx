/**
 * Sub-Tab „Organigramm & Teams".
 *
 * Kopfleiste mit Modus-Umschalter und Aktionen; die beiden Ansichten selbst
 * liegen in `TeamCards.tsx` (`/org-chart`) und `HierarchyTree.tsx`
 * (`/org-hierarchy`), damit jede Datei unter der Zeilenobergrenze bleibt.
 *
 * Schreibzugriffe: „Hierarchie speichern" (`POST`, admin-gated → 503) und
 * „Reset (6 Teams)" (`DELETE`, admin-gated → 503) mit **Zwei-Stufen-Confirm** —
 * `DELETE /org-hierarchy` löscht `config/org_hierarchy.json`, ein einzelner
 * Klick wäre dafür zu billig.
 */

import React, { useCallback, useEffect, useState } from "react";
import { Building2, LayoutGrid, Network, RefreshCw, Save } from "lucide-react";
import { Badge, Button, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type {
  OrgChartFullResponse,
  OrgHierarchyData,
  OrgHierarchyNode,
  OrgHierarchySavePayload,
} from "@/lib/api";
import { Banner, ConfirmReset, ErrorBanner } from "./Feedback";
import { alignNodesToGrid, HierarchyTree, sanitizeLinks, type OrgHierarchyLink } from "./HierarchyTree";
import { TeamCards } from "./TeamCards";
import type { OrgError } from "./errors";
import type { TFn } from "./shared";

export type HierarchyMode = "teams" | "tree";

export interface OrgHierarchyPanelProps {
  t: TFn;
  lang: string;
  chart: OrgChartFullResponse | null;
  hierarchyData: OrgHierarchyData | null;
  hierarchyCustom: boolean;
  loading: boolean;
  chartError?: OrgError;
  hierarchyError?: OrgError;
  saving: boolean;
  resetting: boolean;
  onReload: () => void;
  onSave: (payload: OrgHierarchySavePayload) => Promise<boolean>;
  onReset: () => Promise<OrgHierarchyData | null>;
}

export function OrgHierarchyPanel({
  t,
  lang,
  chart,
  hierarchyData,
  hierarchyCustom,
  loading,
  chartError,
  hierarchyError,
  saving,
  resetting,
  onReload,
  onSave,
  onReset,
}: OrgHierarchyPanelProps) {
  const [mode, setMode] = useState<HierarchyMode>("tree");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftNodes, setDraftNodes] = useState<OrgHierarchyNode[] | null>(null);
  const [draftLinks, setDraftLinks] = useState<OrgHierarchyLink[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmStep, setConfirmStep] = useState<"idle" | "armed">("idle");
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => {
    setDraftNodes(hierarchyData?.nodes ?? null);
    setDraftLinks(hierarchyData?.links ?? null);
    setDirty(false);
  }, [hierarchyData]);

  const handleNodesChange = useCallback((next: OrgHierarchyNode[]) => {
    setDraftNodes(next);
    setDirty(true);
  }, []);

  const handleLinksChange = useCallback((next: OrgHierarchyLink[]) => {
    setDraftLinks(next);
    setDirty(true);
  }, []);

  /** Speichert den aktuellen (ggf. per Drag-&-Drop oder Modal geänderten) Stand. */
  const handleSave = useCallback(async () => {
    if (!hierarchyData) return;
    const payload: OrgHierarchySavePayload = {
      nodes: draftNodes ?? hierarchyData.nodes,
      links: sanitizeLinks(draftLinks ?? hierarchyData.links),
      canvas_width: hierarchyData.canvas_width,
      canvas_height: hierarchyData.canvas_height,
    };
    const ok = await onSave(payload);
    if (ok) setDirty(false);
    setNotice(
      ok
        ? {
            tone: "success",
            text: t(
              "ui.operations_kanban.hierarchy_saved",
              "Organigramm & Hierarchie erfolgreich gespeichert.",
            ),
          }
        : {
            tone: "danger",
            text: t(
              "ui.operations_kanban.hierarchy_save_error",
              "Fehler beim Speichern der Hierarchie.",
            ),
          },
    );
  }, [draftLinks, draftNodes, hierarchyData, onSave, t]);

  const handleConfirmReset = useCallback(async () => {
    const next = await onReset();
    setConfirmStep("idle");
    setNotice(
      next
        ? {
            tone: "success",
            text: t(
              "ui.operations_kanban.org_reset_done",
              "Organigramm auf 6 Standard-Teams zurückgesetzt.",
            ),
          }
        : { tone: "danger", text: t("ui.org.reset_failed", "Reset fehlgeschlagen.") },
    );
  }, [onReset, t]);

  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={t("view.operations.org_title", "Ablaufdiagramm & Organigramm")}
          className="inline-flex items-center gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]"
        >
          <ModeButton
            active={mode === "tree"}
            onClick={() => setMode("tree")}
            icon={<Network className="w-3.5 h-3.5" />}
            label={t("view.operations.org_mode_flow", "Interaktiver Flowchart-Baum")}
          />
          <ModeButton
            active={mode === "teams"}
            onClick={() => setMode("teams")}
            icon={<Building2 className="w-3.5 h-3.5" />}
            label={t("view.operations.org_mode_grid", "Kompakte Team-Karten")}
          />
        </div>

        <Badge tone={hierarchyCustom ? "accent" : "neutral"}>
          {hierarchyCustom
            ? t("ui.org.hierarchy_custom", "Eigene Hierarchie")
            : t("ui.org.hierarchy_default", "Standard-Hierarchie")}
        </Badge>

        {dirty && <Badge tone="warning">Ungespeichert</Badge>}

        <div className="flex-1" />

        {mode === "tree" && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setDraftNodes((prev) => alignNodesToGrid(prev ?? hierarchyData?.nodes ?? []));
              setDirty(true);
            }}
            disabled={!hierarchyData}
            title="Alle Knoten sauber am 20px-Raster ausrichten"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Am Raster ausrichten
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={onReload}
          disabled={loading}
          title={t("view.operations.title_refresh", "Aktualisieren")}
        >
          <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          {t("ui.dashboard.sync", "Sync")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setConfirmStep("armed")}
          disabled={resetting}
          title={t("view.operations.title_org_reset", "Setzt auf die 6 Standard-Teams zurück")}
        >
          {t("view.operations.action_org_reset", "Reset (6 Teams)")}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={handleSave}
          disabled={saving || !hierarchyData}
          title={t("view.operations.action_org_save", "Hierarchie speichern")}
        >
          <Save className="w-3.5 h-3.5" />
          {saving
            ? t("common.loading", "Lädt...")
            : t("view.operations.action_org_save", "Hierarchie speichern")}
        </Button>
      </div>

      {confirmStep !== "idle" && (
        <ConfirmReset
          t={t}
          step={confirmStep}
          busy={resetting}
          onArm={() => setConfirmStep("armed")}
          onCancel={() => setConfirmStep("idle")}
          onConfirm={handleConfirmReset}
        />
      )}

      {notice && (
        <Banner
          tone={notice.tone}
          title={notice.text}
          onDismiss={() => setNotice(null)}
          dismissLabel={t("common.close", "Schließen")}
        />
      )}

      <ErrorBanner error={chartError} t={t} />
      <ErrorBanner error={hierarchyError} t={t} />

      {loading && !chart ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-40 rounded-[var(--radius-lg)]" />
          ))}
        </div>
      ) : mode === "teams" ? (
        <TeamCards t={t} lang={lang} chart={chart} selectedId={selectedId} onSelect={setSelectedId} />
      ) : (
        <HierarchyTree
          t={t}
          lang={lang}
          hierarchyData={hierarchyData}
          nodesOverride={draftNodes}
          linksOverride={draftLinks}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onNodesChange={handleNodesChange}
          onLinksChange={handleLinksChange}
        />
      )}
    </div>
  );
}

interface ModeButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function ModeButton({ active, onClick, icon, label }: ModeButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={label}
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium transition-colors cursor-pointer",
        active
          ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] border border-[var(--border-subtle)] font-semibold"
          : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
