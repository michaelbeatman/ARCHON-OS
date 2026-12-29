import { useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { retryUpload, type VideoUpload } from "@/lib/api/forYou";
import { errorText } from "./errorText";

const STATE: Record<VideoUpload["status"], string> = {
  uploading: "Wird gerade hochgeladen …",
  done: "Privat auf YouTube",
  failed: "Noch nicht hochgeladen",
  unclear: "Upload unklar",
};

function StateIcon({ status }: { status: VideoUpload["status"] }) {
  if (status === "uploading") return <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[var(--ds-text-muted)]" />;
  if (status === "done") return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ds-success)]" />;
  return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ds-warning)]" />;
}

/** Zuletzt abgenommene Videos: Stand bei YouTube, Link und zweiter Versuch. */
export function UploadList({
  title,
  uploads,
  onChanged,
}: {
  title: string;
  uploads: VideoUpload[];
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  if (uploads.length === 0) return null;

  const retry = async (runId: string) => {
    setError("");
    setBusy(runId);
    try {
      await retryUpload(runId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      await onChanged();
      setBusy("");
    }
  };

  return (
    <section className="space-y-2" data-testid="upload-list">
      <h2 className="text-[13.5px] font-semibold text-[var(--ds-text-primary)]">{title}</h2>
      {error && (
        <p role="alert" className="text-sm text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
          {error}
        </p>
      )}
      <ul className="divide-y divide-[var(--ds-border)] rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
        {uploads.map((video) => {
          const status = busy === video.run_id ? "uploading" : video.status;
          return (
            <li key={video.run_id} className="flex flex-wrap items-start gap-x-3 gap-y-2 p-3">
              <StateIcon status={status} />
              <div className="min-w-0 flex-1 basis-52 text-sm">
                <p className="break-words font-semibold text-[var(--ds-text-primary)]">{video.title}</p>
                <p className="text-[var(--ds-text-secondary)]">
                  {STATE[status]}
                  {status !== "uploading" && video.message && `. ${video.message}`}
                </p>
              </div>
              {status === "done" && video.url && (
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ds-border)] px-3 py-1.5 text-sm font-semibold text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)]"
                >
                  <ExternalLink className="h-4 w-4" />
                  In YouTube Studio öffnen
                </a>
              )}
              {(status === "failed" || status === "unclear") && (
                <Button size="sm" disabled={busy !== ""} onClick={() => void retry(video.run_id)}>
                  <RotateCcw className="h-4 w-4" />
                  {status === "unclear" ? "Trotzdem nochmal hochladen" : "Nochmal versuchen"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
