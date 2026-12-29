import { useMemo } from "react";

import { Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { TokenResolution } from "@/lib/tokenBuckets";

type ResolutionId = "0" | "1" | "2" | "3" | "4" | "5";

/** Feste Stufen für die Token-Graphen: ein Klick je Zeitraum, die Knöpfe behalten ihren Platz. */
export function TokenResolutionTabs({
  value,
  onChange,
}: {
  value: TokenResolution;
  onChange: (value: TokenResolution) => void;
}) {
  const { t } = useI18n();
  const items = useMemo<ReadonlyArray<TabItem<ResolutionId>>>(
    () => [
      { id: "0", label: t("dashboard.token_res_10min", "10 Min"), title: t("ui.guardian.res_10min", "10 Min (2 Std.)") },
      { id: "1", label: t("dashboard.token_res_hours", "Stunden"), title: t("ui.guardian.res_hour", "Stunden (24 Std.)") },
      { id: "2", label: t("dashboard.token_res_days", "Tage"), title: t("ui.guardian.res_day", "Tage (30 Tage)") },
      { id: "3", label: t("dashboard.token_res_weeks", "Wochen"), title: t("ui.guardian.res_week", "Wochen (12 Wochen)") },
      { id: "4", label: t("dashboard.token_res_months", "Monate"), title: t("ui.guardian.res_month", "Monate (12 Monate)") },
      { id: "5", label: t("dashboard.token_res_years", "Jahre"), title: t("ui.guardian.res_year", "Jahre (5 Jahre)") },
    ],
    [t],
  );
  return (
    <Tabs
      items={items}
      value={String(value) as ResolutionId}
      onChange={(id) => onChange(Number(id) as TokenResolution)}
      aria-label={t("dashboard.token_res_label", "Auflösung")}
      className="max-w-full flex-wrap"
    />
  );
}
