import assert from "node:assert/strict";
import test from "node:test";
import { cronSentence, nextRuns, simpleSchedule, toCron } from "./cronText.ts";

test("Sätze", () => {
  assert.equal(cronSentence("0 8 * * 1"), "Jeden Montag um 8 Uhr");
  assert.equal(cronSentence("30 7 * * 1-5"), "Montag bis Freitag um 7:30 Uhr");
  assert.equal(cronSentence("0 8 * * 1,3,5"), "Montag, Mittwoch und Freitag um 8 Uhr");
  assert.equal(cronSentence("0 8 1 * *"), "Am 1. des Monats um 8 Uhr");
  assert.equal(cronSentence("*/5 * * * *"), "Alle 5 Minuten");
  assert.equal(cronSentence("@daily"), "Jeden Tag um 8 Uhr");
  assert.equal(cronSentence("0 8 1 6 *"), "Nach Zeitplan 0 8 1 6 *");
  assert.equal(cronSentence("kaputt"), "Unlesbarer Zeitplan: kaputt");
  assert.equal(cronSentence(""), "");
});

test("Felder hin und zurück", () => {
  for (const cron of ["0 8 * * 1", "5 17 * * *", "0 8 1 * *", "0 9 * * 1-5"]) {
    const simple = simpleSchedule(cron)!;
    assert.equal(toCron(simple.day, simple.time), cron);
  }
  assert.equal(simpleSchedule("*/5 * * * *"), null);
  assert.equal(simpleSchedule("0 8 * * 1,3"), null);
});

test("nächste Läufe", () => {
  const after = new Date(2026, 11, 29, 12);
  const days = nextRuns("0 8 * * 1", 3, after).map((d) => `${d.getDate()}.${d.getMonth() + 1}. ${d.getHours()}`);
  assert.deepEqual(days, ["4.1. 8", "11.1. 8", "18.1. 8"]);
  assert.equal(nextRuns("*/20 * * * *", 2, after)[0]!.getMinutes(), 20);
  assert.deepEqual(nextRuns("0 8 * * MON", 1, after), []);
});
