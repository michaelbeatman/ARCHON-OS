import assert from "node:assert/strict";
import { test } from "node:test";
import { movedTo, placeEvents, spanOf } from "./layout.ts";

const ev = (id: string, start: string, end: string) => ({ id, date: "2026-12-30", start: `2026-12-30T${start}`, end: `2026-12-30T${end}` });

test("gleichzeitige Termine stehen nebeneinander, spätere wieder in voller Breite", () => {
  const got = placeEvents([ev("a", "09:00", "11:00"), ev("b", "10:00", "10:30"), ev("c", "10:30", "11:00"), ev("d", "11:00", "12:00")]);
  assert.deepEqual(got.map((p) => [p.event.id, p.lane, p.lanes]), [["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
});

test("ohne Ende gilt eine Stunde, ganztägig hat keinen Platz im Raster", () => {
  assert.deepEqual(spanOf({ date: "2026-12-30", time: "09:00" }), { start: 540, end: 600 });
  assert.equal(spanOf({ date: "2026-12-30", all_day: true }), null);
});

test("Verschieben behält die Dauer", () => {
  assert.deepEqual(movedTo(ev("a", "09:00", "10:30"), "2026-12-31", 825), { start: "2026-12-31T13:45", end: "2026-12-31T15:15", date: "2026-12-31", time: "13:45" });
});
