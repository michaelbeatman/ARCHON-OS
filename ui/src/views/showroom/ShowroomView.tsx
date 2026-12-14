import { useEffect, useMemo, useState } from "react";
import { AppWindow, FileText, FolderTree, RefreshCw } from "lucide-react";
import { Badge, Button, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { ShowroomFileEntry } from "@/lib/api";
import { AppsGalleryPanel } from "./AppsGalleryPanel";
import { ConfirmDialog, ShowroomBanner } from "./Feedback";
import { FileInspectorPanel } from "./FileInspectorPanel";
import { FileTreePanel } from "./FileTreePanel";
import { ReportsPanel } from "./ReportsPanel";
import { TrashPanel } from "./TrashPanel";
import { useShowroom } from "./useShowroom";
import { SUB_TABS, type ShowroomTab, type TFn } from "./shared";

type PendingAction =
  | { kind: "delete" | "restore" | "purge"; entry: ShowroomFileEntry }
  | null;

export default function ShowroomView() {
  const { t } = useI18n();
  const tf: TFn = (key, fallback, params) => t(key, fallback, params);
  const controller = useShowroom();

  const [tab, setTab] = useState<ShowroomTab>("files");
  const [pending, setPending] = useState<PendingAction>(null);

  /* Lazy section loading: fetch each catalogue the first time its tab opens. */
  useEffect(() => {
    if (tab === "reports" && !controller.loadedReportsOnce) void controller.loadReports();
    if (tab === "apps" && !controller.loadedAppsOnce) void controller.loadApps();
  }, [
    tab,
    controller.loadedReportsOnce,
    controller.loadedAppsOnce,
    controller.loadReports,
    controller.loadApps,
  ]);

  const tabs = useMemo<TabItem<ShowroomTab>[]>(
    () =>
      SUB_TABS.map((entry) => ({
        id: entry.id,
        label: tf(entry.labelKey, entry.labelFallback),
        icon:
          entry.id === "files" ? (
            <FolderTree className="h-3.5 w-3.5" />
          ) : entry.id === "reports" ? (
            <FileText className="h-3.5 w-3.5" />
          ) : (
            <AppWindow className="h-3.5 w-3.5" />
          ),
        badge:
          entry.id === "files"
            ? controller.projects.length
            : entry.id === "reports"
              ? controller.reports.length || undefined
              : controller.apps.length || undefined,
      })),
    [tf, controller.projects.length, controller.reports.length, controller.apps.length],
  );

  const busy = controller.busy !== null;
  const notice = controller.notice;

  return (
    <div data-archon-datalist="1" className="flex h-full min-h-0 w-full flex-col gap-3 overflow-y-auto p-4">
      {/* header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-semibold text-[var(--text-primary)]">
              {tf("view.showroom.title", "Showroom")}
            </h1>
            <Badge tone="accent" className="font-mono text-[10px]">
              {controller.projects.length} Projekte
            </Badge>
            {controller.treeCached && (
              <Badge tone="neutral" className="font-mono text-[9px]">
                cache
              </Badge>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
            {tf(
              "view.showroom.subtitle",
              "Projekt-Artefakte, Berichte und Micro-Apps an einem Ort.",
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Tabs items={tabs} value={tab} onChange={setTab} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void controller.reloadTree()}
            disabled={controller.treeLoading}
            title={tf("view.showroom.title_refresh", "Baum neu laden")}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", controller.treeLoading && "animate-spin")}
            />
            {tf("view.showroom.action_sync", "Sync")}
          </Button>
        </div>
      </header>

      {notice && (
        <ShowroomBanner tone={notice.tone} onDismiss={controller.clearNotice}>
          {notice.message}
        </ShowroomBanner>
      )}

      {/* body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === "files" ? (
          <div className="flex h-full min-h-0 flex-col gap-2">
            <div className="grid min-h-0 flex-1 gap-2 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
              <div className="flex min-h-0 flex-col gap-2">
                <FileTreePanel controller={controller} t={tf} />
                <TrashPanel
                  controller={controller}
                  t={tf}
                  onRequestRestore={(entry) => setPending({ kind: "restore", entry })}
                  onRequestPurge={(entry) => setPending({ kind: "purge", entry })}
                />
              </div>
              <FileInspectorPanel
                controller={controller}
                t={tf}
                onRequestDelete={() => {
                  if (controller.selectedEntry) {
                    setPending({ kind: "delete", entry: controller.selectedEntry });
                  }
                }}
                onRequestPurge={() => {
                  if (controller.selectedEntry) {
                    setPending({ kind: "purge", entry: controller.selectedEntry });
                  }
                }}
              />
            </div>
          </div>
        ) : tab === "reports" ? (
          <div className="h-full min-h-0 overflow-auto">
            <ReportsPanel controller={controller} t={tf} />
          </div>
        ) : (
          <div className="h-full min-h-0 overflow-auto">
            <AppsGalleryPanel controller={controller} t={tf} />
          </div>
        )}
      </div>

      <ActionConfirm
        pending={pending}
        controller={controller}
        t={tf}
        busy={busy}
        onClose={() => setPending(null)}
      />
    </div>
  );
}

/**
 * One dialog for all three destructive/lifecycle actions.
 *
 * `purge` is the only irreversible one, so it alone requires the explicit
 * acknowledgement checkbox (two-step confirmation) — an upgrade over the
 * legacy single `confirm()`.
 */
function ActionConfirm({
  pending,
  controller,
  t,
  busy,
  onClose,
}: {
  pending: PendingAction;
  controller: ReturnType<typeof useShowroom>;
  t: TFn;
  busy: boolean;
  onClose: () => void;
}) {
  const entry = pending?.entry ?? null;
  const name = entry?.name ?? "";
  const dir = Boolean(entry?.is_dir);

  const run = async () => {
    if (!pending || !entry) return;
    if (pending.kind === "delete") await controller.deleteFile(entry.path);
    else if (pending.kind === "restore") await controller.restoreFile(entry.path);
    else await controller.purgeFile(entry.path);
    onClose();
  };

  const title =
    pending?.kind === "purge"
      ? t("view.showroom.title_purge", "Endgültig löschen")
      : pending?.kind === "restore"
        ? t("view.showroom.title_restore", "Wiederherstellen")
        : t("view.showroom.title_delete", "In den Papierkorb verschieben");

  const description = !pending ? null : pending.kind === "purge" ? (
    <span>
      <strong className="font-semibold text-[var(--text-primary)]">{name}</strong>{" "}
      {dir ? "wird mit allen Inhalten" : "wird"} unwiderruflich aus dem Papierkorb entfernt.
      Die Datei kann danach nicht mehr wiederhergestellt werden.
    </span>
  ) : pending.kind === "restore" ? (
    <span>
      <strong className="font-semibold text-[var(--text-primary)]">{name}</strong> wird an den
      ursprünglichen Zielordner zurückgelegt (Ordner → Projektwurzel, Datei →
      03_Endprodukte).
    </span>
  ) : (
    <span>
      <strong className="font-semibold text-[var(--text-primary)]">{name}</strong> wird in den
      Papierkorb verschoben und kann von dort wiederhergestellt werden.
    </span>
  );

  return (
    <ConfirmDialog
      open={pending !== null}
      title={title}
      description={description ?? ""}
      confirmLabel={title}
      requireAcknowledge={pending?.kind === "purge"}
      busy={busy}
      onConfirm={() => void run()}
      onCancel={onClose}
    />
  );
}
