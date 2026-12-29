import { Download, Square } from "lucide-react";
import { Button } from "@/components/ui";
import { Pane } from "@/components/ui/Flat";
import type { TranslateFn } from "./contracts";
import { ErrorBanner, NoticeBanner } from "./BoardroomKit";
import { TurnRow } from "./Conversation";
import { LiveFeed } from "./LiveFeed";
import { SetupForm, type SetupFormProps } from "./SetupForm";
import type { UseBoardroomDebate } from "./useBoardroomDebate";
import type { UseBoardroomFrameworks } from "./useBoardroomFrameworks";
import type { UseBoardroomInputs } from "./useBoardroomInputs";
import { VerdictCard, downloadTranscript } from "./VerdictCard";

export function DebateTab({ t, debate, frameworks, inputs, preset, onStart }: {
  t: TranslateFn;
  debate: UseBoardroomDebate;
  frameworks: UseBoardroomFrameworks;
  inputs: UseBoardroomInputs;
  preset: string;
  onStart: SetupFormProps["onStart"];
}) {
  const { state, isRunning } = debate;
  const speaker = [...state.turns].reverse().find((turn) => turn.agentName)?.agentName;
  const title = isRunning ? `Runde ${Math.max(1, state.round)} von ${state.maxRounds ?? "?"}` : state.phase === "idle" ? "Gespräch" : state.phase === "done" ? "Beendet" : "Angehalten";

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <SetupForm
        key={preset}
        preset={preset}
        t={t}
        frameworks={frameworks.options}
        participants={inputs.participants}
        attachment={inputs.attachment}
        isParsing={inputs.isParsing}
        attachmentError={inputs.attachmentError}
        isRunning={isRunning}
        onParseFile={(file) => void inputs.parseFile(file)}
        onClearAttachment={inputs.clearAttachment}
        onStart={onStart}
      />
      <Pane className="flex min-h-[360px] flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">{title}</p>
            <p className="truncate text-xs text-[var(--ds-text-muted)]">
              {isRunning ? (speaker ? `Zuletzt: ${speaker}` : "Der Tisch wird besetzt …") : [state.framework, state.chairman ? `Vorsitz ${state.chairman}` : ""].filter(Boolean).join(" · ")}
            </p>
          </div>
          {isRunning ? (
            <Button variant="secondary" onClick={debate.stop}>
              <Square className="h-4 w-4" /> Stoppen
            </Button>
          ) : state.result?.transcript && state.task ? (
            <Button variant="secondary" onClick={() => downloadTranscript(state.task ?? "boardroom", state.result?.transcript ?? "")}>
              <Download className="h-4 w-4" /> Exportieren
            </Button>
          ) : null}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {inputs.participantsError ? <ErrorBanner error={inputs.participantsError} /> : null}
          {state.warning ? <NoticeBanner text={state.warning} tone={state.phase === "error" ? "warning" : "info"} /> : null}
          <ErrorBanner error={state.error} />
          {state.result ? <VerdictCard result={state.result} t={t} /> : null}
          <LiveFeed
            turns={state.turns}
            isRunning={isRunning}
            placeholder={t("view.boardroom.waiting", "Warte auf den nächsten Beitrag…")}
            emptyTitle="Noch keine Debatte"
            emptyHint="Formuliere links die Frage und starte die Debatte."
            renderTurn={(turn) => <TurnRow turn={turn} participants={inputs.participants} />}
          />
        </div>
      </Pane>
    </div>
  );
}
