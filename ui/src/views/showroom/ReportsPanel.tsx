import { useMemo, useRef, useState } from "react";
import { Archive, FileText, FolderOpen, Search } from "lucide-react";
import { Button, EmptyState, IconTile, Input, ListRow, Pane, Skeleton } from "@/components/ui";
import type { ShowroomReportEntry } from "@/lib/api";
import { goTo } from "@/lib/navigate";
import { readableName } from "@/lib/readableName";
import { GateHint } from "./Feedback";
import { CopyButtons, Reader, TextBody, TextModeTabs, type TextMode } from "./parts";
import type { ShowroomController } from "./useShowroom";
import { formatBytes } from "./shared";

const DAY = 86_400_000;

function groupOf(report: ShowroomReportEntry): string {
  const age = Date.now() - (report.mtime ?? 0) * 1000;
  return age < DAY ? "Heute" : age < 7 * DAY ? "Diese Woche" : age < 31 * DAY ? "Diesen Monat" : "Älter";
}

function shortDate(report: ShowroomReportEntry): string {
  return report.mtime ? new Date(report.mtime * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" }) : (report.date ?? "");
}

export function ReportsPanel({ controller }: { controller: ShowroomController }) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<TextMode>("rendered");
  const bodyRef = useRef<HTMLDivElement>(null);
  const { reports, activeReport } = controller;

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const result = new Map<string, ShowroomReportEntry[]>();
    for (const report of reports) {
      if (needle && !`${report.filename} ${report.title ?? ""} ${report.author ?? ""}`.toLowerCase().includes(needle)) continue;
      const key = groupOf(report);
      result.set(key, [...(result.get(key) ?? []), report]);
    }
    return [...result];
  }, [reports, query]);

  const active = reports.find((report) => report.filename === activeReport) ?? null;
  const author = (report: ShowroomReportEntry) => (report.author && report.author !== "default" ? (controller.people[report.author] ?? readableName(report.author)) : "");

  return (
    <div className="grid h-full min-h-0 gap-5 md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col gap-2">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Berichte suchen" aria-label="Berichte suchen" leadingIcon={<Search className="h-4 w-4" />} />
        <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-3">
          {controller.reportsError ? <GateHint error={controller.reportsError} /> : null}
          {controller.reportsLoading && !reports.length ? <Skeleton className="h-40 w-full" /> : null}
          {!controller.reportsLoading && !controller.reportsError && !groups.length ? (
            <EmptyState title={query ? "Kein Bericht gefunden" : "Noch keine Berichte"} description={query ? undefined : "Fertige Berichte deiner Agenten erscheinen hier."} />
          ) : null}
          {groups.map(([label, entries]) => (
            <div key={label} className="space-y-1.5">
              <p className="pt-2 text-xs font-medium text-[var(--ds-text-muted)]">{label}</p>
              {entries.map((report) => (
                <ListRow
                  key={report.filename}
                  selected={report.filename === activeReport}
                  onClick={() => void controller.openReport(report.filename)}
                  title={<span title={report.filename}>{readableName(report.filename)}</span>}
                  sub={[author(report), shortDate(report)].filter(Boolean).join(", ")}
                  lead={<IconTile><FileText /></IconTile>}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      {!active ? (
        <Pane className="flex h-full items-center justify-center">
          <EmptyState icon={<FileText className="h-6 w-6" />} title="Kein Bericht ausgewählt" description="Wähle links einen Bericht zum Lesen." />
        </Pane>
      ) : (
        <Reader
          title={readableName(active.filename)}
          meta={[author(active), active.date, formatBytes(active.size), active.filename].filter(Boolean).join(" · ")}
          actions={<TextModeTabs value={mode} onChange={setMode} />}
          large={controller.reportContent ? () => <TextBody text={controller.reportContent} mode={mode} /> : undefined}
          footer={
            <>
              <CopyButtons text={controller.reportContent} bodyRef={bodyRef} />
              {active.project ? (
                <Button onClick={() => goTo(`/app/operations?tab=projects&project=${encodeURIComponent(active.project ?? "")}`)}>
                  <FolderOpen className="h-4 w-4" />
                  Zum Projekt
                </Button>
              ) : null}
              <span className="ml-auto">
                <Button disabled={controller.busy !== null} onClick={() => void controller.archiveToObsidian(active.filename)}>
                  <Archive className="h-4 w-4" />
                  Nach Obsidian archivieren
                </Button>
              </span>
            </>
          }
        >
          {controller.reportError ? (
            <GateHint error={controller.reportError} />
          ) : controller.reportLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : (
            <TextBody text={controller.reportContent} mode={mode} bodyRef={bodyRef} />
          )}
        </Reader>
      )}
    </div>
  );
}
