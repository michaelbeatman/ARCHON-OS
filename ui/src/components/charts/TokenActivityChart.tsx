import { useState } from "react";

import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { TokenBucket } from "@/lib/tokenBuckets";

const HATCH = "repeating-linear-gradient(45deg, var(--ds-text-muted) 0 1px, transparent 1px 7px)";

/** Kurze Zahl mit deutscher Schreibweise: 850, 12,4k, 1,3 Mio. */
export function shortTokens(value: number): string {
  const format = (n: number) => n.toLocaleString("de-DE", { maximumFractionDigits: n < 100 ? 1 : 0 });
  if (value >= 999_500) return `${format(value / 1_000_000)} Mio.`;
  if (value >= 1_000) return `${format(value / 1_000)}k`;
  return format(value);
}

/** Nächste runde Zahl (1, 2, 4 oder 5 mal Zehnerpotenz), damit die Skala lesbar bleibt. */
export function niceMax(value: number): number {
  if (value <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
}

/** Balken je Zeitabschnitt mit Skala, Kennzahlen und genauen Werten beim Überfahren. */
export function TokenActivityChart({ buckets, sinceLabel }: { buckets: readonly TokenBucket[]; sinceLabel: string }) {
  const { t } = useI18n();
  const [hover, setHover] = useState<string | null>(null);

  const recorded = buckets.filter((b) => !b.missing);
  const missing = buckets.length - recorded.length;
  const total = recorded.reduce((sum, b) => sum + b.tokens, 0);
  const peak = recorded.reduce<TokenBucket | null>((max, b) => (b.tokens > (max?.tokens ?? 0) ? b : max), null);
  const max = niceMax(peak?.tokens ?? 0);
  const labelEvery = Math.ceil(buckets.length / 12);

  const figures = [
    { label: t("dashboard.token_total", "Summe"), value: shortTokens(total), sub: "Tokens" },
    {
      label: t("dashboard.token_average", "Durchschnitt"),
      value: shortTokens(recorded.length ? total / recorded.length : 0),
      sub: t("dashboard.token_per_bucket", "je Abschnitt"),
    },
    { label: t("dashboard.token_peak", "Spitze"), value: shortTokens(peak?.tokens ?? 0), sub: peak?.full ?? "" },
  ];

  return (
    <div className="flex flex-col gap-4 md:flex-row md:gap-6">
      <dl className="m-0 flex shrink-0 gap-6 md:w-40 md:flex-col md:justify-between md:gap-2">
        {figures.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-xs text-[var(--ds-text-muted)]">{f.label}</dt>
            <dd className="m-0 text-base font-bold leading-tight text-[var(--ds-text-primary)]">{f.value}</dd>
            <dd className="m-0 min-h-4 text-xs text-[var(--ds-text-muted)]">{f.sub}</dd>
          </div>
        ))}
      </dl>

      <div className="@container min-w-0 flex-1" aria-hidden="true">
        <div className="relative ml-14 h-36">
          {(max > 0 ? [1, 0.5, 0] : [0]).map((part) => (
            <div
              key={part}
              className="pointer-events-none absolute inset-x-0 border-t border-[var(--ds-border)]"
              style={{ bottom: `${part * 100}%` }}
            >
              <span className="absolute right-full -translate-y-1/2 whitespace-nowrap pr-2 text-xs text-[var(--ds-text-muted)]">
                {shortTokens(max * part)}
              </span>
            </div>
          ))}
          {missing > 0 && (
            <div
              className="absolute inset-y-0 left-0 opacity-25"
              style={{ width: `${(missing / buckets.length) * 100}%`, backgroundImage: HATCH }}
            />
          )}
          {total === 0 && (
            <p className="absolute inset-0 m-0 flex items-center justify-center text-xs text-[var(--ds-text-muted)]">
              {t("dashboard.token_empty", "In diesem Zeitraum wurden keine Tokens verbraucht.")}
            </p>
          )}
          <div className="absolute inset-0 flex">
            {buckets.map((b, index) => {
              const place = (index + 0.5) / buckets.length;
              return (
                <div
                  key={b.key}
                  className="relative flex h-full min-w-0 flex-1 items-end justify-center px-px"
                  onPointerEnter={() => setHover(b.key)}
                  onPointerLeave={() => setHover(null)}
                >
                  {b.tokens > 0 && (
                    <div
                      className={cn(
                        "w-3/5 max-w-7 rounded-t bg-[var(--ds-text-primary)] transition-opacity",
                        hover !== null && hover !== b.key && "opacity-40",
                      )}
                      style={{ height: `max(2px, ${(b.tokens / max) * 100}%)` }}
                    />
                  )}
                  {hover === b.key && (
                    <div
                      className={cn(
                        "pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-xs shadow-[var(--ds-shadow-float)]",
                        place < 0.5 ? "left-full" : "right-full",
                      )}
                    >
                      <div className="font-bold text-[var(--ds-text-primary)]">
                        {b.missing
                          ? t("ui.guardian.chart_not_recorded", "keine Daten aufgezeichnet")
                          : `${Math.round(b.tokens).toLocaleString("de-DE")} Tokens`}
                      </div>
                      <div className="text-[var(--ds-text-muted)]">{b.full}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="ml-14 mt-1 flex">
          {buckets.map((b, index) => (
            <span key={b.key} className="flex h-4 min-w-0 flex-1 justify-center whitespace-nowrap text-xs text-[var(--ds-text-muted)]">
              {(buckets.length - 1 - index) % labelEvery === 0 && (
                <span className={cn((buckets.length - 1 - index) % (labelEvery * 2) !== 0 && buckets.length > 6 && "hidden @[660px]:inline")}>{b.label}</span>
              )}
            </span>
          ))}
        </div>
        {missing > 0 && <p className="m-0 ml-14 mt-2 text-xs text-[var(--ds-text-muted)]">{sinceLabel}</p>}
      </div>

      <table className="sr-only">
        <caption>{t("dashboard.token_label", "Token-Aktivität")}</caption>
        <tbody>
          {buckets.map((b) => (
            <tr key={b.key}>
              <th scope="row">{b.full}</th>
              <td>{b.missing ? t("ui.guardian.chart_not_recorded", "keine Daten aufgezeichnet") : `${Math.round(b.tokens)} Tokens`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
