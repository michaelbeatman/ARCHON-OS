import { useState } from "react";
import { Lightbulb, ShieldCheck } from "lucide-react";
import { Button, Chip, IconTile, Input, Pane, PaneHead, TextLink } from "@/components/ui";
import { ACTION_KINDS, buttonLabel } from "@/views/foryou/actionKinds";
import { useForYou, taskUrl } from "@/views/foryou/useForYou";
import type { PolicyGate } from "./useDashboard";
import { waited } from "./format";

const MAX = 4;

/** Alles, was eine Entscheidung braucht: Human Interaction, Richtlinien-Freigaben und Themenvorschläge. */
export function WaitingPane({
  gates,
  busyId,
  onNavigate,
  onApprove,
  onReject,
}: {
  gates: PolicyGate[];
  busyId: string | null;
  onNavigate: (url: string) => void;
  onApprove: (gate: PolicyGate) => void;
  onReject: (gate: PolicyGate, reason: string) => Promise<boolean>;
}) {
  const { items, topics, failed } = useForYou();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const total = (items?.length ?? 0) + gates.length + (topics > 0 ? 1 : 0);
  const shownGates = gates.slice(0, MAX);
  const shownItems = (items ?? []).slice(0, Math.max(1, MAX - shownGates.length));

  const submitReject = async (gate: PolicyGate) => {
    if (!reason.trim()) return;
    if (await onReject(gate, reason.trim())) {
      setRejecting(null);
      setReason("");
    }
  };

  return (
    <Pane className="shrink-0 px-4 pb-1.5 pt-3" aria-label="Wartet auf dich" data-testid="human-interaction-tile">
      <PaneHead
        title="Wartet auf dich"
        hint={
          failed ? "Aufgaben konnten nicht geladen werden." : items === null ? "Lade deine Aufgaben …" : total === 0 ? "Gerade wartet nichts auf dich." : undefined
        }
        action={
          total > 0 ? (
            <>
              <Chip>{total}</Chip>
              <TextLink onClick={() => onNavigate("/app/operations?tab=foryou")}>Alle ansehen</TextLink>
            </>
          ) : null
        }
        className="mb-2"
      />
      <ul>
        {shownGates.map((gate) => (
          <li key={gate.id} className="flex flex-wrap items-center gap-3 border-t border-[var(--ds-border)] py-2.5">
            <IconTile>
              <ShieldCheck />
            </IconTile>
            <div className="min-w-[180px] flex-1">
              <p className="text-[13px] font-semibold">{gate.title}</p>
              <p className="line-clamp-2 text-[11.5px] text-[var(--ds-text-muted)]">
                {[gate.reason, waited(gate.minutes)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Button variant="ghost" size="xs" disabled={busyId === gate.id} onClick={() => setRejecting(rejecting === gate.id ? null : gate.id)}>
              Ablehnen
            </Button>
            <Button variant="primary" size="xs" disabled={busyId === gate.id} onClick={() => onApprove(gate)}>
              Freigeben
            </Button>
            {rejecting === gate.id ? (
              <form
                className="flex w-full gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitReject(gate);
                }}
              >
                <Input
                  autoFocus
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Warum nicht? (Pflicht)"
                  aria-label="Begründung für die Ablehnung"
                  className="flex-1"
                />
                <Button type="submit" size="xs" disabled={!reason.trim() || busyId === gate.id}>
                  Ablehnung senden
                </Button>
              </form>
            ) : null}
          </li>
        ))}
        {shownItems.map((item) => {
          const kind = ACTION_KINDS[item.actions[0] ?? "freigeben"];
          const Icon = kind.icon;
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-3 border-t border-[var(--ds-border)] py-2.5">
              <IconTile>
                <Icon />
              </IconTile>
              <div className="min-w-[180px] flex-1">
                <p className="break-words text-[13px] font-semibold">{item.topic || item.title}</p>
                <p className="text-[11.5px] text-[var(--ds-text-muted)]">
                  {[item.actions.map((a) => ACTION_KINDS[a].label).join(" und "), ...item.parts.map((p) => `${p.label} ${p.done} von ${p.total}`)].join(" · ")}
                </p>
              </div>
              <Button variant="primary" size="xs" onClick={() => onNavigate(taskUrl(item))}>
                {buttonLabel(item.actions)}
              </Button>
            </li>
          );
        })}
        {topics > 0 ? (
          <li className="flex flex-wrap items-center gap-3 border-t border-[var(--ds-border)] py-2.5">
            <IconTile>
              <Lightbulb />
            </IconTile>
            <p className="min-w-[180px] flex-1 text-[13px] font-semibold">
              {topics === 1 ? "1 Themenvorschlag" : `${topics} Themenvorschläge`} für dein nächstes Video
            </p>
            <Button size="xs" onClick={() => onNavigate("/app/operations?tab=foryou")}>
              Themen ansehen
            </Button>
          </li>
        ) : null}
      </ul>
    </Pane>
  );
}
