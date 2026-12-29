import { menuTitle } from "@/nav/navigation";
import { LineIcon } from "@/components/ui/LineIcon";
import { useEffect, useMemo, useState } from "react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { ShowroomFileEntry } from "@/lib/api";
import { AppsGalleryPanel } from "./AppsGalleryPanel";
import { ConfirmDialog, ShowroomBanner } from "./Feedback";
import { FileInspectorPanel } from "./FileInspectorPanel";
import { FileTreePanel } from "./FileTreePanel";
import { ReportsPanel } from "./ReportsPanel";
import { TrashPanel } from "./TrashPanel";
import { useShowroom } from "./useShowroom";
import { SUB_TABS, isTrashProject, type ShowroomTab, type TFn } from "./shared";

type PendingAction =
  | { kind: "delete" | "restore" | "purge"; entry: ShowroomFileEntry }
  | null;

export default function ShowroomView() {
  const { t } = useI18n();
  const tf: TFn = (key, fallback, params) => t(key, fallback, params);
  const controller = useShowroom();

  const [tab, setTab] = useState<ShowroomTab>("files");
  const [pending, setPending] = useState<PendingAction>(null);

  // Sprung von außen: ?tab=reports&file=<Name> oder ?tab=files&path=<Pfad>
  const { openReport, openFile } = controller;
  useEffect(() => {
    const follow = () => {
      const params = new URLSearchParams(window.location.search);
      const wanted = params.get("tab");
      if (wanted === "files" || wanted === "reports" || wanted === "apps") setTab(wanted);
      const file = params.get("file");
      const path = params.get("path");
      if (wanted === "reports" && file) void openReport(file);
      else if (path) void openFile({ path, name: path.split(/[\\/]/).pop() ?? path });
      if (wanted || path) window.history.replaceState(null, "", window.location.pathname);
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [openFile, openReport]);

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
            <LineIcon src="/static/img/cadre_icons/explorer.png" alt="" className="h-10 w-10 object-contain" />
          ) : entry.id === "reports" ? (
            <LineIcon src="/static/img/cadre_icons/berichte.png" alt="" className="h-10 w-10 object-contain" />
          ) : (
            <LineIcon src="/static/img/cadre_icons/showroom.png" alt="" className="h-10 w-10 object-contain" />
          ),
      })),
    [tf],
  );

  const busy = controller.busy !== null;
  const notice = controller.notice;
  const loading = tab === "reports" ? controller.reportsLoading : tab === "apps" ? controller.appsLoading : controller.treeLoading;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/showroom")} boldTitle
          subtitle={[
            `${controller.projects.filter((project) => !isTrashProject(project)).length} Projekte`,
            controller.loadedReportsOnce ? `${controller.reports.length} Berichte` : "",
            controller.loadedAppsOnce ? `${controller.apps.length} Apps` : "",
          ].filter(Boolean).join(", ")}
          actions={
            <SyncHeaderButton
              onClick={() => void (tab === "reports" ? controller.loadReports() : tab === "apps" ? controller.loadApps() : controller.reloadTree())}
              disabled={loading}
              spinning={loading}
              title="Neu laden"
            />
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={tab}
              onChange={setTab}
              aria-label={tf("view.showroom.title", "Showroom")}
              
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-[var(--ds-bg-surface)] px-5 pt-1 pb-3">
      {notice && (
        <ShowroomBanner tone={notice.tone} onDismiss={controller.clearNotice}>
          {notice.message}
        </ShowroomBanner>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto md:overflow-hidden">
        {tab === "files" ? (
          <div className="grid h-full min-h-0 gap-5 md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
            <div className="flex min-h-0 min-w-0 flex-col">
              <FileTreePanel controller={controller} />
              <TrashPanel
                controller={controller}
                onRequestRestore={(entry) => setPending({ kind: "restore", entry })}
                onRequestPurge={(entry) => setPending({ kind: "purge", entry })}
              />
            </div>
            <FileInspectorPanel
              controller={controller}
              onRequestDelete={() => controller.selectedEntry && setPending({ kind: "delete", entry: controller.selectedEntry })}
              onRequestPurge={() => controller.selectedEntry && setPending({ kind: "purge", entry: controller.selectedEntry })}
            />
          </div>
        ) : tab === "reports" ? (
          <ReportsPanel controller={controller} />
        ) : (
          <AppsGalleryPanel controller={controller} />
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
    </PageShell>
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
      <strong className="font-semibold">{name}</strong>{" "}
      {dir ? "wird mit allen Inhalten" : "wird"} unwiderruflich aus dem Papierkorb entfernt.
      Die Datei kann danach nicht mehr wiederhergestellt werden.
    </span>
  ) : pending.kind === "restore" ? (
    <span>
      <strong className="font-semibold">{name}</strong> wird an den
      ursprünglichen Platz zurückgelegt.
    </span>
  ) : (
    <span>
      <strong className="font-semibold">{name}</strong> wird in den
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
