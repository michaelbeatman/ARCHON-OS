import type { AttentionItem, ForYouItem } from "@/lib/api/forYou";
import { toMillis } from "@/lib/messageTime";
import { isRights, type OpenRequest } from "@/views/approvals/RequestPane";
import type { EmailDraft } from "@/views/inbox/model";

export type WaitingKind = "video" | "rights" | "email" | "task";

/** Eine Zeile unter „Wartet“, egal aus welcher Quelle. */
export interface WaitingRow {
  key: string;
  kind: WaitingKind;
  title: string;
  sub: string;
  at: number;
  /** Ein Agent oder eine Mail steht still, bis du entscheidest. */
  urgent: boolean;
  item?: ForYouItem;
  request?: OpenRequest;
  draft?: EmailDraft;
  attention?: AttentionItem;
}

export const isVideo = (item: ForYouItem) => item.node_id.startsWith("kv_");

function itemTitle(item: ForYouItem): string {
  const topic = item.topic || item.title;
  if (!isVideo(item)) return topic;
  if (item.parts.length) return `Stimme und Clips für „${topic}“`;
  if (item.actions.includes("abnehmen")) return `Fertiges Video „${topic}“ abnehmen`;
  if (item.actions.includes("entscheiden")) return `Einstieg für „${topic}“ wählen`;
  return `Plan für „${topic}“ freigeben`;
}

function itemSub(item: ForYouItem): string {
  const name = isVideo(item) ? "Video" : item.source === "card" ? "Aufgabe" : item.source === "changes" ? "Ergebnis" : "Ablauf";
  if (item.parts.length) {
    const done = item.parts.reduce((sum, p) => sum + p.done, 0);
    return `${name}, ${done} von ${item.parts.reduce((sum, p) => sum + p.total, 0)} fertig`;
  }
  if (item.steps_total) return `${name}, Schritt ${item.step} von ${item.steps_total}`;
  return item.instruction ? `${name}, ${item.instruction}` : name;
}

export function waitingRows(
  source: { items: ForYouItem[]; requests: OpenRequest[]; drafts: EmailDraft[]; attention: AttentionItem[] },
  nameOf: (id: string) => string,
): WaitingRow[] {
  const rows: WaitingRow[] = [
    ...source.items.map((item): WaitingRow => ({
      key: item.id,
      kind: isVideo(item) ? "video" : item.decision_typ === "permission_gate" ? "rights" : "task",
      title: itemTitle(item),
      sub: itemSub(item),
      at: toMillis(item.created_at),
      urgent: item.parts.length === 0,
      item,
    })),
    ...source.requests.map((request): WaitingRow => ({
      key: `r:${request.id}`,
      kind: isRights(request) ? "rights" : "task",
      title: request.title || "Freigabe",
      sub: `${isRights(request) ? "Rechte" : "Freigabe"}${request.requester_id ? `, angefragt von ${nameOf(request.requester_id)}` : ""}`,
      at: toMillis(request.created_at),
      urgent: true,
      request,
    })),
    ...source.drafts.map((draft): WaitingRow => ({
      key: `d:${draft.draft_id}`,
      kind: "email",
      title: draft.subject || `Antwort an ${draft.recipient}`,
      sub: `E-Mail-Entwurf an ${draft.recipient}`,
      at: toMillis(draft.updated_at),
      urgent: true,
      draft,
    })),
    ...source.attention.map((entry): WaitingRow => ({
      key: `t:${entry.id}`,
      kind: "task",
      title: entry.title,
      sub: entry.agent ? `${nameOf(entry.agent)}: ${entry.reason}` : entry.reason,
      at: toMillis(entry.created_at),
      urgent: entry.kind === "agent_question",
      attention: entry,
    })),
  ];
  return rows.sort((a, b) => b.at - a.at);
}
