/* Posteingang & Triage nativ (P5b, 14.12.2026) — ersetzt InboxView-Capture,
 * 6 Substates, InboxDetailModal-Capture und die Portal-Datenschicht
 * (InboxData.tsx). Verträge:
 * GET /api/views/inbox/items → {webhooks|webhook, internal|intern, emails|email, telegram|messenger}
 * (Fallback: CEO-Inbox /api/ceo-inbox/messages, wenn Intern leer —
 * klar als Nebenzweig gekennzeichnet, wie InboxData)
 * GET /api/views/inbox/file?path= (nur absolute Pfade, Detailinhalt)
 * POST /api/v1/inbox/emails/sync (Sync-Knopf)
 * GET /api/operations/email-drafts → {status, drafts[], counts}
 * POST /api/operations/email-drafts/{id}/approve {approver_id}
 * PUT /api/operations/email-drafts/{id} {recipient, subject, body_text, updated_by}
 * POST .../snooze {hours, user_id} | .../regenerate {feedback, user_id} | .../reject {reason, user_id}
 *
 * Analyze-Verdrahtung („In Konsole“): setzt sessionStorage-Intent +
 * dispatcht archon:inbox-to-chat; MasterChatCore konsumiert beides
 * (Listener + Pending beim Mount) und sendet in den Master-Chat.
 * „Task erstellen“ dispatcht archon:open-dialog openOpsNewTaskModal
 * (DialogHost, wie bisher über den Bus). Pins/Farben/Trust liegen wie
 * bisher in localStorage (archon:inbox-pins/-trusted-senders, neu: -colors).
 */

import { menuTitle } from "@/nav/navigation";
import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { apiFetch, type CeoInboxMessage, type InboxItem, type InboxItemsResponse } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy } from "../settings/SettingsKit";
import { PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";

type Rec = Record<string, unknown>;
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));

type ChannelId = "webhook" | "internal" | "email" | "messenger";
type Category = "all" | ChannelId | "approvals";

interface EnrichedItem extends InboxItem {
  key: string;
  channel: ChannelId;
  ceo?: CeoInboxMessage;
}

const CHANNELS: Array<{ id: ChannelId; label: string; icon: string; empty: string }> = [
  { id: "webhook", label: "WEBHOOKS", icon: "/static/img/cadre_icons/inbox_webhooks.png", empty: "Keine Webhooks" },
  { id: "internal", label: "INTERN", icon: "/static/img/cadre_icons/inbox_intern.png", empty: "Keine internen Meldungen" },
  { id: "email", label: "E-MAIL", icon: "/static/img/cadre_icons/inbox_email.png", empty: "Keine neuen E-Mails" },
  { id: "messenger", label: "MESSENGER", icon: "/static/img/cadre_icons/inbox_messenger.png", empty: "Keine Messenger-Nachrichten" },
];

const COLOR_DOTS: Array<{ id: string; cls: string; title: string }> = [
  { id: "red", cls: "border-[var(--ds-border)]", title: "Hohe Priorität / Sofort" },
  { id: "orange", cls: "border-[var(--ds-border)]", title: "In Bearbeitung" },
  { id: "yellow", cls: "border-[var(--ds-border)]", title: "Review nötig" },
  { id: "green", cls: "border-[var(--ds-border)]", title: "Erledigt / Freigegeben" },
  { id: "blue", cls: "border-[var(--ds-border)]", title: "Information / Referenz" },
];

function loadJsonMap(key: string): Record<string, string | boolean> {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") as Record<string, string | boolean>;
  } catch {
    return {};
  }
}

function itemKey(channel: ChannelId, item: InboxItem, index: number): string {
  return item.id || item.path || `${channel}-${index}-${item.title || item.preview?.slice(0, 40) || "item"}`;
}

function itemTitle(item: InboxItem): string {
  return item.title || item.preview?.slice(0, 80) || "Eintrag";
}
function itemSender(item: InboxItem): string {
  return item.sender || item.source || "Absender unbekannt";
}
function itemMeta(item: InboxItem): string {
  if (item.timestamp) return item.timestamp;
  if (item.time) {
    const parsed = Date.parse(item.time);
    if (Number.isFinite(parsed)) return new Date(parsed).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return item.time.slice(0, 16).replace("T", " ");
  }
  return "";
}

function navigate(path: string) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function activeActor(): string {
  const w = window as unknown as {
    authManager?: { currentUser?: { username?: string } };
    archonCurrentUser?: { username?: string };
  };
  return w.authManager?.currentUser?.username || w.archonCurrentUser?.username || "admin";
}

export function InboxView() {
  const { t } = useI18n();
  const [category, setCategory] = useState<Category>("all");
  const [quickFilter, setQuickFilter] = useState<"all" | "pinned">("all");
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [catalogCollapsed, setCatalogCollapsed] = useState(false);

  const [buckets, setBuckets] = useState<Record<ChannelId, EnrichedItem[]> | null>(null);
  const [, setCeoNote] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [pins, setPins] = useState<Record<string, boolean>>(() => loadJsonMap("archon:inbox-pins") as Record<string, boolean>);
  const [colors, setColors] = useState<Record<string, string>>(() => loadJsonMap("archon:inbox-colors") as Record<string, string>);
  const [trusted, setTrusted] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("archon:inbox-trusted-senders") || "[]") as unknown;
      return Array.isArray(v) ? v.map(String) : [];
    } catch {
      return [];
    }
  });

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [detailText, setDetailText] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [bodyMode, setBodyMode] = useState<"text" | "html">("text");
  const [modalItem, setModalItem] = useState<EnrichedItem | null>(null);
  const [modalMode, setModalMode] = useState<"formatted" | "raw">("formatted");

  // E-Mail-Entwürfe (Freigabe-Queue)
  const [drafts, setDrafts] = useState<Rec[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftFilter, setDraftFilter] = useState("all");
  const [reviewDraft, setReviewDraft] = useState<Rec | null>(null);
  const [dRecipient, setDRecipient] = useState("");
  const [dSubject, setDSubject] = useState("");
  const [dBody, setDSender] = useState("");
  const [dBodyText, setDBodyText] = useState("");
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenPrompt, setRegenPrompt] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem("archon:inbox-pins", JSON.stringify(pins));
    } catch {
      /* ignore */
    }
  }, [pins]);
  useEffect(() => {
    try {
      localStorage.setItem("archon:inbox-colors", JSON.stringify(colors));
    } catch {
      /* ignore */
    }
  }, [colors]);
  useEffect(() => {
    try {
      localStorage.setItem("archon:inbox-trusted-senders", JSON.stringify(trusted));
    } catch {
      /* ignore */
    }
  }, [trusted]);

  const loadItems = useCallback(async () => {
    try {
      const data = await apiFetch<InboxItemsResponse>("/api/views/inbox/items");
      const raw: Record<ChannelId, InboxItem[]> = {
        webhook: data.webhooks ?? data.webhook ?? [],
        internal: data.internal ?? data.intern ?? [],
        email: data.emails ?? data.email ?? [],
        messenger: data.telegram ?? data.messenger ?? [],
      };
      let ceoItems: EnrichedItem[] = [];
      let note: string | null = null;
      if (!raw.internal.length) {
        try {
          const ceo = await apiFetch<{ messages?: CeoInboxMessage[] }>("/api/ceo-inbox/messages?limit=50");
          const msgs = Array.isArray(ceo.messages) ? ceo.messages : [];
          ceoItems = msgs.map((m, i) => {
            const payload = m.payload ?? {};
            const title =
              (typeof payload.title === "string" && payload.title) ||
              (typeof payload.category === "string" && payload.category) ||
              "CEO-Meldung";
            const preview =
              (typeof payload.text === "string" && payload.text) ||
              (typeof payload.title === "string" && payload.title) ||
              "";
            return {
              id: m.id || `ceo-${i}`,
              key: `ceo-${m.id ?? i}`,
              channel: "internal" as ChannelId,
              ceo: m,
              title,
              sender: m.zustaendig || m.source || "CEO-Inbox",
              timestamp: m.received_at,
              preview,
              content: preview,
              badge: `CEO ${m.priority || ""}`.trim(),
            };
          });
          note = t(
            "view.inbox.ceo_note",
            "Intern (/api/views/inbox/items) ist leer. Angezeigt werden {count} echte CEO-Inbox-Meldungen (/api/ceo-inbox/messages).",
            { count: ceoItems.length },
          );
        } catch {
          note = t("view.inbox.ceo_note_loading", "Intern ist leer — prüfe CEO-Inbox (/api/ceo-inbox/messages) …");
        }
      }
      const enriched: Record<ChannelId, EnrichedItem[]> = {
        webhook: raw.webhook.map((it, i) => ({ ...it, key: itemKey("webhook", it, i), channel: "webhook" as ChannelId })),
        internal: raw.internal.length
          ? raw.internal.map((it, i) => ({ ...it, key: itemKey("internal", it, i), channel: "internal" as ChannelId }))
          : ceoItems,
        email: raw.email.map((it, i) => ({ ...it, key: itemKey("email", it, i), channel: "email" as ChannelId })),
        messenger: raw.messenger.map((it, i) => ({ ...it, key: itemKey("messenger", it, i), channel: "messenger" as ChannelId })),
      };
      setBuckets(enriched);
      setCeoNote(note);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, [t]);

  useEffect(() => {
    void loadItems();
    const iv = window.setInterval(() => void loadItems(), 30000);
    return () => window.clearInterval(iv);
  }, [loadItems]);

  const loadDrafts = useCallback(async () => {
    setDraftsLoading(true);
    try {
      const data = await apiFetch<Rec>("/api/operations/email-drafts");
      setDrafts(Array.isArray(data.drafts) ? (data.drafts as Rec[]) : []);
    } catch {
      /* Queue bleibt leer — Fehler beim Öffnen der Review-Aktion sichtbar */
    } finally {
      setDraftsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  const syncEmails = async () => {
    setSyncBusy(true);
    setActionError(null);
    try {
      const r = await fetch("/api/v1/inbox/emails/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok || (typeof d.status === "string" && d.status !== "success" && d.status !== "ok")) {
        throw new Error(typeof d.message === "string" ? d.message : `HTTP ${r.status}`);
      }
      setNotice(typeof d.message === "string" && d.message ? d.message : t("view.inbox.sync_done", "Synchronisation abgeschlossen"));
      void loadItems();
      void loadDrafts();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncBusy(false);
    }
  };

  const allItems = useMemo(() => {
    if (!buckets) return [] as EnrichedItem[];
    return [...buckets.webhook, ...buckets.internal, ...buckets.email, ...buckets.messenger];
  }, [buckets]);

  const itemColor = (item: EnrichedItem): string => colors[item.key] || item.badge_color || "";

  const matchesQuery = (item: EnrichedItem): boolean => {
    if (quickFilter === "pinned" && !pins[item.key]) return false;
    if (colorFilter && itemColor(item) !== colorFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${itemTitle(item)} ${itemSender(item)} ${item.preview || item.content || ""} ${item.badge || ""}`.toLowerCase().includes(q);
  };

  const rowsFor = (channel: ChannelId): EnrichedItem[] =>
    (buckets?.[channel] ?? []).filter(matchesQuery);

  const pinnedItems = useMemo(() => allItems.filter((i) => pins[i.key]), [allItems, pins]);
  const totalCount = allItems.length;
  const pendingDrafts = useMemo(() => drafts.filter((d) => sStr(d, "status") === "pending"), [drafts]);

  const openItem = async (item: EnrichedItem, inModal: boolean) => {
    if (inModal) {
      setModalItem(item);
      setModalMode("formatted");
    } else {
      setSelectedKey(item.key);
    }
    setDetailLoading(true);
    setBodyMode(item.html ? "html" : "text");
    let text = item.content || item.preview || "";
    if (!text && item.path && item.path.startsWith("/")) {
      try {
        const file = await apiFetch<Rec>(`/api/views/inbox/file?path=${encodeURIComponent(item.path)}`);
        text = typeof file.content === "string" ? file.content : "";
      } catch {
        /* ehrlicher Leerzustand unten */
      }
    }
    setDetailText(text);
    setDetailLoading(false);
  };

  const selectedItem = useMemo(() => allItems.find((i) => i.key === selectedKey) ?? null, [allItems, selectedKey]);

  const togglePin = (key: string) => setPins((prev) => ({ ...prev, [key]: !prev[key] }));
  const setItemColor = (key: string, color: string) =>
    setColors((prev) => (color ? { ...prev, [key]: color } : { ...prev, [key]: "" }));

  const toggleTrust = (sender: string) => {
    if (!sender) return;
    setTrusted((prev) => (prev.includes(sender) ? prev.filter((s) => s !== sender) : [...prev, sender]));
  };

  const copyDetail = async () => {
    const txt = detailText || (selectedItem ? selectedItem.content || selectedItem.preview || "" : "");
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setNotice(t("view.inbox.copied", "Nachrichtentext kopiert"));
    } catch {
      setActionError(t("view.inbox.copy_failed", "Kopieren nicht möglich (Zwischenablage blockiert)."));
    }
  };

  const analyzeItem = (item: EnrichedItem) => {
    const body = item.content || item.preview || detailText;
    const text = [
      `${itemTitle(item)}`,
      `${t("view.inbox.from_label", "Von:")} ${itemSender(item)}`,
      `${t("view.inbox.date_label", "Datum:")} ${itemMeta(item)}`,
      item.path ? `${t("view.inbox.source_label", "Quelle:")} ${item.path}` : "",
      "",
      body,
    ]
      .filter(Boolean)
      .join("\n");
    if (!body.trim()) {
      setActionError(t("view.inbox.analyze_empty", "Kein Nachrichteninhalt vorhanden."));
      return;
    }
    try {
      sessionStorage.setItem("archon:inbox-analyze-pending", text);
    } catch {
      /* Event deckt den Live-Fall ab */
    }
    window.dispatchEvent(new CustomEvent("archon:inbox-to-chat", { detail: { content: text } }));
    navigate("/app/operations");
    setNotice(t("view.inbox.analyze_handed_over", "Nachricht an Master-Chat übergeben"));
  };

  const convertToTask = (item: EnrichedItem) => {
    const title = itemTitle(item) || t("view.inbox.task_fallback_title", "Aufgabe aus Eingang");
    const body = item.content || item.preview || detailText || "";
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openOpsNewTaskModal", args: [title, body] } }));
  };

  const openReview = (d: Rec) => {
    setReviewDraft(d);
    setDRecipient(sStr(d, "recipient"));
    setDSubject(sStr(d, "subject"));
    setDSender(sStr(d, "sender"));
    setDBodyText(sStr(d, "body_text") || sStr(d, "body"));
    setRegenOpen(false);
    setRejectOpen(false);
    setSnoozeOpen(false);
    setRegenPrompt("");
    setRejectReason("");
  };

  const draftAction = async (suffix: string, body: Rec, method: "POST" | "PUT" = "POST"): Promise<boolean> => {
    if (!reviewDraft) return false;
    const id = sStr(reviewDraft, "draft_id") || sStr(reviewDraft, "id");
    if (!id) {
      setActionError(t("view.inbox.draft_no_id", "Kein E-Mail-Entwurf ausgewählt."));
      return false;
    }
    setDraftBusy(true);
    setActionError(null);
    try {
      const r = await fetch(`/api/operations/email-drafts/${encodeURIComponent(id)}${suffix}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok || (typeof d.status === "string" && !["approved", "updated", "snoozed", "regenerate_requested", "rejected", "success"].includes(d.status))) {
        throw new Error(typeof d.message === "string" ? d.message : typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      }
      setNotice(`${t("view.inbox.draft_prefix", "Entwurf:")} ${typeof d.status === "string" ? d.status : "OK"}`);
      setReviewDraft(null);
      void loadDrafts();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setDraftBusy(false);
    }
  };

  const filteredDrafts = useMemo(() => {
    if (draftFilter === "all") return drafts;
    return drafts.filter((d) => sStr(d, "status") === draftFilter);
  }, [drafts, draftFilter]);

  const tiles: Array<{ id: Category; icon: string; label: string; title: string }> = [
    { id: "all", icon: "/static/img/cadre_icons/overview.png", label: t("view.inbox.tab_overview", "Übersicht"), title: t("view.inbox.tab_overview_title", "Übersicht aller 4 Kanäle") },
    { id: "webhook", icon: "/static/img/cadre_icons/inbox_webhooks.png", label: t("view.inbox.tab_webhooks", "Webhooks"), title: t("view.inbox.tab_webhooks_title", "Webhooks & APIs") },
    { id: "internal", icon: "/static/img/cadre_icons/inbox_intern.png", label: t("view.inbox.tab_intern", "Intern"), title: t("view.inbox.tab_intern_title", "Interne Aufgaben & Freigaben") },
    { id: "email", icon: "/static/img/cadre_icons/inbox_email.png", label: t("view.inbox.tab_email", "E-Mail"), title: t("view.inbox.tab_email_title", "E-Mail Postfach") },
    { id: "messenger", icon: "/static/img/cadre_icons/inbox_messenger.png", label: t("view.inbox.tab_messenger", "Messenger"), title: t("view.inbox.tab_messenger_title", "Messenger Stream (Telegram & Bots)") },
    { id: "approvals", icon: "/static/img/cadre_icons/approvals.png?v=2026112045", label: t("view.inbox.tab_approvals", "Freigaben"), title: t("view.inbox.tab_approvals_title", "Freigabe-Queue (KI-E-Mail-Entwürfe mit GoBD-Prüfpfad)") },
  ];

  // DS-2a: Kanal-Kacheln als zentrale Tabs (variant="tiles") im PageHeader.
  const tileItems = useMemo<TabItem<Category>[]>(
    () =>
      tiles.map((tile) => ({
        id: tile.id,
        label: tile.label,
        title: tile.title,
        icon: <LineIcon src={tile.icon} alt="" className="h-10 w-10 object-contain" />,
        badge: tile.id === "approvals" && pendingDrafts.length > 0 ? pendingDrafts.length : undefined,
      })),
    // tiles wird pro Render neu gebaut (t-abhängig) — bewusst nur pendingDrafts als Trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pendingDrafts.length],
  );

  const rowCard = (item: EnrichedItem) => {
    const color = itemColor(item);
    const pinned = pins[item.key] === true;
    return (
      <div
        key={item.key}
        data-item-id={item.key}
        onClick={() => void openItem(item, category === "all")}
        className={`group relative cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-[var(--foreground)] transition select-none hover:bg-[var(--secondary)]/50 ${
          selectedKey === item.key ? "ring-1 ring-sky-500" : ""
        }`}
        style={color ? { borderLeft: `4px solid ${color}` } : undefined}
      >
        <div className="mb-1 flex items-start justify-between gap-1.5">
          <span className="inline-flex max-w-[9rem] items-center truncate rounded border border-[var(--border)] bg-[var(--secondary)] px-1.5 py-0.5 font-mono font-sans! text-xs font-bold tracking-wider uppercase">
            {item.badge || item.channel.toUpperCase()}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {pinned && <span aria-label="pinned">📌</span>}
            <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{itemMeta(item)}</span>
          </span>
        </div>
        <h4 className="mb-1 line-clamp-1 font-mono font-sans! text-xs font-bold group-hover:text-black dark:group-hover:text-white">{itemTitle(item)}</h4>
        <div className="mb-1 flex items-center gap-1 truncate font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
          <span className="truncate">{itemSender(item)}</span>
        </div>
        {(item.preview || item.content) && (
          <p className="line-clamp-2 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 p-1.5 font-mono font-sans! text-xs leading-relaxed">
            {item.preview || item.content}
          </p>
        )}
      </div>
    );
  };

  const detailFor = (item: EnrichedItem) => ({ text: item.key === selectedKey || modalItem?.key === item.key ? detailText : item.content || item.preview || "", html: item.html || "" });

  const renderDetailPanel = (item: EnrichedItem, inModal: boolean) => {
    const body = detailFor(item);
    const sender = itemSender(item);
    const isTrusted = trusted.includes(sender);
    const pinned = pins[item.key] === true;
    const color = itemColor(item);
    return (
      <div className="flex h-full flex-col">
        <div className="mb-3 shrink-0 space-y-2 border-b border-[var(--border)] pb-3">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="rounded border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold uppercase">
                  {item.badge || item.channel.toUpperCase()}
                </span>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{itemMeta(item)}</span>
                <span className="ml-2 flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2 py-0.5" aria-label={t("view.inbox.color_picker_label", "Farbmarker")}>
                  {COLOR_DOTS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      title={d.title}
                      aria-label={d.title}
                      onClick={() => setItemColor(item.key, d.id === color ? "" : d.id)}
                      className={`h-3.5 w-3.5 cursor-pointer rounded-full border-2 transition hover:scale-110 ${d.cls} ${color === d.id ? "ring-2 ring-[var(--foreground)]/40" : ""}`}
                    />
                  ))}
                </span>
              </div>
              <h2 className="font-mono font-sans! text-base font-bold break-words">{itemTitle(item)}</h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => togglePin(item.key)}
                title={t("view.inbox.pin_title", "An Schwarzes Brett heften")}
                aria-label={t("view.inbox.pin_title", "An Schwarzes Brett heften")}
                className="flex cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-xs transition hover:bg-[var(--secondary)]"
              >
                <span className="text-sm">{pinned ? "📌" : "📍"}</span>
              </button>
              <button
                type="button"
                onClick={() => convertToTask(item)}
                title={t("view.inbox.delegate_title", "Als Aufgabe an Agenten delegieren")}
                className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 font-mono font-sans! text-xs font-medium transition hover:bg-[var(--secondary)]"
              >
                <span className="text-[#d42a2b]">+</span>
                <span className="hidden sm:inline">{t("view.inbox.create_task", "Task erstellen")}</span>
              </button>
              {!inModal && (
                <button
                  type="button"
                  onClick={() => void copyDetail()}
                  title={t("view.inbox.copy_title", "Text in Zwischenablage kopieren")}
                  aria-label={t("view.inbox.copy_title", "Text in Zwischenablage kopieren")}
                  className="flex cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 text-xs transition hover:bg-[var(--secondary)]"
                >
                  ⧉
                </button>
              )}
              <button
                type="button"
                onClick={() => analyzeItem(item)}
                title={t("view.inbox.analyze_console", "In Master Console analysieren")}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--ds-text-primary)] px-3 py-1.5 font-mono font-sans! text-xs font-bold text-white shadow-xs transition hover:bg-[var(--ds-text-primary)] dark:hover:bg-[var(--ds-bg-subtle)]"
              >
                <span>✨</span>
                <span className="hidden sm:inline">{inModal ? t("view.inbox.analyze_console_long", "In Master Console analysieren") : t("view.inbox.open_console", "In Konsole")}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/40 p-2.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
            <div className="flex items-center gap-1.5">
              <strong className="text-[var(--foreground)]">{t("view.inbox.from_label", "Von:")}</strong>
              <span>{sender}</span>
              <button
                type="button"
                onClick={() => toggleTrust(sender)}
                title={t("view.inbox.trust_title", "Klicken, um diesen Absender als vertrauenswürdig [T] einzustufen (Dual-LLM Quarantäne Bypass)")}
                className={`flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono font-sans! text-xs font-bold shadow-2xs transition ${
                  isTrusted ? "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]" : "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] hover:border-[var(--ds-border)]"
                }`}
              >
                <span className="font-bold">T</span>
                <span className="text-xs uppercase">{isTrusted ? t("view.inbox.trusted_label", "Vertraut") : t("view.inbox.quarantine_badge", "Quarantäne")}</span>
              </button>
            </div>
            {item.path && (
              <div className="max-w-sm truncate">
                <strong className="text-[var(--foreground)]">{t("view.inbox.source_label", "Quelle:")}</strong> <span className="truncate">{item.path}</span>
              </div>
            )}
            {item.ceo && (
              <div>
                <strong className="text-[var(--foreground)]">CEO:</strong> {sStr(item.ceo as unknown as Rec, "priority")} · {sStr(item.ceo as unknown as Rec, "status")}
              </div>
            )}
          </div>
        </div>
        {body.html && (
          <div className="mb-2 flex shrink-0 items-center justify-end">
            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--secondary)] p-0.5 font-mono font-sans! text-xs">
              <button
                type="button"
                onClick={() => setBodyMode("html")}
                className={`cursor-pointer rounded px-2.5 py-0.5 ${bodyMode === "html" ? "bg-[var(--card)] font-bold text-[var(--ds-text-secondary)] shadow-2xs dark:text-[var(--ds-text-secondary)]" : "text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
              >
                HTML
              </button>
              <button
                type="button"
                onClick={() => setBodyMode("text")}
                className={`cursor-pointer rounded px-2.5 py-0.5 ${bodyMode === "text" ? "bg-[var(--card)] font-bold text-[var(--ds-text-secondary)] shadow-2xs dark:text-[var(--ds-text-secondary)]" : "text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
              >
                Text
              </button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
          {detailLoading && selectedKey === item.key ? (
            <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.detail_loading", "Lade Inhalt…")}</p>
          ) : bodyMode === "html" && body.html ? (
            <iframe title={t("view.inbox.detail_html_title", "HTML-Ansicht")} sandbox="" srcDoc={body.html} className="min-h-[400px] w-full rounded border-none bg-[var(--ds-bg-surface)] text-black" />
          ) : (
            <pre className="m-0 font-mono font-sans! text-xs leading-relaxed whitespace-pre-wrap text-[var(--foreground)] select-text">{body.text || t("view.inbox.detail_no_content", "Kein Inhalt verfügbar.")}</pre>
          )}
        </div>
      </div>
    );
  };

  const singleChannel = category !== "all" && category !== "approvals" ? (category as ChannelId) : null;

  return (
    <PageShell
      id="view-inbox"
      noScroll
      padded={false}
      className="bg-[var(--ds-bg-page)] text-[var(--ds-text-primary)]"
      header={
        <PageHeader
          title={menuTitle("/eingang")}
          subtitle={t("view.inbox.subtitle", "Operative Triage: Webhooks, Interne Aufgaben, E-Mail & Messenger")}
          onHelp={() => openContextHelp("inbox")}
          helpTitle={t("view.inbox.title_help", "Hilfe zum Posteingang & Triage")}
          badge={
            <span className="shrink-0 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              {t("view.inbox.total_items", "{count} Items", { count: totalCount })}
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => void syncEmails()}
              disabled={syncBusy}
              title={t("view.inbox.sync_title", "Streams & Postfächer synchronisieren")}
              aria-label="Sync"
              className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1.5 py-1 hover:opacity-80 disabled:opacity-50"
            >
              <LineIcon src="/static/img/sync_icon.png" alt="Sync" className="h-10 w-10 object-contain" />
              <span className="text-xs font-bold tracking-wider text-[var(--ds-text-secondary)] uppercase">SYNC</span>
            </button>
          }
          tabs={
            <Tabs
              variant="tiles"
              id="inbox-filter"
              items={tileItems}
              value={category}
              onChange={setCategory}
              aria-label={t("view.inbox.title", "Posteingang & Übersicht")}
              className="pb-2.5"
            />
          }
        />
      }
    >

      <div className="flex h-11 max-h-[44px] min-h-[44px] w-full shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)]/90 px-4 font-mono font-sans! text-xs shadow-2xs">
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto py-1 sm:gap-3">
          <div className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/60 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setQuickFilter("all")}
              className={`cursor-pointer rounded px-2.5 py-1 transition ${quickFilter === "all" ? "bg-[var(--card)] font-bold text-[var(--ds-danger)] shadow-2xs dark:text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
            >
              {t("view.inbox.quick_filter_all", "Alle")}
            </button>
            <button
              type="button"
              title={t("view.inbox.quick_pinned_title", "Nur angepinnte / markierte Nachrichten")}
              onClick={() => setQuickFilter("pinned")}
              className={`flex cursor-pointer items-center gap-1 rounded px-2.5 py-1 transition ${quickFilter === "pinned" ? "bg-[var(--card)] font-bold text-[var(--ds-danger)] shadow-2xs dark:text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
            >
              <span>📌</span> <span>{t("view.inbox.quick_filter_pinned", "Schwarzes Brett")}</span>
              <span className="ml-0.5 rounded-full bg-[var(--ds-bg-subtle)] px-1 text-xs font-bold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">{pinnedItems.length}</span>
            </button>
          </div>
          <div className="h-4 w-px shrink-0 bg-[var(--border)]" />
          <div className="flex shrink-0 items-center gap-1.5" title={t("view.inbox.marker_title", "Nach Farbmarkierung filtern")}>
            <span className="hidden text-xs tracking-wider text-[var(--ds-text-muted)] uppercase md:inline">{t("view.inbox.marker_label", "Marker:")}</span>
            {COLOR_DOTS.map((d) => (
              <button
                key={d.id}
                type="button"
                title={d.title}
                aria-label={d.title}
                onClick={() => setColorFilter((prev) => (prev === d.id ? null : d.id))}
                className={`relative h-5 w-5 cursor-pointer rounded-full border-2 bg-transparent shadow-xs transition-all hover:scale-110 ${d.cls} ${colorFilter === d.id ? "ring-2 ring-[var(--foreground)]/40" : ""}`}
              />
            ))}
            <select
              aria-label={t("view.inbox.marker_title", "Nach Farbmarkierung filtern")}
              className="ml-1 h-6 cursor-pointer rounded-md border border-[var(--border)] bg-[var(--background)] px-1 font-mono font-sans! text-xs focus:border-zinc-500 focus:outline-none"
              value={colorFilter ?? ""}
              onChange={(e) => setColorFilter(e.target.value || null)}
            >
              <option value="">{t("view.inbox.marker_all", "Marker: alle")}</option>
              <option value="red">Rot</option>
              <option value="orange">Orange</option>
              <option value="yellow">Gelb</option>
              <option value="green">Grün</option>
              <option value="blue">Blau</option>
            </select>
            {colorFilter && (
              <button
                type="button"
                onClick={() => setColorFilter(null)}
                title={t("view.inbox.reset_filter_title", "Farbfilter aufheben")}
                className="ml-1 cursor-pointer rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 text-xs text-[var(--ds-text-muted)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                ✕ {t("view.inbox.reset_filter", "Reset")}
              </button>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="relative h-7 w-44 sm:w-56 lg:w-64">
            <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--ds-text-muted)]">🔍</span>
            <input
              type="text"
              id="inbox-search-input"
              value={query}
              placeholder={t("view.inbox.ph_filter", "Nachrichten filtern...")}
              aria-label={t("view.inbox.ph_filter", "Nachrichten filtern...")}
              className="h-7 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] pr-6 pl-8 font-mono font-sans! text-xs shadow-2xs focus:border-zinc-500 focus:outline-none"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                title={t("view.inbox.search_clear_title", "Suche zurücksetzen")}
                aria-label={t("view.inbox.search_clear_title", "Suche zurücksetzen")}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-xs font-bold text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => void syncEmails()}
            disabled={syncBusy}
            title={t("view.inbox.sync_title", "Streams & Postfächer synchronisieren")}
            className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 font-mono font-sans! text-xs font-medium shadow-2xs transition hover:bg-[var(--secondary)] disabled:opacity-50"
          >
            <span className={syncBusy ? "animate-spin" : ""}>⟳</span>
            <span className="hidden text-xs sm:inline">{t("view.inbox.sync", "Sync")}</span>
          </button>
        </div>
      </div>

      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {actionError && <Banner tone="danger" title={actionError} onDismiss={() => setActionError(null)} />}
      {loadError && (
        <Banner
          tone="danger"
          title={`${t("view.inbox.load_failed", "Posteingang nicht geladen")}: ${loadError}`}
          onDismiss={() => setLoadError(null)}
        />
      )}

      <div className="flex min-h-0 w-full flex-1 gap-2 overflow-hidden p-2 light:bg-white">
        {!catalogCollapsed ? (
          <div className="flex h-full w-[260px] min-w-[260px] max-w-[260px] shrink-0 flex-col gap-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 shadow-[var(--ds-shadow-float)]">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-1.5">
              <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-xs">✉️</span>
                  <h4 className="truncate font-mono font-sans! text-xs font-bold tracking-wider uppercase">{t("view.inbox.drafts_title", "E-Mail Freigaben")}</h4>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 font-mono font-sans! text-xs font-bold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                    {pendingDrafts.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadDrafts()}
                    title={t("view.inbox.reload_drafts_title", "Entwürfe neu laden")}
                    aria-label={t("view.inbox.reload_drafts_title", "Entwürfe neu laden")}
                    className="cursor-pointer rounded p-1 transition hover:bg-[var(--secondary)]"
                  >
                    ⟳
                  </button>
                </div>
              </div>
              <div className="my-1.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 text-xs">
                {draftsLoading ? (
                  <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.drafts_loading", "Lade Entwürfe…")}</p>
                ) : pendingDrafts.length === 0 ? (
                  <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.drafts_none", "Keine ausstehenden Entwürfe.")}</p>
                ) : (
                  pendingDrafts.slice(0, 12).map((d) => (
                    <button
                      key={sStr(d, "draft_id") || sStr(d, "id")}
                      type="button"
                      onClick={() => openReview(d)}
                      className="block w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 p-2 text-left transition hover:bg-[var(--secondary)]/60"
                    >
                      <span className="block truncate font-mono font-sans! text-xs font-bold">{sStr(d, "subject") || "—"}</span>
                      <span className="block truncate text-xs text-[var(--ds-text-muted)]">
                        {sStr(d, "recipient")} · {sStr(d, "created_at").slice(0, 16).replace("T", " ")}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-[var(--border)] pt-1.5">
              <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="text-xs">📌</span>
                  <h4 className="truncate font-mono font-sans! text-xs font-bold tracking-wider uppercase">{t("view.inbox.pinned_title", "Angepinnt")}</h4>
                </div>
                <div className="flex items-center gap-1">
                  <span className="rounded-full border border-[var(--border)] bg-[var(--secondary)] px-1.5 font-mono font-sans! text-xs font-bold">{pinnedItems.length}</span>
                  <button
                    type="button"
                    onClick={() => setCatalogCollapsed(true)}
                    title={t("view.inbox.collapse_title", "Spalte minimieren")}
                    aria-label={t("view.inbox.collapse_title", "Spalte minimieren")}
                    className="h-5 w-5 cursor-pointer rounded border border-[var(--border)] font-mono font-sans! text-xs font-bold transition hover:bg-[var(--secondary)]"
                  >
                    ◀
                  </button>
                </div>
              </div>
              <div className="my-1.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 text-xs">
                {pinnedItems.length === 0 ? (
                  <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.pinned_none", "Noch nichts angepinnt.")}</p>
                ) : (
                  pinnedItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setCategory(item.channel);
                        void openItem(item, false);
                      }}
                      className="block w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 p-2 text-left transition hover:bg-[var(--secondary)]/60"
                    >
                      <span className="block truncate font-mono font-sans! text-xs font-bold">{itemTitle(item)}</span>
                      <span className="block truncate text-xs text-[var(--ds-text-muted)]">
                        {item.channel.toUpperCase()} · {itemSender(item)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex w-10 shrink-0 flex-col items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-xs">
            <button
              type="button"
              onClick={() => setCatalogCollapsed(false)}
              title={t("view.inbox.expand_title", "Spalte ausklappen")}
              aria-label={t("view.inbox.expand_title", "Spalte ausklappen")}
              className="w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] py-1.5 font-mono font-sans! text-xs font-bold shadow-2xs transition hover:bg-[var(--secondary)]"
            >
              ▶
            </button>
            <button
              type="button"
              onClick={() => void syncEmails()}
              disabled={syncBusy}
              title={t("view.inbox.sync_short_title", "Sync")}
              aria-label={t("view.inbox.sync_short_title", "Sync")}
              className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-2xs transition hover:bg-[var(--secondary)] disabled:opacity-50"
            >
              ⟳
            </button>
          </div>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {category === "approvals" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
              <div className="flex shrink-0 flex-col justify-between gap-2 border-b border-[var(--border)] pb-3 sm:flex-row sm:items-center -mt-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]">
                    🛡️
                  </div>
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-center gap-2 font-mono font-sans! text-xs font-bold tracking-wider uppercase sm:text-sm">
                      <span>{t("view.inbox.approvals_title", "E-Mail Freigabe-Queue")}</span>
                      <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                        {t("view.inbox.hitl_badge", "HITL-Gate aktiv")}
                      </span>
                    </h3>
                    <p className="truncate font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      {t("view.inbox.approvals_desc", "Menschliche Freigabe für KI-generierte E-Mails · GoBD-konforme SHA-256 Hash-Kette")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--secondary)] p-0.5 font-mono font-sans! text-xs">
                    {(
                      [
                        ["all", t("view.inbox.filter_all", "Alle")],
                        ["pending", t("view.inbox.filter_pending", "Ausstehend")],
                        ["approved", t("view.inbox.filter_approved", "Freigegeben")],
                        ["snoozed", t("view.inbox.filter_snoozed", "Zurückgestellt")],
                        ["rejected", t("view.inbox.filter_discarded", "Verworfen")],
                      ] as Array<[string, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setDraftFilter(id)}
                        className={`cursor-pointer rounded px-2.5 py-1 transition ${
                          draftFilter === id ? "bg-[var(--card)] font-bold shadow-2xs" : "font-medium text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDrafts()}
                    title={t("view.inbox.reload_drafts_title", "Entwürfe neu laden")}
                    aria-label={t("view.inbox.reload_drafts_title", "Entwürfe neu laden")}
                    className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-2xs transition hover:bg-[var(--secondary)]"
                  >
                    ⟳
                  </button>
                </div>
              </div>
              <div id="inbox-approvals-table" className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                {draftsLoading ? (
                  <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.drafts_loading", "Lade Entwürfe…")}</p>
                ) : filteredDrafts.length === 0 ? (
                  <p className="py-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.drafts_empty", "Keine Entwürfe in dieser Auswahl.")}</p>
                ) : (
                  filteredDrafts.map((d) => {
                    const status = sStr(d, "status");
                    return (
                      <button
                        key={sStr(d, "draft_id") || sStr(d, "id")}
                        type="button"
                        onClick={() => openReview(d)}
                        className="block w-full cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3 text-left transition hover:bg-[var(--secondary)]/60"
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block truncate font-mono font-sans! text-xs font-bold">{sStr(d, "subject") || "—"}</span>
                            <span className="block truncate text-xs text-[var(--ds-text-muted)]">
                              {t("view.inbox.draft_to", "An:")} {sStr(d, "recipient")} · {sStr(d, "agent_name") || sStr(d, "agent_id")} · {sStr(d, "created_at").slice(0, 16).replace("T", " ")}
                            </span>
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono font-sans! text-xs font-bold ${
                              status === "pending"
                                ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]"
                                : status === "approved"
                                  ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]"
                                  : status === "snoozed"
                                    ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]"
                                    : "bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)]"
                            }`}
                          >
                            {status}
                          </span>
                        </span>
                        <span className="mt-1 line-clamp-2 block font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{sStr(d, "body_text") || sStr(d, "body")}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : category === "all" ? (
            <div className="grid h-full min-h-0 w-full grid-cols-4 gap-2.5 overflow-hidden">
              {CHANNELS.map((ch) => {
                const rows = rowsFor(ch.id);
                return (
                  <div key={ch.id} className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-[var(--ds-shadow-float)]">
                    <div className="mb-2 flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <LineIcon src={ch.icon} alt="" className="h-5 w-5 shrink-0 object-contain" />
                        <h3 className="truncate font-mono font-sans! text-xs font-bold tracking-wider uppercase">{ch.label}</h3>
                      </div>
                      <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold">
                        {(buckets?.[ch.id] ?? []).length}
                      </span>
                    </div>
                    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                      {rows.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 p-6 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                          {query || quickFilter !== "all" || colorFilter ? t("view.inbox.no_matches", "Keine Treffer für die aktuellen Filter.") : ch.empty}
                        </div>
                      ) : (
                        rows.map(rowCard)
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex h-full min-h-0 w-full gap-2.5 overflow-hidden">
              <div className="flex h-full w-[340px] max-w-[340px] min-w-[340px] shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs -mt-2">
                <div className="mb-2 flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <LineIcon src={CHANNELS.find((c) => c.id === singleChannel)?.icon ?? ""} alt="" className="h-5 w-5 shrink-0 object-contain" />
                    <h3 className="truncate font-mono font-sans! text-xs font-bold tracking-wider uppercase">
                      {CHANNELS.find((c) => c.id === singleChannel)?.label}
                    </h3>
                  </div>
                  <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold">
                    {singleChannel ? rowsFor(singleChannel).length : 0}
                  </span>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {singleChannel && rowsFor(singleChannel).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 p-6 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      {t("view.inbox.no_matches", "Keine Treffer für die aktuellen Filter.")}
                    </div>
                  ) : (
                    singleChannel && rowsFor(singleChannel).map(rowCard)
                  )}
                </div>
              </div>
              <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                {selectedItem ? (
                  renderDetailPanel(selectedItem, false)
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                    <p className="mb-3 text-5xl opacity-50">📥</p>
                    <p className="mb-1 text-sm font-bold text-[var(--foreground)]">{t("view.inbox.no_selection", "Kein Eintrag ausgewählt")}</p>
                    <p className="max-w-sm text-xs">{t("view.inbox.no_selection_hint", "Wähle eine Nachricht aus der Liste links, um den vollständigen Inhalt, JSON-Payloads oder E-Mails einzusehen.")}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Detail-Modal (Übersicht-Klick) */}
      {modalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" role="dialog" aria-modal="true" aria-labelledby="inbox-modal-title">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)] px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 font-mono font-sans! text-xs font-bold uppercase">
                  {modalItem.badge || modalItem.channel.toUpperCase()}
                </span>
                <h3 id="inbox-modal-title" className="truncate font-mono font-sans! text-xs font-bold uppercase">
                  {itemTitle(modalItem)}
                </h3>
              </div>
              <button type="button" onClick={() => setModalItem(null)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer rounded-lg p-1 text-[var(--ds-text-muted)] transition hover:bg-[var(--card)] hover:text-[var(--foreground)]">
                ✕
              </button>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)]/40 px-5 py-2.5 font-mono font-sans! text-xs">
              <div className="max-w-md truncate text-xs text-[var(--ds-text-muted)]">
                {itemSender(modalItem)} · {itemMeta(modalItem)}
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2 py-0.5">
                  {COLOR_DOTS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      title={d.title}
                      aria-label={d.title}
                      onClick={() => setItemColor(modalItem.key, d.id === itemColor(modalItem) ? "" : d.id)}
                      className={`h-3.5 w-3.5 cursor-pointer rounded-full border-2 transition hover:scale-110 ${d.cls} ${itemColor(modalItem) === d.id ? "ring-2 ring-[var(--foreground)]/40" : ""}`}
                    />
                  ))}
                </span>
                <button type="button" onClick={() => togglePin(modalItem.key)} title={t("view.inbox.pin_title", "An Schwarzes Brett heften")} aria-label={t("view.inbox.pin_title", "An Schwarzes Brett heften")} className="cursor-pointer rounded border border-[var(--border)] bg-[var(--card)] p-1 text-xs">
                  📌
                </button>
                <div className="inline-flex shrink-0 rounded-lg border border-[var(--border)] bg-[var(--secondary)] p-0.5 font-mono font-sans! text-xs">
                  <button
                    type="button"
                    onClick={() => setModalMode("formatted")}
                    className={`cursor-pointer rounded px-2.5 py-1 transition ${modalMode === "formatted" ? "bg-[var(--card)] font-semibold shadow-2xs" : "font-medium text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
                  >
                    {t("view.inbox.view_formatted", "Formatierte Ansicht")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalMode("raw")}
                    className={`cursor-pointer rounded px-2.5 py-1 transition ${modalMode === "raw" ? "bg-[var(--card)] font-semibold shadow-2xs" : "font-medium text-[var(--ds-text-muted)] hover:text-[var(--foreground)]"}`}
                  >
                    {t("view.inbox.view_raw", "Rohdaten")}
                  </button>
                </div>
              </div>
            </div>
            <div className="min-h-[300px] flex-1 space-y-3 overflow-y-auto bg-[var(--card)] px-5 py-4 text-xs">
              {detailLoading ? (
                <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.inbox.detail_loading", "Lade Inhalt…")}</p>
              ) : modalMode === "formatted" ? (
                renderDetailPanel(modalItem, true)
              ) : (
                <pre className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--secondary)]/50 p-3.5 font-mono font-sans! text-xs leading-relaxed whitespace-pre-wrap select-text">
                  {JSON.stringify(modalItem.ceo ?? modalItem, null, 2)}
                </pre>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--secondary)]/50 px-5 py-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setModalItem(null)} className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-3.5 py-1.5 font-mono font-sans! text-xs font-medium transition hover:bg-[var(--secondary)]">
                  {t("view.inbox.close", "Schliessen")}
                </button>
                <button type="button" onClick={() => convertToTask(modalItem)} className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 font-mono font-sans! text-xs font-medium transition hover:bg-[var(--secondary)]">
                  <span className="text-[#d42a2b]">+</span>
                  <span>{t("view.inbox.create_task", "Task erstellen")}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => analyzeItem(modalItem)}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--ds-text-primary)] px-4 py-1.5 font-mono font-sans! text-xs font-bold text-white shadow-xs transition hover:bg-[var(--ds-text-primary)] dark:hover:bg-[var(--ds-bg-subtle)]"
              >
                <span>✨</span>
                <span>{t("view.inbox.analyze_console", "In Master Console analysieren")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* E-Mail-Entwurf prüfen & freigeben */}
      {reviewDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 archon-modal-layer archon-modal-shade sm:p-4" role="dialog" aria-modal="true" aria-labelledby="modal-email-draft-review-heading">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)] px-5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-500" />
                <span className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-warning)]">
                  {t("view.inbox.draft_badge", "DRAFT")}
                </span>
                <h3 id="modal-email-draft-review-heading" className="truncate font-mono font-sans! text-xs font-bold uppercase sm:text-sm">
                  {t("view.inbox.draft_title", "E-Mail Entwurf prüfen & freigeben")}
                </h3>
              </div>
              <button type="button" onClick={() => setReviewDraft(null)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer rounded-lg p-1 text-[var(--ds-text-muted)] transition hover:bg-[var(--card)] hover:text-[var(--foreground)]">
                ✕
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--secondary)]/40 px-5 py-2.5 font-mono font-sans! text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  <strong>{t("view.inbox.agent_label", "Agent:")}</strong> <span>{sStr(reviewDraft, "agent_name") || sStr(reviewDraft, "agent_id") || "—"}</span>
                </span>
                <span>
                  <strong>{t("view.inbox.created_label", "Erstellt:")}</strong> <span className="text-[var(--ds-text-muted)]">{sStr(reviewDraft, "created_at").slice(0, 19).replace("T", " ")}</span>
                </span>
                {sStr(reviewDraft, "source_task_id") && (
                  <span>
                    <strong>{t("view.inbox.task_label", "Task:")}</strong> <span className="text-[var(--ds-text-secondary)]">{sStr(reviewDraft, "source_task_id")}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[var(--ds-text-muted)]">{t("view.inbox.gobd_hash_label", "GoBD-Hash:")}</span>
                <code className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-success)] select-all dark:text-[var(--ds-success)]" title={t("view.inbox.hash_title", "Kryptografischer Hash-Prüfpfad")}>
                  {(sStr(reviewDraft, "hash") || sStr(reviewDraft, "gobd_hash") || sStr(reviewDraft, "content_hash") || "—").slice(0, 24)}
                </code>
              </div>
            </div>
            <div className="flex-1 space-y-3.5 overflow-y-auto bg-[var(--card)] px-5 py-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="modal-draft-recipient">
                    {t("view.inbox.field_recipient", "Empfänger (An:)")}
                  </label>
                  <input id="modal-draft-recipient" type="email" className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono font-sans! text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none" value={dRecipient} disabled={draftBusy} onChange={(e) => setDRecipient(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="modal-draft-sender">
                    {t("view.inbox.field_sender", "Absender")}
                  </label>
                  <input id="modal-draft-sender" type="text" readOnly className="w-full cursor-not-allowed rounded-lg border border-[var(--border)] bg-[var(--secondary)]/50 px-3 py-1.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]" value={dBody} />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="modal-draft-subject">
                  {t("view.inbox.field_subject", "Betreff")}
                </label>
                <input id="modal-draft-subject" type="text" className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono font-sans! text-xs font-semibold focus:ring-1 focus:ring-amber-500 focus:outline-none" value={dSubject} disabled={draftBusy} onChange={(e) => setDSubject(e.target.value)} />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]" htmlFor="modal-draft-body">
                    {t("view.inbox.field_body", "E-Mail Text (Direkt editierbar)")}
                  </label>
                  <span className="font-mono font-sans! text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]">✓ {t("view.inbox.edit_notice", "Manuelle Bearbeitung wird GoBD-protokolliert")}</span>
                </div>
                <textarea id="modal-draft-body" rows={10} className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 font-mono font-sans! text-xs leading-relaxed select-text focus:ring-1 focus:ring-amber-500 focus:outline-none" value={dBodyText} disabled={draftBusy} onChange={(e) => setDBodyText(e.target.value)} />
              </div>
              {regenOpen && (
                <div className="space-y-2 rounded-xl border border-[color-mix(in_srgb,var(--ds-accent)_35%,transparent)] bg-[var(--ds-accent)]/10 p-3">
                  <div className="flex items-center justify-between font-mono font-sans! text-xs font-bold text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">
                    <span>✨ {t("view.inbox.regen_label", "Instruktionen an Agenten zur Neu-Generierung")}</span>
                    <button type="button" onClick={() => setRegenOpen(false)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer text-xs hover:opacity-80">✕</button>
                  </div>
                  <p className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                    {t("view.inbox.regen_hint", "Beschreibe, was geändert oder ergänzt werden soll (z.B. \"Tonalität sachlicher fassen, Frist auf 14 Tage verkürzen\"):")}
                  </p>
                  <div className="flex gap-2">
                    <input type="text" id="modal-draft-regen-prompt" placeholder={t("view.inbox.ph_regen", "Feedback an den Agenten...")} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono font-sans! text-xs focus:outline-none" value={regenPrompt} disabled={draftBusy} onChange={(e) => setRegenPrompt(e.target.value)} />
                    <button
                      type="button"
                      disabled={draftBusy}
                      onClick={() => void draftAction("/regenerate", { feedback: regenPrompt.trim(), user_id: activeActor() })}
                      className="cursor-pointer rounded-lg bg-[var(--ds-text-primary)] px-3 py-1.5 font-mono font-sans! text-xs font-bold text-[var(--ds-bg-page)] shadow-xs transition hover:bg-[var(--ds-text-primary)] disabled:opacity-60"
                    >
                      {t("view.inbox.regenerate", "Neu generieren")}
                    </button>
                  </div>
                </div>
              )}
              {rejectOpen && (
                <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
                  <div className="flex items-center justify-between font-mono font-sans! text-xs font-bold text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
                    <span>⚠ {t("view.inbox.discard_section", "Entwurf verwerfen (Audit-Grund angeben)")}</span>
                    <button type="button" onClick={() => setRejectOpen(false)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer text-xs hover:opacity-80">✕</button>
                  </div>
                  <div className="flex gap-2">
                    <input type="text" id="modal-draft-reject-reason" placeholder={t("view.inbox.ph_discard_reason", "Grund für die Ablehnung (z.B. Veraltet, Falscher Empfänger)...")} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 font-mono font-sans! text-xs focus:outline-none" value={rejectReason} disabled={draftBusy} onChange={(e) => setRejectReason(e.target.value)} />
                    <button
                      type="button"
                      disabled={draftBusy}
                      onClick={() => void draftAction("/reject", { reason: rejectReason.trim() || t("view.inbox.discard_default_reason", "Vom Operator manuell verworfen"), user_id: activeActor() })}
                      className="cursor-pointer rounded-lg bg-red-600 px-3 py-1.5 font-mono font-sans! text-xs font-bold text-white shadow-xs transition hover:bg-red-700 disabled:opacity-60"
                    >
                      {t("view.inbox.discard_confirm", "Unwiderruflich verwerfen")}
                    </button>
                  </div>
                </div>
              )}
              {snoozeOpen && (
                <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
                  <div className="flex items-center justify-between font-mono font-sans! text-xs font-bold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                    <span>🕐 {t("view.inbox.snooze_section", "Zurückstellen (Snooze)")}</span>
                    <button type="button" onClick={() => setSnoozeOpen(false)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer text-xs hover:opacity-80">✕</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono font-sans! text-xs">
                    {([1, 4, 24, 72] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        disabled={draftBusy}
                        onClick={() => void draftAction("/snooze", { hours: h, user_id: activeActor() })}
                        className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 font-semibold shadow-2xs transition hover:bg-[var(--secondary)] disabled:opacity-60"
                      >
                        {h === 1
                          ? t("view.inbox.snooze_1h", "+1 Stunde")
                          : h === 4
                            ? t("view.inbox.snooze_4h", "+4 Stunden")
                            : h === 24
                              ? t("view.inbox.snooze_24h", "+24 Stunden (Morgen)")
                              : t("view.inbox.snooze_3d", "+3 Tage")}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-col justify-between gap-2 border-t border-[var(--border)] bg-[var(--secondary)]/50 px-5 py-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={draftBusy}
                  onClick={() => {
                    setRejectOpen((v) => !v);
                    setRegenOpen(false);
                    setSnoozeOpen(false);
                  }}
                  title={t("view.inbox.discard_title", "5. Entwurf abbrechen oder löschen")}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 font-mono font-sans! text-xs font-medium text-[var(--ds-danger)] shadow-2xs transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-danger)]"
                >
                  🗑 <span>{t("view.inbox.discard", "Verwerfen")}</span>
                </button>
                <button
                  type="button"
                  disabled={draftBusy}
                  onClick={() => {
                    setSnoozeOpen((v) => !v);
                    setRegenOpen(false);
                    setRejectOpen(false);
                  }}
                  title={t("view.inbox.snooze_title", "3. Später erinnern")}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 font-mono font-sans! text-xs font-medium text-[var(--ds-warning)] shadow-2xs transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-warning)]"
                >
                  🕐 <span>{t("view.inbox.snooze", "Später erinnern")}</span>
                </button>
                <button
                  type="button"
                  disabled={draftBusy}
                  onClick={() => {
                    setRegenOpen((v) => !v);
                    setRejectOpen(false);
                    setSnoozeOpen(false);
                  }}
                  title={t("view.inbox.regenerate_title", "4. Durch KI überarbeiten lassen")}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--ds-accent)_35%,transparent)] bg-[var(--ds-accent)]/10 px-2.5 py-1.5 font-mono font-sans! text-xs font-medium text-[var(--ds-accent)] shadow-2xs transition hover:bg-[var(--ds-accent)]/20 dark:text-[var(--ds-accent)]"
                >
                  ✨ <span>{t("view.inbox.regenerate", "Neu generieren")}</span>
                </button>
              </div>
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  disabled={draftBusy}
                  onClick={() =>
                    void draftAction("", {
                      recipient: dRecipient,
                      subject: dSubject,
                      body_text: dBodyText,
                      updated_by: activeActor(),
                    }, "PUT")
                  }
                  title={t("view.inbox.save_title", "2. Text & Empfänger speichern")}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] shadow-2xs transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-text-secondary)] disabled:opacity-60"
                >
                  💾 <span>{t("view.inbox.save", "Speichern")}</span>
                </button>
                <button
                  type="button"
                  disabled={draftBusy}
                  onClick={() => void draftAction("/approve", { approver_id: activeActor() })}
                  title={t("view.inbox.approve_title", "1. Freigeben & E-Mail absenden")}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 font-mono font-sans! text-xs font-bold text-white shadow-md transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Busy pending={draftBusy}>✉ {t("view.inbox.approve_send", "Freigeben & Senden")}</Busy>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}

export default InboxView;
