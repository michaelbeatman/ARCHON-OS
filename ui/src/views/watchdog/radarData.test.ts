import assert from "node:assert/strict";
import { test } from "node:test";
import { dayLabel, detectedMillis, groupFindings, isAlarm } from "./radarData.ts";

test("fast gleiche Meldungen werden eine Zeile", () => {
  const groups = groupFindings([
    { id: "a", title: "Progress on the geometric Langlands program - Hacker News" },
    { id: "b", title: "Progress on geometric Langlands program | Quanta" },
    { id: "c", title: "KfW ändert Bedingungen für den Neubau" },
  ]);
  assert.deepEqual(groups.map((g) => g.all.length), [2, 1]);
});

test("Zeit, Tag und Alarmwort", () => {
  const millis = detectedMillis("29.12.2026 15:24");
  assert.equal(new Date(millis).getHours(), 15);
  assert.equal(dayLabel(millis, new Date(2026, 11, 30, 8).getTime()), "Gestern");
  assert.equal(isAlarm({ title: "Neue KfW-Förderung" }, ["kfw"]), true);
  assert.equal(isAlarm({ title: "Anderes" }, [" "]), false);
});
