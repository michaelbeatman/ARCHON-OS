/* Desk trade ticket (SPEC §4b) — the Lead's structured decision, verbatim.
 *
 * Honesty rules encoded here:
 *   - `status: "unparsed"` ⇒ no numbers at all, only the plain statement and
 *     the Lead's synthesis. Never a placeholder, never an example value.
 *   - a missing field renders as "—", never as 0.
 *   - `rr_computed` is the server-computed value; the model's own `rr_model`
 *     is shown next to it and flagged when `rr_consistent === false`.
 *   - `skeptic_veto` is a hard override ⇒ prominent, non-dismissible notice.
 *
 * Every value is model output derived from the user's text — see the
 * provenance line at the bottom of the card (SPEC §8).
 */

import { AlertOctagon, Gavel, Info, ShieldAlert, Target } from "lucide-react";
import { Badge, Card, KpiTile } from "@/components/ui";
import { MarkdownBody, PanelHeading } from "./BoardroomKit";
import { deskDecisionLabel, deskDecisionTone, type DeskTicket } from "./tradingDeskContracts";
import type { DeskTranslate } from "./TradingDeskNotice";

export interface TradeTicketCardProps {
  /** `null` when the run produced no ticket (e.g. cancelled or redacted). */
  ticket: DeskTicket | null;
  /** The Lead's synthesis — shown when nothing could be parsed. */
  synthesis?: string;
  t: DeskTranslate;
  lang: string;
}

function biasLabel(ticket: DeskTicket, t: DeskTranslate): string {
  if (ticket.bias === "long") return t("ui.boardroom.desk_bias_long", "Long");
  if (ticket.bias === "short") return t("ui.boardroom.desk_bias_short", "Short");
  return t("ui.boardroom.desk_bias_none", "Kein Bias");
}

/** Locale number, or an em dash — never a coerced value. */
function fmt(value: number | null, lang: string): string {
  if (value === null) return "—";
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 8 }).format(value);
}

function fmtZone(zone: [number, number] | null, lang: string): string {
  if (!zone) return "—";
  return `${fmt(zone[0], lang)} – ${fmt(zone[1], lang)}`;
}

function fmtTargets(targets: ReadonlyArray<number>, lang: string): string {
  if (targets.length === 0) return "—";
  return targets.map((value) => fmt(value, lang)).join(" · ");
}

function VetoNotice({ t }: { t: DeskTranslate }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-2"
    >
      <AlertOctagon className="w-4 h-4 mt-0.5 shrink-0 text-[var(--status-danger)]" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--status-danger)]">
          <Gavel className="w-3.5 h-3.5" />
          {t("ui.boardroom.desk_veto_title", "SKEPTIKER-VETO")}
        </p>
        <p className="text-[11px] leading-snug text-[var(--text-primary)]">
          {t(
            "ui.boardroom.desk_veto_body",
            "Das Vetorecht des Skeptikers ist aktiv. Die Entscheidung ist unabhängig vom Modelltext auf NO_TRADE gesetzt.",
          )}
        </p>
      </div>
    </div>
  );
}

function Provenance({ t }: { t: DeskTranslate }) {
  return (
    <div className="space-y-0.5 border-t border-[var(--border-subtle)] pt-2 text-[10px] leading-snug text-[var(--text-muted)]">
      <p className="flex items-start gap-1.5">
        <Info className="w-3 h-3 mt-px shrink-0" />
        <span>
          {t(
            "ui.boardroom.desk_provenance",
            "Alle Werte sind modellgenerierte Schätzungen aus deinen Eingaben — keine Marktdaten.",
          )}
        </span>
      </p>
      <p className="font-semibold text-[var(--status-info)]">
        {t(
          "ui.boardroom.desk_execution_none",
          "Keine Orderausführung — reine Paper-Analyse, keine Anlageberatung.",
        )}
      </p>
    </div>
  );
}

function SynthesisBlock({ synthesis, t }: { synthesis?: string; t: DeskTranslate }) {
  const text = (synthesis ?? "").trim();
  if (!text) return null;
  return (
    <div className="space-y-1">
      <h4 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
        {t("ui.boardroom.desk_synthesis_title", "Synthese des Desk Lead")}
      </h4>
      <div className="max-h-72 overflow-y-auto pr-1">
        <MarkdownBody text={text} />
      </div>
    </div>
  );
}

export function TradeTicketCard({ ticket, synthesis, t, lang }: TradeTicketCardProps) {
  if (!ticket) {
    return (
      <Card className="space-y-2 p-3">
        <PanelHeading title={t("ui.boardroom.desk_ticket_title", "TRADE-TICKET")} />
        <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">
          {t("ui.boardroom.desk_ticket_none_title", "Kein Ticket in diesem Lauf")}
        </p>
        <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
          {t(
            "ui.boardroom.desk_ticket_none_hint",
            "Der Lauf endete ohne strukturiertes Ticket. Die Debatte im Feed bleibt vollständig lesbar.",
          )}
        </p>
        <SynthesisBlock synthesis={synthesis} t={t} />
        <Provenance t={t} />
      </Card>
    );
  }

  if (ticket.status === "unparsed") {
    return (
      <Card className="space-y-2 p-3">
        <PanelHeading
          title={t("ui.boardroom.desk_ticket_title", "TRADE-TICKET")}
          badge={<Badge tone="warning">{t("ui.boardroom.desk_ticket_unparsed_badge", "nicht auswertbar")}</Badge>}
        />
        <p className="text-[11.5px] font-semibold text-[var(--status-warning)]">
          {t("ui.boardroom.desk_ticket_unparsed_title", "Kein strukturiertes Ticket extrahierbar")}
        </p>
        <p className="text-[11px] leading-relaxed text-[var(--text-primary)]">
          {t(
            "ui.boardroom.desk_ticket_unparsed_body",
            "Das Modell hat keinen gültigen JSON-Block geliefert. Es werden bewusst keine Zahlen geschätzt oder ersetzt — lies die Synthese des Desk Lead.",
          )}
        </p>
        <SynthesisBlock synthesis={synthesis} t={t} />
        <Provenance t={t} />
      </Card>
    );
  }

  const rrHint =
    ticket.rr_model === null
      ? undefined
      : t("ui.boardroom.desk_rr_model", "Modell: {value}", { value: fmt(ticket.rr_model, lang) });

  return (
    <Card className="space-y-2.5 p-3">
      <PanelHeading
        title={t("ui.boardroom.desk_ticket_title", "TRADE-TICKET")}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={deskDecisionTone(ticket.decision)}>{deskDecisionLabel(ticket.decision, t)}</Badge>
            <Badge tone="neutral">{biasLabel(ticket, t)}</Badge>
            {ticket.consensus_status && <Badge tone="neutral">{ticket.consensus_status}</Badge>}
            {ticket.execution && (
              <Badge tone="neutral">
                {t("ui.boardroom.desk_exec_badge", "Ausführung: {value}", { value: ticket.execution })}
              </Badge>
            )}
          </div>
        }
      />

      {ticket.skeptic_veto && <VetoNotice t={t} />}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        <KpiTile
          label={t("ui.boardroom.desk_entry", "Entry-Zone")}
          value={<span className="text-sm">{fmtZone(ticket.entry_zone, lang)}</span>}
          hint={t("ui.boardroom.desk_estimate_hint", "modellgenerierte Schätzung")}
          icon={<Target className="w-3 h-3" />}
        />
        <KpiTile
          label={t("ui.boardroom.desk_invalidation", "Invalidation / Stop")}
          value={<span className="text-sm">{fmt(ticket.invalidation, lang)}</span>}
          hint={t("ui.boardroom.desk_estimate_hint", "modellgenerierte Schätzung")}
        />
        <KpiTile
          label={t("ui.boardroom.desk_rr", "R:R (berechnet)")}
          value={fmt(ticket.rr_computed, lang)}
          hint={
            ticket.rr_consistent === false ? (
              <span className="text-[var(--status-danger)]">
                {t("ui.boardroom.desk_rr_inconsistent", "Modell-R:R weicht vom berechneten Wert ab")}
              </span>
            ) : (
              rrHint
            )
          }
        />
        <KpiTile
          label={t("ui.boardroom.desk_targets", "Ziele")}
          value={<span className="text-sm">{fmtTargets(ticket.targets, lang)}</span>}
          hint={
            ticket.targets.length > 0
              ? ticket.targets.map((_, index) => `T${index + 1}`).join(" · ")
              : undefined
          }
        />
        <KpiTile
          label={t("ui.boardroom.desk_confidence", "Confidence")}
          value={fmt(ticket.confidence, lang)}
          hint={t("ui.boardroom.desk_estimate_hint", "modellgenerierte Schätzung")}
        />
        <KpiTile
          label={t("ui.boardroom.desk_risk", "Risk-Score")}
          value={fmt(ticket.risk_score, lang)}
          hint={t("ui.boardroom.desk_estimate_hint", "modellgenerierte Schätzung")}
        />
      </div>

      {ticket.rr_consistent === false && (
        <p className="flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-1.5 text-[10.5px] leading-snug text-[var(--status-warning)]">
          <ShieldAlert className="w-3 h-3 mt-px shrink-0" />
          <span>{t("ui.boardroom.desk_rr_inconsistent", "Modell-R:R weicht vom berechneten Wert ab")}</span>
        </p>
      )}

      <div className="space-y-1">
        <h4 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          {t("ui.boardroom.desk_objections", "Einwände des Skeptikers")}
        </h4>
        {ticket.skeptic_objections.length === 0 ? (
          <p className="text-[11px] italic text-[var(--text-muted)]">
            {t("ui.boardroom.desk_objections_none", "Keine Einwände übermittelt.")}
          </p>
        ) : (
          <ul className="space-y-1">
            {ticket.skeptic_objections.map((objection, index) => (
              <li
                key={`${index}-${objection.slice(0, 24)}`}
                className="flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5 text-[11px] leading-snug text-[var(--text-primary)]"
              >
                <ShieldAlert className="w-3 h-3 mt-0.5 shrink-0 text-[var(--status-danger)]" />
                <span className="min-w-0 flex-1 break-words">{objection}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <SynthesisBlock synthesis={synthesis} t={t} />
      <Provenance t={t} />
    </Card>
  );
}
