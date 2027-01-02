import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, CircleHelp, Clapperboard, KeyRound, Mail, Mic, PackageCheck, RefreshCw, SquareKanban, Workflow } from "lucide-react";
import { Banner, Button, Chip, EmptyState, Hint, IconTile, ListRow, Pane, PaneHead, PillFilter, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { ChatProfile } from "@/views/chatProfiles";
import { refreshTopics } from "@/lib/api/forYou";
import { longWhen, shortWhen, toMillis } from "@/lib/messageTime";
import { RequestPane, useOwnApprovalList } from "@/views/approvals/RequestPane";
import { DraftPane } from "@/views/inbox/DraftPane";
import type { EmailDraft } from "@/views/inbox/model";
import { CardPane, AttentionPane, ChangesPane } from "./CardPane";
import { errorText } from "./errorText";
import { ForYouGateView } from "./ForYouGateView";
import { useForYou } from "./ForYouContext";
import { TopicList } from "./TopicList";
import { UploadList } from "./UploadList";
import { waitingRows, type WaitingKind, type WaitingRow } from "./waiting";

type Area = "waiting" | "topics" | "done";
type Filter = "all" | WaitingKind;

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: "all", label: "Alle" },
  { id: "video", label: "Videos" },
  { id: "rights", label: "Rechte" },
  { id: "email", label: "E-Mails" },
  { id: "task", label: "Aufgaben" },
];

const DRAFT_POLL_MS = 20_000;
const OUTCOME = {
  freigegeben: { label: "Freigegeben", tone: "ok" },
  abgelehnt: { label: "Abgelehnt", tone: "bad" },
  geaendert: { label: "Neue Fassung", tone: "neutral" },
} as const;

function RowIcon({ row }: { row: WaitingRow }) {
  if (row.kind === "rights") return <KeyRound />;
  if (row.kind === "email") return <Mail />;
  if (row.kind === "video") return row.item?.parts.length ? <Mic /> : row.item?.actions.includes("abnehmen") ? <PackageCheck /> : <Clapperboard />;
  if (row.item?.source === "workflow") return <Workflow />;
  return row.attention?.kind === "agent_question" ? <CircleHelp /> : <SquareKanban />;
}

/** Entwürfe und Namen gehören nicht zur gemeinsamen Zählung und werden nur hier geladen. */
function useDraftsAndNames(active: boolean) {
  const [drafts, setDrafts] = useState<EmailDraft[]>([]);
  const [people, setPeople] = useState<Record<string, ChatProfile>>({});
  const loadDrafts = useCallback(async () => {
    const data = await apiFetch<{ drafts?: EmailDraft[] }>("/api/operations/email-drafts").catch(() => null);
    if (data) setDrafts((data.drafts ?? []).filter((d) => d.status === "pending" || d.status === "generating"));
  }, []);
  useEffect(() => {
    if (!active) return;
    void loadDrafts();
    void apiFetch<ChatProfile[] | { profiles?: ChatProfile[] }>("/api/hermes/profiles/lean")
      .then((data) => setPeople(Object.fromEntries((Array.isArray(data) ? data : (data.profiles ?? [])).map((p) => [p.id, p]))))
      .catch(() => undefined);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadDrafts();
    }, DRAFT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, loadDrafts]);
  const nameOf = useCallback((id: string) => people[id]?.person_name || people[id]?.name || id, [people]);
  return { drafts, loadDrafts, nameOf };
}

/** Alles, was auf den Menschen wartet: Videos, Rechte, E-Mails und Aufgaben in einer Liste. */
export function ForYouView({ active = true }: { active?: boolean }) {
  const { items, attention, approvals, decided, uploads, topics, error, openId, showCard, close, reload } = useForYou();
  const { drafts, loadDrafts, nameOf } = useDraftsAndNames(active);
  useOwnApprovalList(active);
  const [area, setArea] = useState<Area>("waiting");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(openId);
  const [notice, setNotice] = useState("");
  const [asking, setAsking] = useState(false);
  const [topicError, setTopicError] = useState("");

  useEffect(() => {
    if (!openId) return;
    setArea("waiting");
    setFilter("all");
    setSelected(openId);
  }, [openId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const rows = useMemo(
    () => waitingRows({ items: items ?? [], requests: approvals, drafts, attention: attention ?? [] }, nameOf),
    [items, approvals, drafts, attention, nameOf],
  );
  const shown = filter === "all" ? rows : rows.filter((r) => r.kind === filter);
  const urgent = shown.filter((r) => r.urgent);
  const later = shown.filter((r) => !r.urgent);
  const current = shown.find((r) => r.key === selected) ?? urgent[0] ?? later[0] ?? null;

  const after = async (text: string) => {
    setNotice(text);
    setSelected(null);
    close();
    await Promise.all([reload(), loadDrafts()]);
  };

  const askTopics = async () => {
    setTopicError("");
    setAsking(true);
    try {
      await refreshTopics();
    } catch (e) {
      setTopicError(errorText(e));
    } finally {
      await reload();
      setAsking(false);
    }
  };

  const row = (r: WaitingRow) => (
    <ListRow
      key={r.key}
      title={r.title}
      sub={r.sub}
      lead={
        <IconTile>
          <RowIcon row={r} />
        </IconTile>
      }
      trail={<span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{shortWhen(r.at)}</span>}
      selected={r.key === current?.key}
      onClick={() => setSelected(r.key)}
    />
  );

  const pane = () => {
    if (current?.request) return <RequestPane key={current.key} request={current.request} nameOf={nameOf} onDone={(text) => void after(text)} />;
    if (current?.draft) {
      const draft = current.draft;
      const writer = draft.agent_id ? nameOf(draft.agent_id) : draft.agent_name || "Archon";
      return <DraftPane key={`${current.key}-${draft.updated_at}-${draft.status}`} draft={draft} writer={writer} onChanged={after} />;
    }
    if (current?.attention) return <AttentionPane key={current.key} entry={current.attention} nameOf={nameOf} onOpen={showCard} onDone={(text) => void after(text)} />;
    if (current?.item?.source === "changes") return <ChangesPane key={current.key} item={current.item} onDone={(text) => void after(text)} />;
    if (current?.item?.source === "card") return <CardPane key={current.key} item={current.item} nameOf={nameOf} onOpen={showCard} onDone={(text) => void after(text)} />;
    if (current?.item) return <ForYouGateView key={current.key} taskId={current.item.id} onDone={(text) => void after(text)} />;
    if (items === null) return <Pane className="h-full min-h-[280px]" />;
    return (
      <Pane className="flex h-full min-h-[280px] items-center justify-center">
        <EmptyState
          icon={<PackageCheck className="h-6 w-6" />}
          title="Gerade wartet nichts auf dich."
          description="Sobald ein Ablauf deine Entscheidung, Aufnahme oder Abnahme braucht, erscheint er hier von selbst."
        />
      </Pane>
    );
  };

  const searching = topics?.status === "running" || asking;
  const running = uploads.filter((u) => u.status !== "done");

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3 text-[var(--ds-text-primary)]" data-testid="for-you">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Tabs
          aria-label="Bereich"
          items={[
            { id: "waiting", label: items === null ? "Wartet" : `Wartet ${rows.length}` },
            { id: "topics", label: topics?.open.length ? `Themen ${topics.open.length}` : "Themen" },
            { id: "done", label: "Erledigt" },
          ]}
          value={area}
          onChange={setArea}
        />
        {area === "topics" ? (
          <span className="ml-auto flex flex-wrap items-center gap-3 text-[13px] text-[var(--ds-text-muted)]">
            Neue Vorschläge kommen täglich um 8 Uhr
            <Button disabled={searching} onClick={() => void askTopics()}>
              <RefreshCw className={searching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
              {searching ? "Suche läuft …" : "Neue Vorschläge holen"}
            </Button>
          </span>
        ) : null}
      </div>

      {notice ? <Banner tone="success" title={notice} onDismiss={() => setNotice("")} /> : null}
      {error ? <Hint tone="bad">Die Aufgaben konnten nicht geladen werden: {error}</Hint> : null}

      {area === "waiting" ? (
        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-[minmax(320px,2fr)_3fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
          <div className="flex min-h-0 flex-col gap-2 lg:overflow-y-auto lg:pr-1">
            <PillFilter
              aria-label="Nach Art filtern"
              items={FILTERS.map((f) => ({ ...f, count: f.id === "all" ? undefined : rows.filter((r) => r.kind === f.id).length })).filter((f) => f.id === "all" || f.count)}
              value={filter}
              onChange={setFilter}
            />
            <UploadList title="YouTube-Upload" uploads={running} onChanged={reload} />
            {items === null && !error ? <p className="py-4 text-sm text-[var(--ds-text-muted)]">Lade deine Aufgaben …</p> : null}
            {urgent.length ? <h3 className="pt-1 text-[12.5px] font-semibold text-[var(--ds-text-muted)]">Heute fällig</h3> : null}
            {urgent.map(row)}
            {later.length ? <h3 className="pt-2 text-[12.5px] font-semibold text-[var(--ds-text-muted)]">Kann warten</h3> : null}
            {later.map(row)}
            {items && !rows.length ? <p className="py-2 text-sm text-[var(--ds-text-muted)]">Alles erledigt.</p> : null}
            {items && attention === null ? <Hint tone="warn">Hängende Aufgaben lassen sich gerade nicht lesen.</Hint> : null}
          </div>
          <div className="min-h-0 min-w-0">{pane()}</div>
        </div>
      ) : null}

      {area === "topics" ? (
        topics ? (
          <TopicList
            topics={topics}
            searching={searching}
            error={topicError}
            onStarted={(topic) => {
              setNotice(`„${topic}“ ist gestartet. Bestätige als Nächstes den Plan, er erscheint gleich hier in der Liste.`);
              setArea("waiting");
            }}
            onChanged={reload}
          />
        ) : (
          <p className="py-4 text-sm text-[var(--ds-text-muted)]">Lade die Themen …</p>
        )
      ) : null}

      {area === "done" ? (
        <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto lg:grid-cols-2">
          <Pane className="p-5">
            <PaneHead title="Deine letzten Entscheidungen" className="mb-3" />
            {decided.length ? (
              <div className="space-y-2">
                {decided.map((d) => (
                  <ListRow
                    key={d.id}
                    title={d.title}
                    sub={[longWhen(toMillis(d.at)), d.by ? `von ${nameOf(d.by)}` : "", d.wish ? `Wunsch: ${d.wish}` : ""].filter(Boolean).join(", ")}
                    trail={<Chip tone={OUTCOME[d.outcome].tone}>{OUTCOME[d.outcome].label}</Chip>}
                    onClick={() => showCard(d.id)}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--ds-text-muted)]">Hier steht bald, was du freigegeben oder abgelehnt hast.</p>
            )}
          </Pane>
          <Pane className="p-5">
            {uploads.some((u) => u.status === "done") ? (
              <UploadList title="Zuletzt hochgeladen" uploads={uploads.filter((u) => u.status === "done")} onChanged={reload} />
            ) : (
              <>
                <PaneHead title="Zuletzt hochgeladen" className="mb-3" />
                <p className="flex items-center gap-2 text-sm text-[var(--ds-text-muted)]">
                  <CalendarClock className="h-4 w-4" /> Noch kein Video auf YouTube.
                </p>
              </>
            )}
          </Pane>
        </div>
      ) : null}
    </div>
  );
}
