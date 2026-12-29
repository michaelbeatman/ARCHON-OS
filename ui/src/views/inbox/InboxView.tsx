/* Eingang: eine Liste für alles, was hereinkommt. Freigaben und Entwürfe stehen oben,
 * gleiche Alarme sind zu einer Zeile zusammengefasst. Farben, Anheften und „Erledigt“
 * bleiben im Browser; „Absender vertrauen“ gilt auf dem Server.
 *
 * Brücke zum Chat: sessionStorage `archon:inbox-analyze-pending` und das Ereignis
 * `archon:inbox-to-chat` (siehe OperationsShellView). */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Check, FolderSync, Inbox, KeyRound, Mail, MailCheck, MessagesSquare, Pin, Search, ShieldAlert, ShieldCheck, Webhook } from "lucide-react";
import { Avatar, Banner, Button, Chip, EmptyState, Fold, Hint, IconTile, Input, ListRow, Modal, PageHeader, PageShell, Pane, PillFilter, Select, Skeleton, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { LineIcon } from "@/components/ui/LineIcon";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { shortWhen, toMillis } from "@/lib/messageTime";
import { menuTitle } from "@/nav/navigation";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { RequestPane, isRights, useOwnApprovalList, type OpenRequest } from "@/views/approvals/RequestPane";
import { DraftPane } from "./DraftPane";
import { MessagePane } from "./MessagePane";
import { CHANNEL_LABEL, MARKERS, isQuarantined, markerColor, mentionsRequest, senderName, splitAlarms, titleOf, type AlarmGroup, type ChannelId, type EmailDraft, type Message } from "./model";
import { useMessages } from "./useMessages";
import { WatcherConfigPanel } from "./WatcherConfigPanel";

type Category = "all" | ChannelId | "approvals";
type DraftFilter = "open" | "later" | "sent" | "discarded";

const TABS: ReadonlyArray<{ id: Category; icon: string; key: string; label: string }> = [
  { id: "all", icon: "overview.png", key: "view.inbox.tab_overview", label: "Übersicht" },
  { id: "webhook", icon: "inbox_webhooks.png", key: "view.inbox.tab_webhooks", label: "Webhooks" },
  { id: "internal", icon: "inbox_intern.png", key: "view.inbox.tab_intern", label: "Intern" },
  { id: "email", icon: "inbox_email.png", key: "view.inbox.tab_email", label: "E-Mail" },
  { id: "messenger", icon: "inbox_messenger.png", key: "view.inbox.tab_messenger", label: "Messenger" },
  { id: "approvals", icon: "approvals.png?v=2026112045", key: "view.inbox.tab_approvals", label: "Freigaben" },
];

const CHANNEL_ICON: Record<ChannelId, ReactNode> = { webhook: <Webhook />, internal: <Inbox />, email: <Mail />, messenger: <MessagesSquare /> };

const DRAFT_STATES: Record<DraftFilter, readonly string[]> = {
  open: ["pending", "generating"],
  later: ["snoozed"],
  sent: ["approved", "sent"],
  discarded: ["rejected"],
};

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="pt-2 text-xs font-medium text-[var(--ds-text-muted)] first:pt-0">{title}</p>
      {children}
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function InboxView() {
  const { t } = useI18n();
  const inbox = useMessages();
  useOwnApprovalList(true);
  const [category, setCategory] = useState<Category>("all");
  const [layout, setLayout] = useState<"list" | "columns">("list");
  const [query, setQuery] = useState("");
  const [marker, setMarker] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [draftFilter, setDraftFilter] = useState<DraftFilter>("open");
  const [selected, setSelected] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      (inbox.messages ?? []).filter(
        (m) =>
          (!pinnedOnly || inbox.pins[m.key]) &&
          (!marker || inbox.colors[m.key] === marker) &&
          (!needle || `${titleOf(m)} ${m.sender ?? ""} ${m.preview ?? ""} ${m.content ?? ""} ${m.badge ?? ""}`.toLowerCase().includes(needle)),
      ),
    [inbox.messages, inbox.pins, inbox.colors, pinnedOnly, marker, needle],
  );

  const inChannel = category === "all" ? visible : visible.filter((m) => m.channel === category);
  const { news: allNews, alarms: allAlarms } = useMemo(() => splitAlarms(inChannel.filter((m) => !mentionsRequest(m, inbox.requests))), [inChannel, inbox.requests]);
  const isDone = (key: string, at: number) => key in inbox.done && (inbox.done[key] ?? 0) >= at;
  // Am Schwarzen Brett bleibt sichtbar, was angeheftet ist, auch wenn es erledigt ist.
  const news = allNews.filter((m) => pinnedOnly || !isDone(m.key, m.at));
  const alarms = allAlarms.filter((a) => !isDone(a.key, a.latest.at));
  const finished = pinnedOnly ? [] : allNews.filter((m) => isDone(m.key, m.at));
  const finishedAlarms = allAlarms.filter((a) => isDone(a.key, a.latest.at));

  const plain = !pinnedOnly && !marker;
  const matches = (text: string) => !needle || text.toLowerCase().includes(needle);
  const requests = plain && (category === "all" || category === "internal" || category === "approvals") ? inbox.requests.filter((r) => matches(`${r.title} ${r.reason ?? ""}`)) : [];
  const openDrafts = inbox.drafts.filter((d) => DRAFT_STATES.open.includes(d.status));
  const drafts = category === "approvals" ? inbox.drafts.filter((d) => DRAFT_STATES[draftFilter].includes(d.status) && matches(`${d.subject} ${d.recipient} ${d.body_text}`)) : category === "all" && plain ? openDrafts.filter((d) => matches(`${d.subject} ${d.recipient}`)) : [];
  const shownRequests = category === "approvals" && draftFilter !== "open" ? [] : requests;

  const total = useMemo(() => {
    const split = splitAlarms((inbox.messages ?? []).filter((m) => !mentionsRequest(m, inbox.requests)));
    const undone = (key: string, at: number) => !(key in inbox.done) || (inbox.done[key] ?? 0) < at;
    return { news: split.news.filter((m) => undone(m.key, m.at)).length, alarms: split.alarms.filter((a) => undone(a.key, a.latest.at)).length };
  }, [inbox.messages, inbox.requests, inbox.done]);

  const order = [...shownRequests.map((r) => `r:${r.id}`), ...drafts.map((d) => `d:${d.draft_id}`), ...news.map((m) => `m:${m.key}`), ...alarms.map((a) => `a:${a.key}`)];
  const all = [...order, ...finished.map((m) => `m:${m.key}`), ...finishedAlarms.map((a) => `a:${a.key}`)];
  const current = selected && all.includes(selected) ? selected : (order[0] ?? null);

  const sync = async () => {
    setSyncing(true);
    setError("");
    try {
      const result = await apiFetch<{ status?: string; message?: string }>("/api/v1/inbox/emails/sync", { method: "POST", timeoutMs: 90_000 });
      if (result.status && !["success", "ok"].includes(result.status)) throw new Error(result.message || result.status);
      setNotice(result.message || "Postfächer sind abgeglichen.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      await inbox.reload();
      setSyncing(false);
    }
  };

  const toggleDone = (key: string, at: number) =>
    inbox.setDone((prev) => {
      const next = { ...prev };
      if (key in next && (next[key] ?? 0) >= at) delete next[key];
      else next[key] = at;
      return next;
    });

  const writerOf = (draft: EmailDraft) => (draft.agent_id && inbox.people[draft.agent_id] ? inbox.nameOf(draft.agent_id) : draft.agent_name || "Archon");

  const requestRow = (request: OpenRequest) => (
    <ListRow
      key={request.id}
      selected={current === `r:${request.id}`}
      onClick={() => setSelected(`r:${request.id}`)}
      title={request.title || "Freigabe"}
      sub={isRights(request) ? "Intern, Rechte-Freigabe" : "Intern, Freigabe"}
      lead={<IconTile>{isRights(request) ? <KeyRound /> : <ShieldCheck />}</IconTile>}
      trail={<span className="text-xs text-[var(--ds-text-muted)]">{shortWhen(toMillis(request.created_at))}</span>}
    />
  );

  const draftRow = (draft: EmailDraft) => {
    const person = draft.agent_id ? inbox.people[draft.agent_id] : undefined;
    return (
      <ListRow
        key={draft.draft_id}
        selected={current === `d:${draft.draft_id}`}
        onClick={() => setSelected(`d:${draft.draft_id}`)}
        title={draft.subject || "Ohne Betreff"}
        sub={category === "approvals" ? `${writerOf(draft)}, an ${draft.recipient}` : `E-Mail-Entwurf von ${writerOf(draft)}`}
        lead={category === "approvals" ? <Avatar src={person?.avatar_url || person?.avatar} name={writerOf(draft)} size={32} /> : <IconTile><MailCheck /></IconTile>}
        trail={
          draft.status === "generating" ? (
            <Chip>wird geschrieben</Chip>
          ) : draftFilter === "sent" && category === "approvals" ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <span className="text-xs text-[var(--ds-text-muted)]">{shortWhen(toMillis(draft.created_at))}</span>
          )
        }
      />
    );
  };

  const messageRow = (message: Message) => (
    <ListRow
      key={message.key}
      data-item-id={message.key}
      selected={current === `m:${message.key}`}
      onClick={() => setSelected(`m:${message.key}`)}
      title={titleOf(message)}
      sub={category === "all" ? `${CHANNEL_LABEL[message.channel]}, ${senderName(message)}` : senderName(message)}
      lead={<IconTile className={isQuarantined(message) ? "text-[var(--ds-danger)]" : undefined}>{isQuarantined(message) ? <ShieldAlert /> : CHANNEL_ICON[message.channel]}</IconTile>}
      trail={
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--ds-text-muted)]">
          {inbox.pins[message.key] ? <Pin className="h-3 w-3" aria-label="Am Schwarzen Brett" /> : null}
          {inbox.colors[message.key] ? <span className="h-2 w-2 rounded-full" style={{ background: markerColor(inbox.colors[message.key]) }} /> : null}
          {isQuarantined(message) ? <Chip tone="bad">Quarantäne</Chip> : shortWhen(message.at)}
        </span>
      }
    />
  );

  const alarmRow = (alarm: AlarmGroup) => (
    <ListRow
      key={alarm.key}
      selected={current === `a:${alarm.key}`}
      onClick={() => setSelected(`a:${alarm.key}`)}
      title={titleOf(alarm.latest)}
      sub={alarm.members.length > 1 ? `Intern, zuletzt ${shortWhen(alarm.latest.at)}` : `Intern, ${senderName(alarm.latest)}`}
      lead={<IconTile className="text-[var(--ds-danger)]"><AlertTriangle /></IconTile>}
      trail={alarm.members.length > 1 ? <Chip tone={alarm.members.length > 9 ? "bad" : "neutral"}>{alarm.members.length}-mal</Chip> : <span className="text-xs text-[var(--ds-text-muted)]">{shortWhen(alarm.latest.at)}</span>}
    />
  );

  const paneFor = (id: string | null) => {
    const kind = id?.slice(0, 2);
    const key = id?.slice(2) ?? "";
    const after = async (text: string) => {
      setNotice(text);
      setError("");
      await inbox.reload();
    };
    if (kind === "r:") {
      const request = inbox.requests.find((r) => r.id === key);
      if (request) return <RequestPane key={key} request={request} nameOf={inbox.nameOf} onDone={(text) => void after(text)} />;
    }
    if (kind === "d:") {
      const draft = inbox.drafts.find((d) => d.draft_id === key);
      // Nach einer neuen Fassung vom Agenten startet das Formular mit dem neuen Text.
      if (draft) return <DraftPane key={`${key}-${draft.updated_at}-${draft.status}`} draft={draft} writer={writerOf(draft)} onChanged={after} />;
    }
    const alarm = kind === "a:" ? allAlarms.find((a) => a.key === key) : undefined;
    const message = alarm?.latest ?? (kind === "m:" ? inbox.messages?.find((m) => m.key === key) : undefined);
    if (message) {
      const doneKey = alarm?.key ?? message.key;
      return (
        <MessagePane
          key={doneKey}
          message={message}
          members={alarm?.members}
          inbox={inbox}
          isDone={isDone(doneKey, message.at)}
          onDone={() => toggleDone(doneKey, message.at)}
          onDraft={(draft) => {
            setCategory("approvals");
            setDraftFilter("open");
            setSelected(`d:${draft.draft_id}`);
            setNotice("Der Entwurf ist fertig. Gesendet wird erst, wenn du ihn freigibst.");
          }}
          onNotice={setNotice}
          onError={setError}
        />
      );
    }
    return (
      <Pane className="flex h-full min-h-[240px] items-center justify-center">
        <EmptyState icon={<Inbox className="h-6 w-6" />} title="Nichts ausgewählt" description="Wähle links eine Nachricht, um sie zu lesen." />
      </Pane>
    );
  };

  const columns = category === "all" && layout === "columns";
  const tabItems: TabItem<Category>[] = TABS.map((tab) => ({
    id: tab.id,
    label: t(tab.key, tab.label),
    icon: <LineIcon src={`/static/img/cadre_icons/${tab.icon}`} alt="" className="h-10 w-10 object-contain" />,
    badge: tab.id === "approvals" && openDrafts.length ? openDrafts.length : undefined,
  }));

  const empty = !order.length && !finished.length && !finishedAlarms.length;
  const pinnedCount = (inbox.messages ?? []).filter((m) => inbox.pins[m.key]).length;

  return (
    <PageShell
      id="view-inbox"
      noScroll
      padded={false}
      className="bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)]"
      header={
        <PageHeader
          title={menuTitle("/eingang")}
          subtitle={inbox.messages ? `${count(total.news, "neue Nachricht", "neue Nachrichten")}, ${count(total.alarms, "Alarm", "Alarme")}` : "Lade …"}
          onHelp={() => openContextHelp("inbox")}
          helpTitle={t("view.inbox.title_help", "Hilfe zum Eingang")}
          actions={<SyncHeaderButton onClick={() => void sync()} disabled={syncing} spinning={syncing} title="Postfächer abgleichen und neu laden" />}
          tabs={
            <Tabs
              variant="tiles"
              id="inbox-filter"
              items={tabItems}
              value={category}
              onChange={(next) => {
                setCategory(next);
                setSelected(null);
              }}
              aria-label="Eingang"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-5 pt-1 pb-3">
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="w-full sm:w-64">
            <Input id="inbox-search-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nachrichten suchen" aria-label="Nachrichten suchen" leadingIcon={<Search className="h-4 w-4" />} />
          </span>
          <Select value={marker} onChange={(e) => setMarker(e.target.value)} aria-label="Nach Farbmarker filtern">
            <option value="">Alle Markierungen</option>
            {MARKERS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
          <Button aria-pressed={pinnedOnly} variant={pinnedOnly ? "primary" : "secondary"} onClick={() => setPinnedOnly((v) => !v)} title="Nur angeheftete Nachrichten">
            <Pin className="h-4 w-4" />
            Schwarzes Brett
            {pinnedCount ? <span className="opacity-60">{pinnedCount}</span> : null}
          </Button>
          <span className="ml-auto flex items-center gap-2">
            <Button onClick={() => setWatching(true)} title="Neue Dateien aus einem Ordner automatisch als Aufgabe übernehmen">
              <FolderSync className="h-4 w-4" />
              Ordner überwachen
            </Button>
            {category === "all" ? (
              <Tabs aria-label="Anordnung" items={[{ id: "list", label: "Liste" }, { id: "columns", label: "Spalten" }]} value={layout} onChange={setLayout} />
            ) : null}
          </span>
        </div>

        {notice ? <Banner tone="success" title={notice} onDismiss={() => setNotice("")} /> : null}
        {error ? <Banner tone="danger" title={error} onDismiss={() => setError("")} /> : null}
        {inbox.error ? <Hint tone="bad">Der Eingang konnte nicht geladen werden: {inbox.error}</Hint> : null}

        {columns ? (
          <div className="grid min-h-0 flex-1 gap-4 overflow-auto md:grid-cols-2 xl:grid-cols-4">
            {(["webhook", "internal", "email", "messenger"] as const).map((channel) => {
              const channelNews = news.filter((m) => m.channel === channel);
              return (
                <section key={channel} aria-label={CHANNEL_LABEL[channel]} className="flex min-h-0 min-w-0 flex-col gap-1.5">
                  <h2 className="flex items-center gap-2 text-[14px] font-semibold">
                    {CHANNEL_LABEL[channel]}
                    <Chip>{channelNews.length + (channel === "internal" ? alarms.length + requests.length : 0)}</Chip>
                  </h2>
                  <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                    {channel === "internal" ? (
                      <>
                        {requests.map(requestRow)}
                        {alarms.map(alarmRow)}
                      </>
                    ) : null}
                    {channel === "email" ? drafts.map(draftRow) : null}
                    {channelNews.map(messageRow)}
                    {!channelNews.length && channel !== "internal" ? <p className="py-3 text-xs text-[var(--ds-text-muted)]">Nichts Neues</p> : null}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className={cn("grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden", "lg:grid-cols-[minmax(300px,42%)_minmax(0,1fr)]")}>
            <div className="flex min-h-0 min-w-0 flex-col gap-2">
              {category === "approvals" ? (
                <PillFilter
                  aria-label="Stand"
                  value={draftFilter}
                  onChange={(next) => {
                    setDraftFilter(next);
                    setSelected(null);
                  }}
                  items={[
                    { id: "open", label: "Offen", count: openDrafts.length + inbox.requests.length },
                    { id: "later", label: "Später" },
                    { id: "sent", label: "Gesendet" },
                    { id: "discarded", label: "Verworfen" },
                  ]}
                />
              ) : null}
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                {!inbox.messages && !inbox.error ? <Skeleton className="h-40 w-full" /> : null}
                {inbox.messages && empty ? (
                  <EmptyState
                    icon={<Check className="h-6 w-6" />}
                    title={needle || marker || pinnedOnly ? "Nichts gefunden" : "Alles erledigt"}
                    description={needle || marker || pinnedOnly ? "Mit diesem Filter gibt es keine Einträge." : "Hier liegt gerade nichts Neues."}
                  />
                ) : null}
                {shownRequests.length || drafts.length ? (
                  <Group title={category === "approvals" ? (shownRequests.length ? "Rechte und Entwürfe" : "E-Mail-Entwürfe") : "Wartet auf dich"}>
                    {shownRequests.map(requestRow)}
                    {drafts.map(draftRow)}
                  </Group>
                ) : null}
                {category !== "approvals" && news.length ? <Group title={pinnedOnly ? "Schwarzes Brett" : "Neu"}>{news.map(messageRow)}</Group> : null}
                {category !== "approvals" && alarms.length ? <Group title="Alarme">{alarms.map(alarmRow)}</Group> : null}
                {category !== "approvals" && finished.length + finishedAlarms.length ? (
                  <Fold label={`Erledigt (${finished.length + finishedAlarms.length})`}>
                    <div className="space-y-1.5 opacity-70">
                      {finished.map(messageRow)}
                      {finishedAlarms.map(alarmRow)}
                    </div>
                  </Fold>
                ) : null}
              </div>
              {category === "approvals" ? (
                <p className="flex shrink-0 items-center gap-1.5 text-xs text-[var(--ds-text-muted)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Jede Entscheidung wird revisionssicher protokolliert.
                </p>
              ) : null}
            </div>
            {paneFor(current)}
          </div>
        )}
      </div>

      <Modal open={columns && selected !== null && all.includes(selected)} onClose={() => setSelected(null)} title="Nachricht" size="xl">
        <div className="h-[68vh]">{paneFor(selected)}</div>
      </Modal>
      <Modal open={watching} onClose={() => setWatching(false)} title="Ordner überwachen" subtitle="Neue Dateien in diesem Ordner werden automatisch zu Aufgaben." size="lg">
        <WatcherConfigPanel people={inbox.people} />
      </Modal>
    </PageShell>
  );
}

export default InboxView;
