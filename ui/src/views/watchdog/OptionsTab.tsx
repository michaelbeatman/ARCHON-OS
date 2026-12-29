import type { WatchdogConfig } from "@/lib/api";
import { Button, Switch } from "@/components/ui";
import { Pane, PillFilter, SettingRow } from "@/components/ui/Flat";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { WATCHDOG_INTERVALS } from "@/views/watchdog/shared";

export interface OptionsTabProps {
  config: WatchdogConfig | null;
  saving: boolean;
  keywordDraft: string;
  thresholdDraft: number;
  onKeywordDraftChange: (v: string) => void;
  onThresholdDraftChange: (v: number) => void;
  onSaveAdvanced: () => void;
  onSelectInterval: (minutes: number) => void;
  onToggleChannel: (channel: string, enabled: boolean) => void;
}

export function OptionsTab(props: OptionsTabProps) {
  return (
    <div className="h-full min-h-0 overflow-y-auto px-5 pt-1 pb-3">
      <Pane className="max-w-3xl space-y-1 p-4">
        <SettingRow title="Sofort-Alarm bei diesen Wörtern" sub="Mit Komma trennen. Gilt für alle Quellen, zusätzlich zu den Wörtern je Quelle.">
          <input className={`${FIELD_CLASS} w-72`} value={props.keywordDraft} onChange={(e) => props.onKeywordDraftChange(e.target.value)} placeholder="Förderstopp, KfW 458" aria-label="Alarmwörter" />
        </SettingRow>
        <SettingRow title="Korb-Schwelle" sub="Ab so vielen Funden lohnt ein gemeinsames Paket.">
          <input type="number" min={1} max={15} className={`${FIELD_CLASS} w-24`} value={props.thresholdDraft} onChange={(e) => props.onThresholdDraftChange(Number(e.target.value) || 1)} aria-label="Korb-Schwelle" />
        </SettingRow>
        <div className="flex justify-end pb-2">
          <Button variant="primary" disabled={props.saving} onClick={props.onSaveAdvanced}>
            Speichern
          </Button>
        </div>
        <SettingRow title="Wie oft prüfen" sub="Abstand zwischen zwei Abfragen der Quellen.">
          <PillFilter
            items={WATCHDOG_INTERVALS.map((o) => ({ id: String(o.value), label: o.fallback }))}
            value={String(props.config?.interval_minutes ?? 30)}
            onChange={(v) => props.onSelectInterval(Number(v))}
          />
        </SettingRow>
        <SettingRow title="Telegram" sub="Meldung bei neuen Funden.">
          <Switch checked={props.config?.channels?.telegram === true} onCheckedChange={(next) => props.onToggleChannel("telegram", next)} aria-label="Telegram-Meldungen" />
        </SettingRow>
      </Pane>
    </div>
  );
}
