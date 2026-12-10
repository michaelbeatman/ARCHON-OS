/* Permanent honesty notice for the Trading Desk (SPEC §8).
 *
 * Rendered next to the inputs and on the ticket: no market-data source is
 * connected, so nothing in a desk run is a quote.
 */

import { Info } from "lucide-react";

export type DeskTranslate = (
  key: string,
  fallback?: string,
  params?: Record<string, string | number>,
) => string;

export function TradingDeskNotice({ t }: { t: DeskTranslate }) {
  return (
    <div
      role="note"
      aria-label={t("ui.boardroom.desk_notice_title", "Hinweis zur Datenquelle")}
      className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-2.5 py-2 text-[10.5px] leading-snug"
    >
      <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--status-info)]" />
      <div className="min-w-0 flex-1 space-y-0.5 text-[var(--text-primary)]">
        <p>{t("ui.boardroom.desk_notice_data", "Es ist keine Live-Marktdatenquelle angebunden. Ticker, Zeitrahmen, Modus, Notiz und Anhang sind deine Eingaben; jeder Kurs, jedes Level, jedes Verhältnis und jede Wahrscheinlichkeit im Ergebnis ist eine modellgenerierte Schätzung, keine Marktdaten.")}</p>
        <p className="font-semibold text-[var(--status-info)]">
          {t("ui.boardroom.desk_notice_paper", "Nur Paper-Analyse: es wird keine Order ausgeführt. Keine Anlageberatung.")}
        </p>
      </div>
    </div>
  );
}
