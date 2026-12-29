import { useEffect, useState } from "react";
import { ArrowUp, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui";
import { Avatar, ListRow, Pane } from "@/components/ui/Flat";
import { apiFetch } from "@/lib/api";
import { shortWhen } from "@/lib/messageTime";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { libraryApi, type Answer, type FoundNote, type ReadingModel } from "./api";
import { describeError } from "./errors";
import { areaLabel } from "./works";

export interface Turn {
  question: string;
  scope: string;
  answer?: Answer;
  error?: string;
}

const RECENT_KEY = "archon_library_questions";

function recentQuestions(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(list) ? list.filter((q): q is string => typeof q === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

interface Clara {
  name: string;
  avatar?: string;
}

/** Name und Bild kommen aus dem Kader, sofern es dort eine Clara gibt. */
function useClara(): Clara {
  const [clara, setClara] = useState<Clara>({ name: "Clara" });
  useEffect(() => {
    apiFetch<{ profiles?: Array<{ name?: string; display_name?: string; avatar?: string }> }>("/api/hermes/profiles")
      .then((data) => {
        const hit = (data.profiles ?? []).find((p) => /clara/i.test(`${p.display_name ?? ""} ${p.name ?? ""}`));
        if (hit) setClara({ name: hit.display_name || hit.name || "Clara", avatar: hit.avatar });
      })
      .catch(() => undefined);
  }, []);
  return clara;
}

const kindOf = (source: FoundNote) => (source.path.startsWith("02_Wissensbibliothek/") ? "Werk" : "Notiz");

function Cited({ text, onPick }: { text: string; onPick: (n: number) => void }) {
  return (
    <p className="select-text whitespace-pre-wrap text-[14px] leading-relaxed">
      {text.split(/\[(\d+)\]/).map((part, index) =>
        index % 2 ? (
          <button key={index} type="button" onClick={() => onPick(Number(part))} className="mx-0.5 cursor-pointer rounded-full bg-[var(--ds-bg-subtle)] px-1.5 text-[11px] font-semibold">
            {part}
          </button>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export function AskTab({ turns, setTurns, scope, setScope, areas, onOpen }: {
  turns: Turn[];
  setTurns: React.Dispatch<React.SetStateAction<Turn[]>>;
  scope: string;
  setScope: (scope: string) => void;
  areas: ReadonlyArray<{ id: string; label: string }>;
  onOpen: (path: string) => void;
}) {
  const clara = useClara();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState(recentQuestions);
  const [model, setModel] = useState<ReadingModel | null>(null);
  const sources = [...turns].reverse().find((turn) => turn.answer)?.answer?.sources ?? [];
  const options = scope && !areas.some((a) => a.id === scope) ? [...areas, { id: scope, label: areaLabel(scope.split("/").pop()!.replace(/\.md$/i, "")) }] : areas;

  useEffect(() => {
    libraryApi.askModel().then(setModel).catch(() => setModel(null));
  }, []);

  const send = async (raw: string) => {
    const text = raw.trim();
    if (text.length < 2 || busy) return;
    setBusy(true);
    setQuestion("");
    setTurns((previous) => [...previous, { question: text, scope }]);
    const next = [text, ...recent.filter((q) => q !== text)].slice(0, 6);
    setRecent(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    let done: Partial<Turn>;
    try {
      done = { answer: await libraryApi.ask(text, scope) };
    } catch (error) {
      done = { error: describeError(error).message };
    }
    setTurns((previous) => previous.map((turn, i) => (i === previous.length - 1 ? { ...turn, ...done } : turn)));
    setBusy(false);
  };

  const pick = (list: FoundNote[], n: number) => {
    const hit = list.find((source) => source.n === n);
    if (hit) onOpen(hit.path);
  };

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <Pane className="flex min-h-[360px] flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {turns.length === 0 ? <p className="pt-8 text-center text-[13px] text-[var(--ds-text-muted)]">Stell eine Frage. Die Antwort kommt nur aus deinen Notizen und Werken, mit Belegen.</p> : null}
          {turns.map((turn, index) => (
            <div key={index} className="space-y-3">
              <p className="ml-auto w-fit max-w-[80%] rounded-[var(--ds-radius-lg)] bg-[var(--ds-bg-subtle)] px-4 py-2.5 text-[14px]">{turn.question}</p>
              <div className="flex items-start gap-3">
                <Avatar src={clara.avatar} name={clara.name} size={34} />
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold">{clara.name}</p>
                  {turn.answer ? (
                    <Cited text={turn.answer.answer} onPick={(n) => pick(turn.answer!.sources, n)} />
                  ) : (
                    <p className="text-[13px] text-[var(--ds-text-muted)]">{turn.error ?? "liest nach …"}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="shrink-0 border-t border-[var(--ds-border)] p-3">
          <form
            className="flex flex-wrap items-center gap-2 rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] p-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send(question);
            }}
          >
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Frage an deine Bibliothek"
              aria-label="Frage an deine Bibliothek"
              maxLength={2000}
              className="min-w-[180px] flex-1 bg-transparent px-2 text-[14px] outline-none"
            />
            <div className="w-52">
              <TaskSelect id="library-ask-scope" label="Bereich" value={scope} options={options.map((a) => ({ id: a.id, label: a.label }))} onChange={setScope} />
            </div>
            <Button type="submit" variant="primary" size="icon" aria-label="Fragen" title="Fragen" disabled={busy || question.trim().length < 2}>
              <ArrowUp className="h-4 w-4 shrink-0" />
            </Button>
          </form>
          {model ? (
            <p className="mt-1.5 text-xs text-[var(--ds-text-muted)]">
              {model.model ? (model.local ? `Liest lokal auf diesem Rechner (${model.model}).` : `Die Fundstellen gehen an das Gratis-Modell ${model.model}.`) : model.hint}
            </p>
          ) : null}
        </div>
      </Pane>

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <Pane className="p-4">
          <p className="mb-1 text-[14px] font-semibold">Belegstellen</p>
          {sources.length === 0 ? <p className="text-[13px] text-[var(--ds-text-muted)]">Noch keine.</p> : null}
          {sources.map((source) => (
            <ListRow
              key={source.path}
              lead={<span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ds-bg-subtle)] text-xs">{source.n}</span>}
              title={source.title}
              sub={`${kindOf(source)}, ${shortWhen(source.mtime * 1000)}`}
              trail={<ChevronRight className="h-4 w-4" />}
              onClick={() => onOpen(source.path)}
            />
          ))}
        </Pane>
        {recent.length ? (
          <Pane className="p-4">
            <p className="mb-1 text-[14px] font-semibold">Zuletzt gefragt</p>
            {recent.map((text) => (
              <button key={text} type="button" disabled={busy} onClick={() => void send(text)} className="block w-full cursor-pointer truncate py-1.5 text-left text-[13px] hover:underline">
                {text}
              </button>
            ))}
          </Pane>
        ) : null}
        <Pane className="p-4">
          <p className="text-[14px] font-semibold">AnythingLLM</p>
          <p className="mt-1 mb-3 text-[13px] text-[var(--ds-text-muted)]">Die frühere Wissensbasis, weiter mit einem Klick erreichbar.</p>
          <Button variant="secondary" onClick={() => window.open("/anythingllm-proxy/", "_blank", "noopener")}>
            <ExternalLink className="h-4 w-4" /> In neuem Tab öffnen
          </Button>
        </Pane>
      </div>
    </div>
  );
}
