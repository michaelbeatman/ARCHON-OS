import assert from "node:assert/strict";
import { test } from "node:test";
import { draftProblem, kindOf, newDraft, scheduleSentence, toDraft, toPayload } from "./scheduleText.ts";

test("Zeitplan übersteht Öffnen und Speichern", () => {
  const saved = { id: "s1", template_id: "t", title: "Woche", enabled: true, trigger_type: "cron_and_watchdog", cron_expr: "0 8 * * 1", watchdog_keyword: "gemini", start_condition: "no_active_run", end_condition: "max_runs", max_runs: 3, inputs: { topic: "KI" }, n8n_webhook_url: "https://x" };
  const { start_at, end_at, ...rest } = toPayload(toDraft(saved));
  assert.deepEqual(rest, saved);
  assert.deepEqual([start_at, end_at], ["", ""]);
  assert.equal(scheduleSentence(saved), "Wenn der Watchdog „gemini“ findet, außerdem jeden Montag um 8 Uhr");
});

test("Von Hand bleibt von Hand und startet nicht von selbst", () => {
  const payload = toPayload({ ...newDraft("t"), kind: "manual" });
  assert.equal(payload.enabled, false);
  assert.equal(kindOf(payload), "manual");
});

test("Tage bleiben Tage des Nutzers", () => {
  const payload = toPayload({ ...newDraft("t"), from: "2027-01-04", until: "2027-02-01" });
  const back = toDraft({ id: "x", ...payload });
  assert.deepEqual([back.from, back.until], ["2027-01-04", "2027-02-01"]);
  assert.match(draftProblem({ ...newDraft("t"), from: "2027-02-01", until: "2027-01-01" }), /Ende/);
});
