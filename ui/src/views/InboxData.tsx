// Echte Daten für die generierte Posteingangs-Ansicht.
//
// Primärquelle: GET /api/views/inbox/items — dieselbe Quelle, die auch die
// klassische UI (static/index.html, loadInboxView) füllt. Sie liefert die vier
// Kanäle Webhooks / Intern / E-Mail / Messenger (kurze und lange Schlüssel).
//
// Ist der Kanal "Intern" leer, wird zusätzlich die reale CEO-Inbox
// (GET /api/ceo-inbox/messages) gelesen und in dieser Spalte klar als
// Nebenzweig gekennzeichnet. Beides sind echte Serverdaten — es werden keine
// Beispiel-E-Mails erfunden. Bleibt ein Kanal leer, steht dort ein ehrlicher
// Leerzustand mit Angabe der geprüften Quelle.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { CeoInboxMessage, InboxItem, InboxItemsResponse } from "@/lib/api";

const ITEMS_API = "/api/views/inbox/items";
const CEO_API = "/api/ceo-inbox/messages?limit=50";
const FETCH_TIMEOUT_MS = 7000;
const CEO_TIMEOUT_MS = 7000;

type ChannelId = "webhook" | "internal" | "email" | "messenger";

interface Row {
  key: string;
  badge: string;
  title: string;
  sender: string;
  meta: string;
  preview: string;
}

interface ChannelConfig {
  id: ChannelId;
  container: string;
  badge: string;
  empty: string;
}

const CHANNELS: readonly ChannelConfig[] = [
  { id: "webhook", container: "inbox-list-webhook", badge: "inbox-badge-webhook", empty: "Keine Webhooks" },
  { id: "internal", container: "inbox-list-intern", badge: "inbox-badge-intern", empty: "Keine internen Meldungen" },
  { id: "email", container: "inbox-list-email", badge: "inbox-badge-email", empty: "Keine neuen E-Mails" },
  { id: "messenger", container: "inbox-list-messenger", badge: "inbox-badge-messenger", empty: "Keine Messenger-Nachrichten" },
];

type Buckets = Record<ChannelId, InboxItem[]>;

async function fetchJson<T>(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    window.clearTimeout(timer);
  }
}

function hhmm(raw?: string): string {
  if (!raw) return "";
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return raw.slice(0, 16).replace("T", " ");
}

function toRow(item: InboxItem, channel: ChannelId, index: number): Row {
  const title = item.title || item.preview?.slice(0, 80) || "Eintrag";
  return {
    key: `${channel}-${item.id ?? `${index}-${title}`}`,
    badge: item.badge || channel.toUpperCase(),
    title,
    sender: item.sender || item.source || "Absender unbekannt",
    meta: item.timestamp || hhmm(item.time),
    preview: item.preview || item.content || "",
  };
}

function ceoPayloadText(payload: Record<string, unknown> | undefined): string {
  if (!payload) return "";
  const text = payload.text;
  if (typeof text === "string" && text) return text;
  const title = payload.title;
  if (typeof title === "string" && title) return title;
  return "";
}

function ceoToRow(message: CeoInboxMessage, index: number): Row {
  const payload = message.payload;
  const title =
    (payload && typeof payload.title === "string" && payload.title) ||
    (payload && typeof payload.category === "string" && payload.category) ||
    "CEO-Meldung";
  return {
    key: `ceo-${message.id ?? index}`,
    badge: `CEO ${message.priority || ""}`.trim(),
    title,
    sender: message.zustaendig || message.source || "CEO-Inbox",
    meta: hhmm(message.received_at),
    preview: ceoPayloadText(payload),
  };
}

/**
 * Blendet Capture-Platzhalter im Zielcontainer aus (nicht löschen: die Knoten
 * gehören React). Eigene Portal-Knoten tragen `data-archon-inbox`.
 */
function hideForeign(container: HTMLElement): void {
  [...container.children].forEach((child) => {
    const node = child as HTMLElement;
    if (!node.hasAttribute("data-archon-inbox")) node.style.display = "none";
  });
}

function RowCard({ row }: { row: Row }) {
  return (
    <div
      data-archon-inbox="1"
      className="group p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/50 text-[var(--foreground)] transition select-none relative"
    >
      <div className="flex items-start justify-between gap-1.5 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8.5px] font-bold font-mono uppercase tracking-wider bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] truncate max-w-[9rem]">
            {row.badge}
          </span>
        </div>
        <span className="text-[9.5px] font-mono text-[var(--muted-foreground)] shrink-0">{row.meta}</span>
      </div>
      <h4 className="text-xs font-bold font-mono text-[var(--foreground)] group-hover:text-black dark:group-hover:text-white transition-colors line-clamp-1 mb-1">
        {row.title}
      </h4>
      <div className="text-[10px] font-mono text-[var(--muted-foreground)] mb-1 flex items-center gap-1 truncate">
        <span className="truncate">{row.sender}</span>
      </div>
      {row.preview ? (
        <p className="text-[10.5px] font-mono line-clamp-2 leading-relaxed p-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/30 text-[var(--foreground)]">
          {row.preview}
        </p>
      ) : null}
    </div>
  );
}

function ChannelPortal({
  container,
  rows,
  empty,
  note,
}: {
  container: HTMLElement;
  rows: Row[];
  empty: string;
  note?: string;
}) {
  useEffect(() => {
    hideForeign(container);
  }, [container, rows]);

  return createPortal(
    <>
      {note ? (
        <div
          data-archon-inbox="1"
          className="p-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[9.5px] font-mono text-amber-700 dark:text-amber-300 leading-snug"
        >
          {note}
        </div>
      ) : null}
      {rows.length ? (
        rows.map((row) => <RowCard key={row.key} row={row} />)
      ) : (
        <div
          data-archon-inbox="1"
          className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--secondary)]/20 text-center font-mono text-xs text-[var(--muted-foreground)]"
        >
          {empty}
        </div>
      )}
    </>,
    container,
  );
}

export function InboxData({ viewId }: { viewId: string }) {
  const [containers, setContainers] = useState<Partial<Record<ChannelId, HTMLElement>>>({});
  const [buckets, setBuckets] = useState<Buckets | null>(null);
  const [ceoRows, setCeoRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const active = viewId === "inbox";

  /* Container finden: 250 ms, max. 8 s */
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const find = () => {
      const found: Partial<Record<ChannelId, HTMLElement>> = {};
      for (const channel of CHANNELS) {
        const el = document.getElementById(channel.container);
        if (el) found[channel.id] = el;
      }
      if (alive && Object.keys(found).length) setContainers(found);
      return Object.keys(found).length === CHANNELS.length;
    };
    if (find()) return () => {
      alive = false;
    };
    const iv = window.setInterval(() => {
      if (!alive) return;
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [active]);

  /* /api/views/inbox/items */
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = async () => {
      const res = await fetchJson<InboxItemsResponse>(ITEMS_API);
      if (!alive) return;
      if (!res.ok || !res.data) {
        setError(
          res.status === 401
            ? "Login erforderlich (HTTP 401)"
            : res.status === 0
              ? `Zeitüberschreitung nach ${FETCH_TIMEOUT_MS} ms`
              : `HTTP ${res.status}`,
        );
        return;
      }
      setError(null);
      setBuckets({
        webhook: res.data.webhooks ?? res.data.webhook ?? [],
        internal: res.data.internal ?? res.data.intern ?? [],
        email: res.data.emails ?? res.data.email ?? [],
        messenger: res.data.telegram ?? res.data.messenger ?? [],
      });
    };
    void load();
    const iv = window.setInterval(load, 30000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [active]);

  /* CEO-Inbox nur als klar markierter Nebenzweig, wenn "Intern" leer ist */
  useEffect(() => {
    if (!active || !buckets) return;
    if (buckets.internal.length > 0) {
      setCeoRows(null);
      return;
    }
    let alive = true;
    void (async () => {
      const res = await fetchJson<{ messages?: CeoInboxMessage[] }>(CEO_API, CEO_TIMEOUT_MS);
      if (!alive) return;
      if (res.ok && res.data && Array.isArray(res.data.messages)) {
        setCeoRows(res.data.messages.map(ceoToRow));
      } else {
        setCeoRows([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [active, buckets]);

  /* Suche im generierten Toolbar-Feld spiegeln */
  useEffect(() => {
    if (!active) return;
    const input = document.getElementById("inbox-search-input") as HTMLInputElement | null;
    if (!input) return;
    const onInput = () => setQuery(input.value.trim().toLowerCase());
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [active, containers]);

  /* Zähler in den Spaltenköpfen + Gesamtbadge */
  useEffect(() => {
    if (!buckets) return;
    const counts: Record<ChannelId, number> = {
      webhook: buckets.webhook.length,
      internal: buckets.internal.length || (ceoRows?.length ?? 0),
      email: buckets.email.length,
      messenger: buckets.messenger.length,
    };
    for (const channel of CHANNELS) {
      const badge = document.getElementById(channel.badge);
      if (badge) badge.textContent = String(counts[channel.id]);
    }
    const totalBadge = document.getElementById("inbox-total-badge");
    if (totalBadge) {
      const total = counts.webhook + counts.internal + counts.email + counts.messenger;
      totalBadge.textContent = `${total} Items`;
    }
  }, [buckets, ceoRows]);

  if (!active || !buckets) return null;

  const matches = (row: Row) =>
    !query ||
    `${row.title} ${row.sender} ${row.preview} ${row.badge}`.toLowerCase().includes(query);

  const rowsFor = (channel: ChannelId): Row[] => {
    if (channel === "internal" && buckets.internal.length === 0 && ceoRows) {
      return ceoRows.map((row, index) => ({ ...row, key: `${row.key}-${index}` })).filter(matches);
    }
    return buckets[channel].map((item, index) => toRow(item, channel, index)).filter(matches);
  };

  const noteFor = (channel: ChannelId): string | undefined => {
    if (channel !== "internal") return undefined;
    if (buckets.internal.length > 0) return undefined;
    if (ceoRows === null) return "Intern ist leer — prüfe CEO-Inbox (/api/ceo-inbox/messages) …";
    return `Intern (${ITEMS_API}) ist leer. Angezeigt werden ${ceoRows.length} echte CEO-Inbox-Meldungen (/api/ceo-inbox/messages).`;
  };

  return (
    <>
      {error
        ? CHANNELS.map((channel) => {
            const container = containers[channel.id];
            if (!container) return null;
            return createPortal(
              <div
                key={`${channel.id}-error`}
                data-archon-inbox="1"
                className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-center font-mono text-xs text-rose-600 dark:text-rose-400"
              >
                Posteingang nicht geladen: {error}
              </div>,
              container,
            );
          })
        : null}
      {!error &&
        CHANNELS.map((channel) => {
          const container = containers[channel.id];
          if (!container) return null;
          return (
            <ChannelPortal
              key={channel.id}
              container={container}
              rows={rowsFor(channel.id)}
              empty={channel.empty}
              note={noteFor(channel.id)}
            />
          );
        })}
    </>
  );
}
