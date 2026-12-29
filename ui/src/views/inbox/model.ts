import type { CeoInboxMessage, InboxItem } from "@/lib/api";
import { toMillis } from "@/lib/messageTime";
import type { OpenRequest } from "@/views/approvals/RequestPane";

export type ChannelId = "webhook" | "internal" | "email" | "messenger";

export interface Message extends InboxItem {
  key: string;
  channel: ChannelId;
  at: number;
  ceo?: CeoInboxMessage;
}

export interface EmailDraft {
  draft_id: string;
  subject: string;
  recipient: string;
  sender: string;
  agent_id?: string;
  agent_name?: string;
  body_text: string;
  status: string;
  snooze_until?: string | null;
  created_at: string;
  updated_at?: string;
  approved_at?: string | null;
  approved_by?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  feedback_text?: string | null;
  source_task_id?: string | null;
  audit_hash?: string | null;
}

export const CHANNEL_LABEL: Record<ChannelId, string> = { webhook: "Webhook", internal: "Intern", email: "E-Mail", messenger: "Messenger" };

export const MARKERS = [
  { id: "red", color: "#dc2626", label: "Sofort" },
  { id: "orange", color: "#f59e0b", label: "In Bearbeitung" },
  { id: "yellow", color: "#7c3aed", label: "Prüfen" },
  { id: "green", color: "#16a34a", label: "Freigegeben" },
  { id: "blue", color: "#2563eb", label: "Zur Information" },
] as const;

export const markerColor = (id: string | undefined) => MARKERS.find((m) => m.id === id)?.color;

/** „Watchdog: System“ sagt nichts, die Meldung selbst schon. */
export const titleOf = (m: InboxItem) => (/^watchdog: /i.test(m.title ?? "") && m.preview ? m.preview.split("\n")[0]!.slice(0, 80) : m.title || m.preview?.slice(0, 80) || "Eintrag");
export const senderOf = (m: InboxItem) => m.sender || m.source || "Absender unbekannt";
/** „Tischlerei Beispiel <anfrage@…>“ wird zu „Tischlerei Beispiel“. */
export const senderName = (m: InboxItem) => senderOf(m).replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") || senderOf(m);
export const timeOf = (m: InboxItem) => toMillis(m.timestamp || m.time) || toMillis(m.mtime);
export const isQuarantined = (m: InboxItem) => Boolean(m.security_status) && m.security_status !== "safe";

function isAlarm(m: Message): boolean {
  return m.channel === "internal" && (/^(error|alarm|critical)$/i.test(m.badge ?? "") || /^watchdog|\bfailed$|fehlgeschlagen|^task fehler/i.test(m.title ?? ""));
}

/** Gleiche Alarme unterscheiden sich nur in Zahlen und Zeiten. */
function alarmKey(m: Message): string {
  return `alarm:${titleOf(m)} ${m.preview ?? ""}`.replace(/\d[\d.,:%/-]*/g, "#").replace(/\s+/g, " ").slice(0, 140);
}

export interface AlarmGroup {
  key: string;
  latest: Message;
  members: Message[];
}

/** Trennt Alarme von Nachrichten und fasst gleiche Alarme zu einer Zeile zusammen. */
export function splitAlarms(messages: readonly Message[]): { news: Message[]; alarms: AlarmGroup[] } {
  const news: Message[] = [];
  const groups = new Map<string, Message[]>();
  for (const message of messages) {
    if (!isAlarm(message)) news.push(message);
    else groups.set(alarmKey(message), [...(groups.get(alarmKey(message)) ?? []), message]);
  }
  const alarms = [...groups].map(([key, members]) => {
    const sorted = [...members].sort((a, b) => b.at - a.at);
    return { key, members: sorted, latest: sorted[0]! };
  });
  return { news, alarms: alarms.sort((a, b) => b.latest.at - a.latest.at) };
}

/** Meldung, die nur auf eine offene Freigabe hinweist; die Freigabe selbst steht schon oben. */
export function mentionsRequest(message: Message, requests: readonly OpenRequest[]): boolean {
  if (message.channel !== "internal") return false;
  const text = `${message.id ?? ""} ${message.content ?? ""} ${message.preview ?? ""}`;
  return requests.some((r) => text.includes(r.id) || (r.reference_id ? text.includes(r.reference_id) : false));
}
