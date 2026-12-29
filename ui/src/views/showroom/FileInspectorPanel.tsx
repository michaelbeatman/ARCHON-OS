import { useRef, useState } from "react";
import { Archive, Download, ExternalLink, FolderSearch, MonitorDown, Play, Trash2, X } from "lucide-react";
import { ActionMenu, Button, Chip, EmptyState, Hint, Pane, Skeleton } from "@/components/ui";
import type { ShowroomProject } from "@/lib/api";
import { readableName } from "@/lib/readableName";
import { GateHint } from "./Feedback";
import { CopyButtons, Reader, TextBody, TextModeTabs, type TextMode } from "./parts";
import type { ShowroomController } from "./useShowroom";
import { SECTION_ORDER, downloadText, formatBytes, isRunnable, sectionEntries } from "./shared";

/** Projekt und Abschnitt, in dem die Datei liegt, als lesbare Angabe. */
function whereabouts(projects: readonly ShowroomProject[], path: string): string {
  for (const project of projects) {
    const name = readableName(project.folder || project.title || project.id);
    if (project.root_files?.some((entry) => entry.path === path)) return name;
    const section = SECTION_ORDER.find((s) => sectionEntries(project, s.id).some((entry) => entry.path === path));
    if (section) return `${name} · ${section.label}`;
  }
  return "";
}

function RunOutput({ controller }: { controller: ShowroomController }) {
  const result = controller.runResult;
  if (!controller.running && !result && !controller.runError) return null;
  return (
    <Pane className="mt-4 p-3">
      <div className="flex items-center gap-2">
        <h3 className="text-[13px] font-semibold">Ausgabe der Sandbox</h3>
        {result ? (
          <Chip tone={result.status === "success" ? "ok" : result.status === "timeout" ? "warn" : "bad"}>
            {result.status === "success" ? "Fertig" : result.status === "timeout" ? "Zeit überschritten" : "Fehler"}
          </Chip>
        ) : null}
        {result ? (
          <span className="text-xs text-[var(--ds-text-muted)]">
            {result.duration_ms ?? 0} ms · Exit {result.exit_code ?? "–"} · {[result.language, result.engine].filter(Boolean).join(", ")}
          </span>
        ) : null}
        <button type="button" className="ml-auto cursor-pointer p-1" onClick={controller.clearRunResult} aria-label="Ausgabe schließen">
          <X className="h-4 w-4" />
        </button>
      </div>
      {controller.runError ? (
        <Hint tone="warn" className="mt-2">{controller.runError}</Hint>
      ) : (
        <pre className="mt-2 max-h-56 overflow-auto rounded-[8px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text">
          {controller.running ? "Die Sandbox startet …" : [result?.stdout, result?.stderr && `Fehler:\n${result.stderr}`].filter(Boolean).join("\n") || "Keine Ausgabe"}
        </pre>
      )}
    </Pane>
  );
}

export function FileInspectorPanel({
  controller,
  onRequestDelete,
  onRequestPurge,
}: {
  controller: ShowroomController;
  onRequestDelete: () => void;
  onRequestPurge: () => void;
}) {
  const [mode, setMode] = useState<TextMode>("rendered");
  const bodyRef = useRef<HTMLDivElement>(null);
  const entry = controller.selectedEntry;
  const content = controller.fileContent;

  if (!entry) {
    return (
      <Pane className="flex h-full items-center justify-center">
        <EmptyState icon={<FolderSearch className="h-6 w-6" />} title="Keine Datei ausgewählt" description="Öffne links ein Projekt und wähle eine Datei." />
      </Pane>
    );
  }

  const body = content?.content ?? "";
  const switchable = content?.type === "markdown" || content?.type === "text";
  const busy = controller.busy !== null;

  const view = (large: boolean) => {
    if (controller.fileError) return <GateHint error={controller.fileError} />;
    if (controller.fileLoading) {
      return (
        <div className="space-y-2.5">
          {["w-2/3", "w-full", "w-5/6", "w-1/2"].map((width) => (
            <Skeleton key={width} className={`h-3 ${width}`} />
          ))}
        </div>
      );
    }
    if (content?.type === "image" && content.data_url) {
      return <img src={content.data_url} alt={entry.name} className={large ? "mx-auto max-w-full" : "mx-auto max-h-full max-w-full rounded-[10px] object-contain"} />;
    }
    if (content?.type === "pdf" && content.data_url) {
      return <iframe title={entry.name} src={content.data_url} sandbox="" className={large ? "h-[72vh] w-full" : "h-full min-h-[420px] w-full"} />;
    }
    return (
      <>
        {content?.type === "html" ? <Hint className="mb-3">Webseiten werden hier nur als Quelltext gezeigt und nicht ausgeführt.</Hint> : null}
        <TextBody text={body} mode={switchable ? mode : "raw"} bodyRef={large ? undefined : bodyRef} />
      </>
    );
  };

  return (
    <Reader
      title={readableName(entry.name)}
      meta={<span title={entry.path}>{[whereabouts(controller.projects, entry.path), formatBytes(content?.size ?? entry.size), content?.mtime ?? entry.date, entry.name].filter(Boolean).join(" · ")}</span>}
      actions={
        <>
          {isRunnable(entry) ? (
            <Button onClick={() => void controller.runCode(entry.path)} disabled={controller.running} title="Führt den Code abgeschirmt aus">
              <Play className="h-4 w-4" />
              {controller.running ? "Läuft …" : "Sandbox Run"}
            </Button>
          ) : null}
          {content?.type === "pdf" && content.data_url ? (
            <Button onClick={() => window.open(content.data_url, "_blank", "noopener")}>
              <ExternalLink className="h-4 w-4" />
              Neuer Tab
            </Button>
          ) : null}
          {switchable ? <TextModeTabs value={mode} onChange={setMode} /> : null}
        </>
      }
      large={content ? () => view(true) : undefined}
      footer={
        <>
          <CopyButtons text={body} bodyRef={bodyRef} />
          <Button size="icon" disabled={!body} onClick={() => downloadText(content?.name ?? entry.name, body)} title="Herunterladen" aria-label="Herunterladen">
            <Download className="h-4 w-4 shrink-0" />
          </Button>
          <Button disabled={busy} onClick={() => void controller.exportToDesktop(entry.path)}>
            <MonitorDown className="h-4 w-4" />
            Auf den Desktop
          </Button>
          <Button disabled={busy} onClick={() => void controller.archiveToObsidian(entry.name)} title="Nach Obsidian archivieren">
            <Archive className="h-4 w-4" />
            Obsidian
          </Button>
          <span className="ml-auto">
            <ActionMenu
              className="[&_.os-action-menu-panel]:top-auto [&_.os-action-menu-panel]:bottom-full [&_.os-action-menu-panel]:mb-1"
              trigger={
                <Button size="icon" disabled={busy} title="Löschen" aria-label="Löschen">
                  <Trash2 className="h-4 w-4 shrink-0 text-[var(--ds-danger)]" />
                </Button>
              }
              items={[
                { label: "In den Papierkorb", icon: <Trash2 className="h-4 w-4" />, onClick: onRequestDelete },
                { label: "Endgültig vernichten", icon: <X className="h-4 w-4" />, onClick: onRequestPurge, danger: true },
              ]}
            />
          </span>
        </>
      }
    >
      {view(false)}
      <RunOutput controller={controller} />
    </Reader>
  );
}
