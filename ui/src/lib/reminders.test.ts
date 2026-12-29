import assert from "node:assert/strict";
import { test } from "node:test";
import { dueReminders } from "./reminders.ts";

const event = { id: "a", title: "Anruf", date: "2026-12-30", time: "14:00", reminder_min: 15 };
const at = (time: string) => new Date(`2026-12-30T${time}:00`);

test("meldet sich ab der eingestellten Zeit, einmal und nur vor Beginn", () => {
  assert.equal(dueReminders([event], at("13:44"), new Set()).length, 0);
  const due = dueReminders([event], at("13:45"), new Set());
  assert.deepEqual(due, [{ key: "a|2026-12-30T14:00", title: "Anruf", time: "14:00" }]);
  assert.equal(dueReminders([event], at("13:50"), new Set([due[0]!.key])).length, 0);
  assert.equal(dueReminders([event], at("14:00"), new Set()).length, 0);
});

test("ohne Erinnerung oder ganztägig bleibt es still", () => {
  assert.equal(dueReminders([{ ...event, reminder_min: 0 }, { ...event, all_day: true }], at("13:50"), new Set()).length, 0);
});
