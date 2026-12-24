import { useRef, useState, type DragEvent } from "react";
import { Check, ExternalLink, Mic, Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { clipUrl, uploadClip, type ForYouGate, type ForYouScene } from "@/lib/api/forYou";
import { cn } from "@/lib/cn";
import { VoiceOverStudioModal } from "@/views/operations/VoiceOverStudioModal";
import { CopyButton } from "@/views/operations/WorkflowScriptReview";
import { errorText } from "./errorText";
import { PartProgress } from "./ForYouView";

const VIDEO_TYPES = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
const FLOW_URL = "https://labs.google/fx/tools/flow";

function StateMark({ done, label }: { done: boolean; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold",
        done
          ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]"
          : "border-dashed border-[var(--ds-border-strong)] text-[var(--ds-text-muted)]",
      )}
    >
      {done && <Check className="h-3 w-3" />}
      {label} {done ? "liegt vor" : "fehlt"}
    </span>
  );
}

function SceneRow({
  taskId,
  scene,
  busy,
  onRecord,
  onFile,
}: {
  taskId: string;
  scene: ForYouScene;
  busy: boolean;
  onRecord: () => void;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <li className="space-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-bold text-[var(--ds-text-primary)]">Szene {scene.nr}</h4>
        {scene.zeit && <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{scene.zeit}</span>}
        <span className="ml-auto flex flex-wrap gap-1.5">
          <StateMark done={scene.recorded} label="Stimme" />
          <StateMark done={Boolean(scene.clip)} label="Clip" />
        </span>
      </div>

      <div className="grid gap-4 @2xl:grid-cols-2">
        <div className="order-2 min-w-0 space-y-2">
          <p className="break-words text-base leading-relaxed text-[var(--ds-text-primary)]">{scene.text}</p>
          <Button onClick={onRecord}>
            <Mic className="h-4 w-4 text-[var(--ds-danger)]" />
            {scene.recorded ? "Anhören oder neu aufnehmen" : "Aufnehmen"}
          </Button>
        </div>

        <div className="order-1 min-w-0 space-y-2">
          {scene.flow_prompt && (
            <div className="space-y-1.5 rounded-xl bg-[var(--ds-bg-subtle)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ds-text-secondary)]">Prompt für Google Flow</span>
                <CopyButton text={scene.flow_prompt} label="Prompt kopieren" />
              </div>
              <p className="select-text break-words font-mono font-sans! text-xs leading-relaxed text-[var(--ds-text-primary)]">
                {scene.flow_prompt}
              </p>
            </div>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOver(false);
              const file = e.dataTransfer.files[0];
              if (file) onFile(file);
            }}
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-xl border-2 border-dashed p-2.5",
              over ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" : "border-[var(--ds-border-strong)]",
            )}
          >
            {scene.clip && (
              <video
                src={clipUrl(taskId, scene.clip)}
                controls
                preload="metadata"
                className="h-32 max-w-full rounded-lg bg-black"
                aria-label={`Clip zu Szene ${scene.nr}`}
              />
            )}
            <div className="space-y-1.5">
              <p className="text-xs text-[var(--ds-text-secondary)]">
                {busy ? "Clip wird hochgeladen …" : scene.clip ? "Anderen Clip hierher ziehen" : "Clip hierher ziehen"}
              </p>
              <Button size="xs" disabled={busy} onClick={() => inputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                {scene.clip ? "Clip ersetzen" : "Clip auswählen"}
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept={VIDEO_TYPES}
                className="hidden"
                aria-label={`Clip für Szene ${scene.nr}`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onFile(file);
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Haltepunkt 3: Stimme je Szene aufnehmen, Flow-Prompts kopieren, Clips ablegen. */
export function MaterialWorkspace({
  gate,
  onChanged,
  onMessage,
}: {
  gate: ForYouGate;
  onChanged: () => Promise<void>;
  onMessage: (text: string) => void;
}) {
  const [studioOpen, setStudioOpen] = useState(false);
  const [busyScene, setBusyScene] = useState<number | null>(null);
  const manyRef = useRef<HTMLInputElement>(null);
  const taskId = gate.item.id;
  const clipUrls = Object.fromEntries(gate.scenes.flatMap((s) => (s.clip ? [[s.nr, clipUrl(taskId, s.clip)]] : [])));

  const upload = async (jobs: Array<{ scene: number; file: File }>, extra = "") => {
    onMessage("");
    try {
      for (const { scene, file } of jobs) {
        setBusyScene(scene);
        await uploadClip(taskId, scene, file);
      }
      onMessage(extra);
    } catch (e) {
      onMessage(errorText(e));
    } finally {
      setBusyScene(null);
      await onChanged();
    }
  };

  // Mehrere Clips auf einmal: nach Dateiname sortiert auf die Szenen ohne Clip.
  const uploadMany = (list: FileList) => {
    const files = [...list].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    if (files.length === 0) return;
    const free = gate.scenes.filter((s) => !s.clip);
    const jobs = files.slice(0, free.length).map((file, i) => ({ scene: free[i]!.nr, file }));
    const left = files.length - jobs.length;
    void upload(jobs, left > 0 ? `${left} Clip(s) hatten keine freie Szene mehr und wurden nicht übernommen.` : "");
  };

  const onDropAll = (e: DragEvent) => {
    e.preventDefault();
    if (busyScene === null) uploadMany(e.dataTransfer.files);
  };

  if (gate.scenes.length === 0) {
    return (
      <p className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-sm text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
        Das Skript dieses Laufs lässt sich nicht in Szenen aufteilen. Du kannst den Schritt bewusst überspringen.
      </p>
    );
  }

  return (
    <div className="space-y-4" onDragOver={(e) => e.preventDefault()} onDrop={onDropAll}>
      <div className="flex flex-wrap gap-x-6 gap-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4">
        {gate.item.parts.map((part) => (
          <PartProgress key={part.action} part={part} />
        ))}
        <div className="flex w-full flex-wrap gap-2">
          <Button onClick={() => setStudioOpen(true)}>
            <Mic className="h-4 w-4 text-[var(--ds-danger)]" />
            Aufnahme-Studio öffnen
          </Button>
          <Button disabled={busyScene !== null} onClick={() => manyRef.current?.click()}>
            <Upload className="h-4 w-4 text-[var(--ds-text-secondary)]" />
            Alle Clips auf einmal ablegen
          </Button>
          <Button variant="ghost" onClick={() => window.open(FLOW_URL, "_blank", "noopener,noreferrer")}>
            <ExternalLink className="h-4 w-4" />
            Google Flow öffnen
          </Button>
          <input
            ref={manyRef}
            type="file"
            multiple
            accept={VIDEO_TYPES}
            className="hidden"
            aria-label="Alle Clips"
            onChange={(e) => {
              if (e.target.files) uploadMany(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
        <p className="w-full break-words text-xs text-[var(--ds-text-muted)]">
          Mehrere Clips werden nach Dateinamen sortiert den Szenen ohne Clip zugeordnet. Ablage: {gate.clips_folder}
        </p>
      </div>

      <ol className="space-y-3">
        {gate.scenes.map((scene) => (
          <SceneRow
            key={scene.nr}
            taskId={taskId}
            scene={scene}
            busy={busyScene === scene.nr}
            onRecord={() => setStudioOpen(true)}
            onFile={(file) => void upload([{ scene: scene.nr, file }])}
          />
        ))}
      </ol>

      {studioOpen && (
        <VoiceOverStudioModal
          open
          sessionId={gate.session_id}
          taskId={taskId}
          title={gate.item.topic}
          clipUrls={clipUrls}
          onClose={() => {
            setStudioOpen(false);
            void onChanged();
          }}
        />
      )}
    </div>
  );
}
