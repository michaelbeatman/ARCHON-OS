import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, type CeoInboxMessage, type InboxItem, type InboxItemsResponse } from "@/lib/api";
import { useLiveReload } from "@/lib/live";
import type { OpenRequest } from "@/views/approvals/RequestPane";
import type { ChatProfile } from "@/views/chatProfiles";
import { timeOf, type ChannelId, type EmailDraft, type Message } from "./model";

const POLL_MS = 30_000;
const WRITING_POLL_MS = 4_000;

/** Lebt nur in diesem Browser, wie bisher (Farben, Anheften, Erledigt). */
function useStored<T>(key: string, initial: T): [T, (update: (prev: T) => T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return (JSON.parse(localStorage.getItem(key) || "null") as T | null) ?? initial;
    } catch {
      return initial;
    }
  });
  const update = useCallback(
    (fn: (prev: T) => T) =>
      setValue((prev) => {
        const next = fn(prev);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* voller Speicher: gilt dann nur bis zum Neuladen */
        }
        return next;
      }),
    [key],
  );
  return [value, update];
}

/** Ist „Intern“ leer, stehen dort die Meldungen der CEO-Inbox. */
async function ceoMessages(): Promise<Array<InboxItem & { ceo: CeoInboxMessage }>> {
  const data = await apiFetch<{ messages?: CeoInboxMessage[] }>("/api/ceo-inbox/messages?limit=50");
  return (data.messages ?? []).map((m, index) => {
    const payload = (m.payload ?? {}) as Record<string, unknown>;
    const text = [payload.text, payload.title].find((v): v is string => typeof v === "string" && v !== "") ?? "";
    const title = [payload.title, payload.category].find((v): v is string => typeof v === "string" && v !== "") ?? "Meldung an die Leitung";
    return { id: m.id || `ceo-${index}`, ceo: m, title, sender: m.zustaendig || m.source || "Leitung", timestamp: m.received_at, preview: text, content: text, badge: m.priority };
  });
}

export function useMessages() {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [drafts, setDrafts] = useState<EmailDraft[]>([]);
  const [trusted, setTrusted] = useState<string[]>([]);
  const [people, setPeople] = useState<Record<string, ChatProfile>>({});
  const [error, setError] = useState("");
  const [pins, setPins] = useStored<Record<string, boolean>>("archon:inbox-pins", {});
  const [colors, setColors] = useStored<Record<string, string>>("archon:inbox-colors", {});
  /** Schlüssel → Zeitpunkt des Eintrags, der abgehakt wurde. Ein neuerer Alarm taucht wieder auf. */
  const [done, setDone] = useStored<Record<string, number>>("archon:inbox-done", {});

  const loadItems = useCallback(async () => {
    try {
      const data = await apiFetch<InboxItemsResponse>("/api/views/inbox/items");
      let internal: Array<InboxItem & { ceo?: CeoInboxMessage }> = data.internal ?? data.intern ?? [];
      if (!internal.length) internal = await ceoMessages().catch(() => []);
      const tag = (channel: ChannelId, list: Array<InboxItem & { ceo?: CeoInboxMessage }>): Message[] =>
        list.map((item, index) => ({
          ...item,
          channel,
          key: item.id || item.path || `${channel}-${index}-${item.title || item.preview?.slice(0, 40) || "item"}`,
          at: timeOf(item),
        }));
      setMessages(
        [
          ...tag("webhook", data.webhooks ?? data.webhook ?? []),
          ...tag("internal", internal),
          ...tag("email", data.emails ?? data.email ?? []),
          ...tag("messenger", data.telegram ?? data.messenger ?? []),
        ].sort((a, b) => b.at - a.at),
      );
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const loadDrafts = useCallback(async () => {
    const data = await apiFetch<{ drafts?: EmailDraft[] }>("/api/operations/email-drafts").catch(() => null);
    if (data) setDrafts(data.drafts ?? []);
  }, []);

  const loadRequests = useCallback(async () => {
    const data = await apiFetch<{ requests?: OpenRequest[] }>("/api/operations/approvals/requests?status=open").catch(() => null);
    if (data) setRequests(data.requests ?? []);
  }, []);

  const loadTrusted = useCallback(async () => {
    const data = await apiFetch<{ trusted_sources?: string[] }>("/api/operations/security/trusted-sources").catch(() => null);
    if (data) setTrusted(data.trusted_sources ?? []);
  }, []);

  const reload = useCallback(() => Promise.all([loadItems(), loadDrafts(), loadRequests()]).then(() => undefined), [loadItems, loadDrafts, loadRequests]);

  useEffect(() => {
    void reload();
    void loadTrusted();
    void apiFetch<ChatProfile[] | { profiles?: ChatProfile[] }>("/api/hermes/profiles/lean")
      .then((data) => setPeople(Object.fromEntries((Array.isArray(data) ? data : (data.profiles ?? [])).map((p) => [p.id, p]))))
      .catch(() => undefined);
    const timer = window.setInterval(() => {
      if (!document.hidden) void Promise.all([loadItems(), loadDrafts()]);
    }, POLL_MS);
    const onChange = () => void loadRequests();
    window.addEventListener("archon:approvals-changed", onChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("archon:approvals-changed", onChange);
    };
  }, [reload, loadTrusted, loadItems, loadDrafts, loadRequests]);
  useLiveReload(loadRequests, ["approvals", "kanban"]);

  // Schreibt ein Agent gerade um, soll der neue Text bald erscheinen.
  const writing = drafts.some((d) => d.status === "generating");
  useEffect(() => {
    if (!writing) return;
    const timer = window.setInterval(() => void loadDrafts(), WRITING_POLL_MS);
    return () => window.clearInterval(timer);
  }, [writing, loadDrafts]);

  const toggleTrust = useCallback(
    async (sender: string) => {
      await apiFetch("/api/operations/security/trusted-sources/toggle", { method: "POST", body: { source_id: sender } });
      await loadTrusted();
    },
    [loadTrusted],
  );

  const nameOf = useCallback((id: string) => people[id]?.person_name || people[id]?.name || id, [people]);
  const isTrusted = useCallback(
    (sender: string) => {
      const id = sender.toLowerCase().trim();
      return trusted.some((t) => id === t || (!t.includes("@") && (id.endsWith(`@${t}`) || id.endsWith(`.${t}`))));
    },
    [trusted],
  );

  return useMemo(
    () => ({ messages, requests, drafts, people, error, pins, setPins, colors, setColors, done, setDone, reload, loadDrafts, toggleTrust, isTrusted, nameOf }),
    [messages, requests, drafts, people, error, pins, setPins, colors, setColors, done, setDone, reload, loadDrafts, toggleTrust, isTrusted, nameOf],
  );
}

export type MessagesController = ReturnType<typeof useMessages>;
